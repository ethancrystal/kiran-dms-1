# Minimal coherent scope — implementation plan

**Author:** AutoClaw, from MJ's descope of 2026-11-27
**Status:** plan; uncommitted. Evidence base: six read-only area maps at `scratch/minscope-{inventory,orders,billing,payments,visits,crosscut}.md` (untracked working notes; every claim below carries their file:line citations).
**Rule frame:** `docs/ACTIVITY.md` hard rules apply to every slice; nothing here deletes history or weakens a control without a logged DEVIATION.

---

## 1 · What this scope decides

MJ's descope message answers part of the open decision sheet (`docs/decisions/2026-11-27-mj-decision-sheet.md`):

| Sheet item | Decision taken by the descope |
|---|---|
| 1 · B-31(b) reveal cap | **20 per rep per day + owner digest** (option c, N=20) |
| 2 · B-31(d) invoices | **One invoice per order, issued at confirmation** |
| 3e · delivery_mode | Deferred; never surfaced |
| 3f · low stock | **Warehouses only** |
| 4 · B-31(g) agents | Deferred; P1-15 stays NOT STARTED |
| 5 · B-45 closure | Moot in the new flow (no delivered state); revisit when deliveries return |
| 6 · B-46(e) signatures | **Deferred behind a config switch**, logged as DEVIATION (§3) |
| 8 · B-48(a) reversal | **Manager up to Rs 10,000; owner above** ("already decided") |
| 11 · B-63 vault | **Plain-text DEVIATION for now** (option a) |
| 7, 9, 10 | Still open; none blocks this build (7a is a hosted-dashboard check; 9–10 are handover/control wordings) |

---

## 2 · The new flow in one paragraph

A rep (or the office, or a salon via request→convert) creates an order with clean line items at salon-or-list price; discount approvals keep their existing maker≠checker thresholds. Confirmation clears the credit and discount holds exactly as today. A separate **issuance** step — one transaction — takes the order from `confirmed` to `invoiced`: it stamps the gapless number, writes the issue-time snapshot, and writes the `sale` stock movement from a warehouse. Payments allocate oldest-first as they already do; `Paid / Partially paid` is **derived on read** from allocations against the snapshot total, never written into the enum. Visits gain a contact person and a reschedulable follow-up date. The owner digest reads three existing tables. Bags, delivery modes, signatures, partial deliveries and agent roles go dark without being deleted.

---

## 3 · The one hard blocker: the signature gate

`control.invoice_signature_gate` (`20261105220000_invoice_composer_signature.sql:423-453`) is an AFTER INSERT trigger on `public.invoice` that refuses **every** authenticated invoice without an unused signed acknowledgement of exactly the delivered goods. In the no-delivery flow it refuses *everything*.

