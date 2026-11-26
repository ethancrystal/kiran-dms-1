# Blocker review — 2026-11-26

**Basis:** `origin/main` at `0a5246e`. Reviewed against the 61 blocker rows in `docs/ACTIVITY.md` §14.
**Author:** AutoClaw (agent), on MJ's standing instruction of 2026-11-26 to review every blocker and clear what can be cleared, merges included.

## 1. Summary

| Bucket | Rows | Meaning |
|---|---|---|
| Closed (RESOLVED / ANSWERED / ROTATED) | 15 | Answered or fixed in code; nothing to do |
| Decided (full or interim dummy) | 8 | Answered; the documented default is in force |
| Part open | 7 | One half answered, a named part still open |
| Awaiting re-verification | 2 | Fix merged, the independent check was never recorded |
| Open | 1 | B-63, vault encryption route |
| Pending | 28 | Never answered or never built |

**Not closed: 38 of 61.** Of those, exactly **one** could be closed on code evidence without a decision (B-52). **Five** are work an agent can do without asking (two re-verifications and three small code fixes). **Thirty-two** are business, data or hosting decisions that only MJ can make: they are not engineering debt and no agent may answer them by guessing.

## 2. Method, and what was actually run
- Read all 61 rows of `docs/ACTIVITY.md` §14, plus the sections the rows cite where a row's truth could be checked in the repository.
- Checked the three open pull requests' own check runs through the GitHub connector (`pull_request_read`, method `get_check_runs`).
- Grepped the migrations on main for the code facts behind B-52 and B-63.
- **Not run:** any database, browser or hosted test in this review. The baseline suite was in flight separately and is reported in its own entry; nothing here is claimed as tested.

## 3. The three open pull requests

| PR | Head | Checks | Action taken |
|---|---|---|---|
| #153 vitest 4.1.12 to 5.1.1 | f2e310d | none reported; base 17 commits behind | **Closed.** main already pins `vitest ^5.1.1` and the 0a5246e install resolved vitest 5.1.1 |
| #149 two Supabase instances | 32b090a | **db-tests failed** (job 139268546098); other 10 green | Left open, commented. Its premise is contradicted by MJ's 2026-11-25 ruling: one project, nwxidylbfeciungrqdkm |
| #127 typescript 5.9.3 to 7.0.2 | d86c83e | **db-tests and office browser failed** (jobs 139437046652, 139437047122) | Left open, commented. A major toolchain change needs its own slice, not a bump |

No pull request could be merged on this evidence: the only one whose checks were all green was #153, and it was superseded rather than mergeable.

## 4. Closed in this review

**B-52** (invoice documents of reversed payments). The row was written against a branch state where main's newer `20261105220000` could shadow the reversal filter. On main today the opposite holds: `supabase/migrations/20261105230000_audit_fixes.sql` is the newest file that touches these functions and it carries the filter in every place that matters — `not exists (select 1 from public.payment_reversal ...)` at lines 727, 732, 759, 783, 865, 893, 900-906 and 942. A reversed payment therefore cannot count as paid in an invoice balance. The row's subject no longer exists.

## 5. The 38 rows still open

