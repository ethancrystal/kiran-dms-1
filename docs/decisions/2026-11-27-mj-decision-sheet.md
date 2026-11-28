# Decision sheet — 11 answers that unblock Phase 1

**For:** MJ
**Date:** 2026-11-27
**Status:** uncommitted draft; the answers become `docs/decisions/2026-11-27-mj-answers.md`.

Every open question below currently stops work or forces an agent to guess. Answer them in one pass; each line has a default taken from the record, so "keep" is always a valid answer.

**How to answer:** reply with the number and the letter:

```
1a 2a 3e: bag_now 3f: both 4a 5a 6a 7a: off 7b: keep 8a: keep 8b: keep 9a: label 9b: keep 10a: no 10b: yes 10c: keep 11b
```

or edit this file and hand it back. Anything left blank keeps its default, and I will record the default as the decision.

Each item states what is built today, the default, what changes if you pick otherwise, and what it unblocks. Where I verified the code myself, the file and line are named; where the claim comes only from the blocker text, it says so.

---

## 1 · B-31(b) · Can a rep reveal every phone in its territory?

**Built today:** reps see phones masked. `app.reveal_phone` returns one number and writes a log row (`supabase/migrations/20261028060000_salons.sql:547`). I found no daily or hourly cap in any migration, so a rep can page through `my_salons` (50 per page) and reveal the whole territory, logged but not stopped.

**Default:** as built, logged only.

- **a.** Keep it logged only.
- **b.** Cap at N reveals per rep per day, refuse beyond it (name N, for example 20).
- **c.** Cap as in b, and put the pattern on the owner digest when a rep hits it.

**If b or c:** one forward migration, one threshold key, one test. Half a day.
**Unblocks:** the open half of SEC-06, and the digest half of P1-08.

---

## 2 · B-31(d) · One invoice per delivery, or one per order?

**Built today:** per the blocker text, a part-delivered order produces one invoice per delivery.

**Default:** as built, one per delivery.

- **a.** Keep one invoice per delivery.
- **b.** One invoice per order, revised on each delivery.
- **c.** One per delivery, plus a summary statement per order.

**If b:** the most expensive item on this sheet. It reworks `finalise_delivery`, gapless numbering (ADM-03) and the issue-time snapshot that ORD-05 rests on. Weeks, not days.
**If c:** a statement view only, no change to numbering.

---

## 3 · B-31(e) and (f) · What does stock mean at delivery, and what does "low" count?

**Built today:** `delivery_mode` is stored but ignored by `rep_deliver` and `office_deliver` (blocker text). `low_stock` counts warehouses and rep bags together (B-31 f).

**Default:** (f) both, as built. (e) has no default and needs an answer.

**3e — which stock moves on a delivery?**

- **a.** The rep's bag always.
- **b.** The warehouse always.
- **c.** By `delivery_mode`: bag for a rep delivery, warehouse for an office delivery.

**3f — what does `low_stock` count?**

- **a.** Warehouses and bags together (keep).
- **b.** Warehouses only.

**If 3e = c:** touches the delivery functions and the stock movement rows, plus tests. A day.
**If 3f = b:** one function. An hour.

---

## 4 · B-31(g) · How is an Independent Agent represented?

**Built today:** `app_role` has no agent value, so AGT-01 to AGT-06 and the whole of P1-15 cannot start.

**Default:** none. This one blocks a board row, not a detail.

- **a.** A new `app_role` value `agent`.
- **b.** An agent is a rep with a flag.
- **c.** An agent is a salon-type customer with credit terms.

**If a:** clean, but it touches RLS across the tables an agent may reach. Days.
**If b:** cheapest, but territory scoping gets muddier and every rep query gains a filter.
**If c:** reuses the salon machinery and the portal, and avoids a new role.

**Unblocks:** P1-15 entirely.

---

## 5 · B-45 · When does a fully delivered order become closed?

**Decided already:** an owner or manager may close the remainder of a part-delivered order with a mandatory reason. **Still open:** whether a fully delivered, fully paid order closes itself.

**Default:** as built, never automatic.

- **a.** The office closes it by hand (keep).
- **b.** It closes itself once installments are fully paid.
- **c.** It closes on full delivery, whatever is paid.

**If b:** a trigger or a nightly job, and the Closed filter starts showing real rows. The exposure figure must then ignore closed orders.
**If c:** do not. It would hide unpaid exposure.

---

## 6 · B-46(e) · A salon that cannot sign

**Built today:** your 2026-11-05 rule is enforced in PostgreSQL. A delivery needs the salon's signed acknowledgement of exactly the goods plus the manager's or owner's approval. There is no unsigned path; a salon that will not sign means the goods come back.

**Default:** as built, no exception.

- **a.** Keep no exception.
- **b.** A manager may record an exception with a reason and a photo of the goods.
- **c.** Owner only may record it.