**Resolution (MJ's own descope defers signatures, so the decision is his; the mechanism keeps the control switchable):**

1. The trigger reads `app_config` key `features.delivery_signatures` first and returns early when it is `'off'`. The trigger, its tables and its tests stay in the repo.
2. A forward migration sets it `'off'` and logs a **DEVIATION** entry citing D-49 (MJ's 2026-11-05 rule), H-16 (no silent weakening) and H-25 (docs match code). Doc 03's ORD-04/ORD-05 notes and doc 16 gain the same sentence.
3. The regression test proves the switch, not a deletion: with the flag `'on'`, an unacknowledged delivery-bound invoice is still refused.

This is the only item on the list where skipping the paperwork would ship a silent control change. It will not.

---

## 4 · Work breakdown

Seven forward migrations, each a vertical slice with its tests. Sizes are honest estimates from the maps.

### M1 · Status machine and invoice schema (~1 day)
- `order_status` gains `'invoiced'` (`20261028090000_orders.sql:20`); recreate the transition trigger with `confirmed→invoiced` added and timestamp CHECKs extended with `invoiced_at` (`orders.sql:87-94`, `:157-169`).
- `invoice.delivery_id` becomes nullable with a new CHECK "exactly one of delivery_id / order_id" (`20261028100000_deliveries.sql:63-76`); `delivered_by`/commission-rate checks become conditional (pinned by `delivery-approval.test.ts:382-396`, `commission.test.ts:276-305`).
- Signature-gate config switch (§3).
- **Tests:** transition legality, snapshot still writes for a delivery-less invoice, gate regression both ways.

### M2 · Issuance: invoice + stock in one transaction (~1.5 days)
- New `app.office_issue_order_invoice(p_client_id, p_order_id, ...)` (office, AAL2): refuses unless `confirmed`; `app.next_doc_number('INV')` (gapless, rollback-safe — `crm-attacks.test.ts:930,958` behaviour carries over); `invoice_document_live` made delivery-conditional before `write_invoice_snapshot` fires; one `sale` movement per line **from a warehouse**, source_type `'order'`, replay-safe on the order's `client_id` (`20261105140000_commission.sql:295-305` is the pattern being moved).
- `finalise_delivery` stops writing the movement and the invoice (its delivery path is deferred; leaving both would double-deduct). `office_restock_suggestions` stops counting open `confirmed` demand, which would now double-count against on-hand (`20261121010000:90-96`).
- **Assumption (stated):** issuance is an explicit office action after confirm, matching the two distinct statuses. If MJ prefers one click, `evaluate_order` calls it when no hold remains — a one-line change, decided at implementation.
- **Tests:** confirm→issue→numbers consecutive; issue twice replay-safe; stock deducted exactly once; a refused issue consumes no number.

### M3 · Payments: the Rs 10,000 rule and derived paid states (~0.5 day)
- In `office_reverse_payment` (`20261105230000_audit_fixes.sql:984`), after the manager-not-own check: `v_limit := app.config_number('approval.payment_reversal.owner_above_paisa')` (pattern: `20261028090000_orders.sql:218-223`); manager + amount > limit → refuse. The seeded key finally does something. Owner unaffected. Office cash may go below zero (B-48 b default, unchanged).
- New read `app.order_payment_state(p_order_id)`: allocations (reversal-aware) vs invoice snapshot total → `unpaid | partially_paid | paid`. No enum value, no write — reversal automatically demotes the badge, which a status writer would get wrong. Surfaced on order cards and the salon's order reads.
- **Tests:** manager blocked above Rs 10,000, owner allowed; badge flips paid→partially_paid when a payment is reversed.

### M4 · Order creation for the rep (~1 day)
- New `app.rep_create_order(p_client_id, p_salon_id, p_lines, ...)`: wraps the existing `build_order` engine (pricing, salon-vs-list price, discount approvals all reuse — `20261105110000_catalogue_prices.sql:349-437`), gated on `app.rep_holds_salon` and an open day, same `client_id` idempotency. Rep order cards keep working; the office conversion queue keeps serving salon requests.
- **Assumption (stated):** the salon side keeps **request → office convert** (one click) for this cut. "Salon places an order" literally would need a portal order RPC + UI; deferred one slice, flagged in the plan and log rather than silently dropped.
- **Tests:** rep order in own territory confirmed at once (`orders.test.ts:398` pattern), other-territory refused, discount over threshold opens the owner approval.

### M5 · Visits: contact person and follow-up (~1 day)
- `visit.contact_person text` (≤120) + `p_contact_person` in `app.log_visit`, **added to the replay comparison** (`visits.sql:232-236` compares only rep/salon/outcome today — a replayed id would otherwise silently drop the name).
- New mutable table `salon_follow_up` (salon, set_by, due_on, note, closed_on) — mutable by design, because `control.forbid_mutation` makes "reschedule later" impossible on the append-only visit row. Reads: `app.my_follow_ups()` (rep, `rep_holds_salon`-gated — `function-gates.test.ts` demands the gate) and `app.office_follow_ups(p_on)`. Office sees all visits already (`visit_select`, `20261028070000_visits.sql:283`).
- Screens: VisitForm inputs (`salons/[id]/page.tsx:240`), office salon page, a follow-up due section on the rep day screen and `/office/routes`.
- **Tests:** 21st-day replay carries contact/follow-up; rep reads own follow-ups only; office sees all; append-only sweep stays green.

### M6 · Phone reveal cap (~0.5 day)
- In `app.reveal_phone` (`20261028060000_salons.sql:547-566`), before the return: count `control.phone_reveal` for the actor since Karachi day start (the `(actor_id, created_at)` index already serves it), refuse past `reveal.max_per_rep_day` (new config key, default 20, owner-settable). Rep-only; office reveals stay unlogged and uncapped as built.
- **Tests:** 20 succeed and log, the 21st refuses, cap change flips behaviour, other-territory still refused.

### M7 · Owner digest (~1 day)
- New `app.owner_digest(p_on date)` (owner-only SECURITY DEFINER): three sections computed on open — reveals per rep per day over the cap, reversals above `owner_above_paisa`, orders invoiced and unpaid past N days. Inputs all exist: `control.phone_reveal` (`salons.sql:143-150`), `public.payment_reversal` (`audit_fixes.sql:669`), order/invoice/allocation sums. No cron, no email — the reminders route pattern exists but real sending waits on B-61; a computed `/office` page (P1-26 overview style) is the whole surface.
- **Tests:** owner reads three sections on fixtures; manager, rep, anon refused; no vault or cost column reachable.

### Screens and deferral footprint (runs alongside M2–M7)
- Rep delivery, submission and signature pages get the **P1-47 redirect treatment** (`redirect("/app")` with a comment citing this descope) — nothing deleted, database untouched. `delivery_mode` never gets a picker. Rep order screen points at `rep_create_order`.
- B-63: doc 07 line 23 gains the plain-text DEVIATION wording naming the compensating controls that actually exist (schema outside exposed schemas, forced RLS, AAL2 vault_api grants, append-only access log) — all recorded in `2026-11-21-p1-05-vault-foundation.md:10`.

---

## 5 · What does not change

- **RLS:** every policy keys on `rep_id` / `is_office()`, never on status (`orders.sql:590-594`, `deliveries.sql:296-297`, `payments.sql:776-787`) — the new statuses need no policy rewrite, and the crosscut map found no leak and no over-block.
- **Gapless numbering, snapshot append-only + doc_hash, allocation guard, reversal machinery, cash cap, maker≠checker** — all reused as built.
- **History:** delivery-era orders, invoices and movements stay exactly as they are; no migration rewrites old rows.

## 6 · Test discipline (H-23, H-24)

Tests that pin the old flow (`delivery-approval.test.ts` deduction/invoice assertions, `commission.test.ts` rate stamping, the composer signature suite) are **re-pointed to the decided behaviour with a log entry citing this descope** — not deleted, not skipped, and never made weaker than the behaviour they guard. The append-only, RLS-matrix and gapless suites carry over unchanged and must stay green. `pnpm db:test`, `pnpm typecheck`, `pnpm lint` run per slice; the stack suite runs in CI (no Docker on this host).

## 7 · Risks, ranked

1. **Signature gate mishandled** — shipping without the switch means zero invoices; shipping without the DEVIATION means a silent control change. Both are covered in §3.
2. **Double deduction** — `finalise_delivery` must stop writing movements the same migration that adds confirm-time deduction.
3. **Snapshot builder reads delivery** — `invoice_document_live` dereferences the delivery row; the conditional comes **before** the first delivery-less invoice exists.
4. **Restock suggestions double-count** confirmed demand once confirmation consumes stock.
5. **`office_close_order` and order-steps projections** still speak delivery (`operational_completion.sql:426,450`) — dark, not broken; re-pointed when deliveries return.

## 8 · Order of work

M1 → M2 → M3 (unblocks the testable order→invoice→payment loop end to end) → M4 → M5 → M6 → M7, screens riding each slice. Every slice: branch off main, preflight, one coherent commit, its own log entry with real evidence.