| ID | Subject | Bucket | Next action |
|---|---|---|---|
| B-03 | OQ-03 who is the owner account; second owner for continuity | Pending | MJ: name the owner account and a second owner (hosted, human-only) |
| B-04 | OQ-04 packaging shows supplier name? private label? | Pending | MJ: supplier wording on packaging (business/doc, no code) |
| B-05 | OQ-06/07 installment schedule shape; starting credit limits | Pending | MJ: installment schedule shape and starting credit limits |
| B-06 | OQ-08 company bank accounts; separate supplier-payment account | Pending | MJ: real company bank accounts |
| B-07 | OQ-10 company phones/SIMs vs. personal devices | Pending | MJ: company phones/SIMs vs personal devices |
| B-08 | OQ-11 WhatsApp Business ownership and number; SMS sender ID | Pending | MJ: SMS/WhatsApp provider and sender; adapters exist, WhatsApp stubbed |
| B-11 | OQ-14 owner's willingness to run the daily digest/handover routine | Pending | MJ: does the owner commit to the daily digest/handover routine |
| B-14 | How do reps get the plan list and taxonomies (visit outcomes, product groups, … | Pending | MJ to close: moot under D-30 (reps no longer place orders); default covers visit logging |
| B-15 | (a) Add GitHub Actions secret `KIRAN_SENSITIVE_TERMS` (newline-separated suppl… | Part open | MJ: add KIRAN_SENSITIVE_TERMS as a GitHub Actions secret (a); (b) closed |
| B-16 | (a) Three verifier tests encode behaviour the fixes removed (L-0039): the L-00… | Pending | MJ: cap on pending devices per user (a closed) |
| B-17 | L-0042 Q1: add TRUNCATE guards on approval_request, device, user_profile, app_… | Pending | MJ yes/no, then agent: TRUNCATE guards on 5 tables; refuse decisions by suspended makers |
| B-19 | F-3: should a rep see its own revoked/pending device rows (today yes) or only … | Pending | MJ: may a rep see its own revoked/pending device rows |
| B-20 | L-0061 client observations: O1 cross-tab rotation not atomic (Web Lock), O2 a … | Pending | Agent: the three P1-09 client defects (rotation lock, 30 s claim, blocked storage) |
| B-22 | L-0075 O1: scan commit messages for owner terms and secret patterns (H-01)? Lo… | Pending | MJ: approve scanning commit messages for owner terms |
| B-26 | Council findings 4 to 6 reopen verified P0-06 and P1-01 (view-aware guards, de… | Part open | MJ: finding 7 (fail on an empty owner-term list) waits on B-15 |
| B-27 | A board row may cite a CORRECTION that rejects the task (L-0116 O1): require a… | Pending | MJ: require a per-task verdict line on board rows citing CORRECTIONs |
| B-28 | Reps park salons (doc 02, `app.rep_park_salon`) while the doc 06 section 2 mat… | Pending | MJ: reps park salons vs the doc 06 matrix |
| B-29 | Rulebook wording behind the built code (L-0182): H-14 says reps read through v… | Pending | MJ: rulebook wording H-06/H-07/H-14 vs the build |
| B-30 | Must a salon created from the map have a pin (lat and lng)? Doc 04 said so; th… | Pending | MJ: must a salon have a pin |
| B-31 | Audit questions that need MJ (L-0245): (a) may a rep move a salon's pin (`upda… | Part open | MJ: (a) pin moves, (b) reveal cap, (d) invoice per delivery/order, (e) delivery_mode, (f) low_stock scope, (g) agents |
| B-34 | Re-verifier findings on merged main 3630998 (L-0290, L-0291): MJ's B-33 rules … | Awaiting re-verification | Agent: re-verify the six defect checks now that the fixes merged |
| B-35 | Re-verifier finding (L-0296), frontend code defect, slice 2: in `apps/web/app/… | Awaiting re-verification | Agent: re-verify with a browser step for a rep holding a bag |
| B-38 | Carried over from the unmerged branch claude/architecture-rfc (its B-26, L-010… | Pending | Agent: refuse an empty --bundle directory in service-role-scan.mjs, with a test |
| B-39 | RFC issue 4 decisions, from the issue's five open questions and the independen… | Part open | MJ: (b) who may use an approval, (c) use-time rule, (e) credit_override, (f) repeat call, (g) expiry/offboarded checker |
| B-45 | Found in P1-30 part 2 (audit M6, FLOW-08): a part-delivered order has no end. … | Part open | MJ: when a fully delivered order becomes closed (the remainder rule is decided) |
| B-46 | Found in P1-31 (2026-11-05-claude-p1-31-invoice-composer): (a) no batch or exp… | Part open | MJ: may a delivery go unsigned (closed shop) and what replaces the signature |
| B-47 | Found in P1-30 part 2 (2026-11-05-claude-p1-30-audit-fixes; audit AUTH-03, AUT… | Pending | MJ: keep Confirm email on or off; in-app office recovery or the dashboard step |
| B-48 | Found in the review of P1-30 (2026-11-05-claude-p1-30-audit-fixes): payment re… | Pending | MJ: manager reversal above Rs 10,000; who carries a short-handed reversal; may office cash go below zero |
| B-49 | Found in the review of P1-30: handover settlement (D-46). (a) The dispute stor… | Pending | MJ: is "accept the rep amount" a label or a ledger posting; who may withdraw a count |
| B-50 | Found in the review of P1-30: D-45 wording against the build. (a) The decision… | Pending | MJ: must every manager adjustment need the owner; a reason field on owner discounts |
| B-51 | Found in the review of P1-30: D-47. A collection is refused when cash held plu… | Pending | MJ: should the office home show reps refused by the cap |
| B-52 | Merge order (review of P1-30): P1-31's migration 20261105220000 is already on … | Pending | Closed in this review: the reversal filter is in migration 20261105230000 |
| B-53 | Going live on Railway (2026-11-10-mj-railway-deploy): the web service carried … | Part open | MJ: hosted Site URL/redirects, auth settings, owner account with TOTP, company details |
| B-56 | Public shop (D-53): how does a direct buyer's online order enter the one order… | Pending | MJ: how a direct buyer order enters the one order engine |
| B-57 | Public shop (D-53): does the Shopify store exist? Plan, payment methods (cash … | Pending | MJ: does the Shopify store exist; payments, delivery areas |
| B-58 | Public shop (D-56): wording of the tracking notice, and how long raw events ar… | Pending | MJ: tracking notice wording and raw-event retention |
| B-59 | Public shop (D-55): may the site state the distribution arrangement for these … | Pending | MJ: may the site state the distribution arrangement, and in what words |
| B-63 | P1-05 vault foundation: the supplier identity columns (name, contact, phone, n… | Open | MJ: vault encryption route (plain-text deviation, pgcrypto, or pgsodium parity) |

Already closed before this review (nothing to do): B-01, B-12, B-13, B-18, B-21, B-23, B-24, B-25, B-32, B-33, B-36, B-37, B-40, B-42, B-60.

Answered with a default in force: B-02, B-09, B-10, B-41, B-54, B-55, B-61, B-62.

## 6. Work an agent can pick up without a decision

1. **B-38** — `scripts/service-role-scan.mjs` passes when a `--bundle` directory exists but is empty, because one counter covers sources and bundles. Fix: require at least one scanned file per bundle directory, with a test that an empty directory fails. This is the smallest real security gap on the list: H-18.
2. **B-34** — six `it.fails` DEFECT CHECKs in `supabase/tests/reverify-slices-1-3.test.ts` pin three races and the whitespace rule; the fixes merged (L-0299) and the independent re-run was never recorded. Re-running that file and recording the result closes the row.
3. **B-35** — the `rep-day.tsx` shadowed-variable defect is fixed; what is missing is the browser step for a rep who holds a bag, which the CI rep journey does not exercise. Needs a real-stack run.
4. **B-20** — three client defects found in L-0061 (cross-tab rotation lock, the 30 s claim after a crash, blocked storage leaving the page on Loading). Deferred to P1-09 by the row's own default.
5. **B-17** — TRUNCATE guards on five tables and refusing decisions from suspended makers. Tiny, but the row asks MJ a yes/no first, so it is listed here rather than in §7 by mistake.

## 7. The 32 decisions that only MJ can make

Grouped so they can be answered in batches rather than one at a time:

- **Hosted and human-only steps (6):** B-03, B-15, B-26, B-47, B-53, B-63. Each is a dashboard action, a GitHub secret or a schema/encryption route that section 10 reserves to the owner.
- **Money rules (7):** B-05, B-06, B-08, B-48, B-49, B-50, B-51. These fix thresholds, who carries a shortage, and what the office sees; the code already fails closed until answered.
- **Order and approval semantics (4):** B-31 (a,b,d,e,f,g), B-39 (b,c,e,f,g), B-45, B-46.
- **Rulebook wording (4):** B-27, B-28, B-29, B-30. Doc 04/06 text against what is built; no code changes unless MJ prefers the doc.
- **Public shop (4):** B-56, B-57, B-58, B-59. Nothing is built against a live store until answered.
- **Business policy (7):** B-04, B-07, B-11, B-14, B-16, B-19, B-22. B-14 is a close, not a question: D-30 removed rep order placement and the standing default covers the rest.

## 8. What this review did not do
- It did not answer any of the 32 decisions above. Guessing a threshold, a retention period or a hosting choice would put an invented rule into a system that moves money.
- It did not merge anything. No open pull request had a green required-check set that also cleared a blocker.
- It did not edit `docs/ACTIVITY.md`. Every status change here needs its own log entry and a green `activity:check`, and B-52's row edit belongs in that commit rather than in this report.
- It did not run tests. The numbers in §3 come from GitHub's check runs, not from a local run.