**If b or c:** a new approval kind, an audit row and a change to the invoice gate trigger. This is the rule you set; changing it is a business decision, not a technical one.

---

## 7 · B-47 · Hosted confirmation email, and office login recovery

**7a — is Authentication → Confirm email ON in the hosted project?** The invitation flow has only been tested with it off. If it is on, the Confirm signup template must carry `{{ .Token }}` or new office invitations break.

- **a.** It is off.
- **b.** It is on; fix the template.
- **c.** You will check and tell me.

This is a five-minute dashboard check, not a build. I cannot see the hosted settings from here.

**7b — a lost authenticator or a forgotten office password.**

- **a.** Keep the documented dashboard step (a person with dashboard access resets it).
- **b.** Build an in-app recovery page.

**If b:** a new auth path, SEC-16 territory. Days, and it widens the login surface.

---

## 8 · B-48 · Payment reversal

**Built today (verified):** a manager may reverse any amount, never their own payment. The key `approval.payment_reversal.owner_above_paisa` is seeded at Rs 10,000 (`supabase/migrations/20261024223304_foundation.sql:789`) and shown on Settings as "Payment reversal amount", but **no function reads it**. Doc 13 §9 asks for a manager check up to Rs 10,000 and the owner above.

**Default:** as built, uncapped.

**8a — a manager's reversal above Rs 10,000:**

- **a.** Keep uncapped.
- **b.** Refuse it.
- **c.** Send it to the owner as an approval.

**8b — a reversal that would take office cash below zero** (a rep handed over Rs 800 of Rs 1,000, then the full Rs 1,000 is reversed):

- **a.** Allow it, as built.
- **b.** Refuse it.
- **c.** Owner approval to go below zero.

**If 8a = b or c:** one check in `office_reverse_payment` and a test. The existing key finally does something.
**If 8b = b:** one guard, but decide who then carries the shortfall.

---

## 9 · B-49 · What "accept the rep's amount" means

**Built today:** the dispute stores a note. "The rep's amount" is the expected figure the rep's ledger held, and both outcomes move cash the same way. The outcome is a label; no variance row is written.

**Default:** as built, a label.

**9a — the meaning:**

- **a.** A label is enough (keep).
- **b.** The rep states an amount, and the difference posts to the rep or the office ledger.

**9b — who may withdraw an unanswered count:**

- **a.** Owner only.
- **b.** Owner, or a manager who did not make the count (keep).
- **c.** Either, but only after the count is N hours old.

**If 9a = b:** real money math, append-only ledger rows, and tests. The most sensitive change on this sheet.

---

## 10 · B-50 and B-51 · Two control-layer wordings

**10a — must every manager stock-adjustment request go to the owner?** Today a manager's request within 10 units and Rs 10,000 is checked by another manager; stock always asks the owner.

- **a.** No, keep the threshold.
- **b.** Yes, the owner checks every adjustment.

**10b — should the owner's discounted order carry a reason?** It carries who and the audit row, but no reason field.

- **a.** No.
- **b.** Yes, add one.

**10c — cash cap visibility.** A rep holding Rs 49,000 is refused a Rs 2,000 collection, but does not appear on the office home, which lists reps at or over the cap.

- **a.** Keep as built.
- **b.** List reps within a margin of the cap.
- **c.** Record the refused attempt for the manager.

**If 10b = b:** one nullable column, one form field, one test.

---

## 11 · B-63 · How supplier identity is encrypted

**Built today:** the vault foundation holds supplier identity columns (name, contact, phone, note) as plain text. Doc 07 line 23 and its test 3 require encrypted `*_enc` columns that survive a database dump. This holds PR 137.

**Default:** none. This blocks P1-05.

- **a.** A logged plain-text DEVIATION, and doc 07 is amended to say so.
- **b.** pgcrypto inside the vault functions with a server-held key, and doc 07 amended to name pgcrypto.
- **c.** Full pgsodium parity, which needs a CI image or a hosted test path first.

**Cost:** a is an hour plus a doc edit. b is days. c is weeks.
**Unblocks:** P1-05 and PR 137 the moment you pick.

---

## Not blocking Phase 1, answer when convenient

**B-61 — which service sends reminders?** The reminder module and its log exist; nothing sends. Naming the provider (email or SMS, and which one) is the whole blocker. Real sending also waits on your go-ahead.

**B-03 — a second owner.** Today one owner account exists and there is no app path to create another. This is continuity risk, not a build gate.

---

## If you only answer three

**11, 4, 8.** Eleven unblocks the vault and PR 137 today. Four unblocks the whole agent row. Eight closes a money-control gap where a key already exists and does nothing.

Everything else on this sheet is smaller than the cost of leaving it unanswered, because an unanswered question stops an agent at the first fork.
