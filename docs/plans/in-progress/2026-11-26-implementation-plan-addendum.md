# Implementation plan addendum (2026-11-26): review reconciliation and the functionalities MJ requires

Status: active addendum to the parent plan. Base for every slice: `origin/main` `0a5246e`. The parent plan is
[2026-11-25-implementation-plan.md](2026-11-25-implementation-plan.md) (23 slices, S1 to S23); it was copied
unchanged into this folder from branch `work/v1-impl-2026-11-25b` (commit `c95bb0e`) so the plan and its addendum
travel together. Where the two disagree on scope, this addendum wins, because it carries the later instruction.

## 1. Why this addendum exists

1. A strict review of a later plan document against `origin/main` `0a5246e` (reports in `derived/review/`:
   `implementation-plan-7-review.md` and six area files) found about 15 claims wrong or stale, in both directions:
   it promised capabilities that do not exist, and missed things that do.
2. MJ ruled in chat on 2026-11-26 that the promised-but-unbuilt capabilities are required, and asked for them to be
   added to the plan.

## 2. MJ's instruction (2026-11-26, quoted verbatim)

> I need all tehse functionalituies too
>
> — xlsx import, PDF watermark, 60-minute check-in rule, wired offline sync, three named test files — and misses things that do exist — the invoice_snapshot table is real, stock_lot batch/expiry shipped against blocker B-46, a cron-reminders API route, packages/shared, /office/team). The code on the sampled surface passes the approval bar; the plan document does not and must not be used for closure decisions until corrected. add it to plan

## 3. What the instruction decides

| # | Item | Reading | Slice |
|---|---|---|---|
| 1 | xlsx import | Required on the path the office actually uses | S10 `inventory-xlsx` |
| 2 | PDF watermark | Required on the server-rendered invoice PDF | S13b `billing-pdf-watermark` |
| 3 | 60-minute check-in rule | Required, server-enforced (B-31(c): a check stays valid for an hour) | S17 `rep-offline-window` |
| 4 | Wired offline sync | Required end to end: capture on the phone, send when the signal returns | S18 `rep-offline-wire` |
| 5 | Three named test files | Required as real files with real assertions: `s4-orders-office-prove.test.ts`, `import-parser.test.ts`, `route-map.test.ts` | S4b, S10b, S16b |
| 6 | `stock_lot` batch/expiry | **Kept and made usable.** MJ's sentence lists it among the things he needs; this is read as his decision on the note "removal is MJ's decision" (`docs/log/2026-11-23-gemini-port.md`). If he meant otherwise, S9b is dropped before merge. | S9b `inventory-stock-lots` |
| 7 | `invoice_snapshot`, `/api/cron/reminders`, `packages/shared`, `/office/team` | Exist already: recorded in section 5 so nothing rebuilds them | none |

## 4. Added slices

All start from `origin/main` `0a5246e`, each on its own branch `v1/<slice-id>` in its own worktree, per the parent
plan's ground rules. Files are disjoint across the running slices except where noted.

| Slice | Domain | Branch | What it delivers | Status on 2026-11-26 |
|---|---|---|---|---|
| S6 `order-end-states` | ordering | `v1/order-end-states` | Part-delivered order closes with a reason (B-45, decided half); exposure drops | builder running |
| S4b `orders-office-prove` (database half) | ordering | `v1/orders-office-prove-db` | `supabase/tests/s4-orders-office-prove.test.ts`: order, credit hold, discount maker-checker, delivery, gapless invoice, snapshot, replay, refusals | builder running |
| S10 `inventory-xlsx` | inventory | `v1/inventory-xlsx` | `.xlsx` on the wired upload page via `exceljs` (dynamic import), same preview and validation as CSV | builder running |
| S9b `inventory-stock-lots` | inventory | `v1/inventory-stock-lots` | Lot capture form and expiry alerts on `/office/stock`; lot tied to its goods receipt | builder running |
| S10b `import-parser` | inventory | to create after S10 | `apps/web/lib/import-parser.ts` and `import-parser.test.ts`: zip-bomb cap, macro (VBA) rejection, formula-cell handling, BOM | waits on S10 (it builds on S10's workbook reader) |
| S15 `billing-writeoff-approval` | billing | `v1/billing-writeoff-approval` | Write-off requested by one office user and decided by another; owner or manager (2026-11-20 decision) | builder running |
| S13b `billing-pdf-watermark` | billing | `v1/billing-pdf-watermark` | Watermark layer in the PDF renderer for drafts and unambiguous document states | builder running |
| S17 `rep-offline-window` | sales rep | `v1/rep-offline-window` | One-hour window enforced in `app.rep_check_in`; midnight case proven | builder running |
| S18 `rep-offline-wire` | sales rep | `v1/rep-offline-wire` | Check-in/out, visit, note and Order Note go through the outbox; `startSync` mounted; refusals visible | builder running |
| S16b `rep-route-map` | sales rep | `v1/rep-route-map` | `apps/web/lib/route-map.ts` and `route-map.test.ts`: one shared scale with the cosine correction; used by `/app/route` | builder running |

Shared-file notes: S15 is the only slice that edits `supabase/tests/operational-completion.test.ts` (one existing
assertion moves because the decision changed it); S6 and S9b put their tests in new files for that reason. S17 may
have to update check-in fixtures in other test files that pass an old fixed `p_at_client`; each change is listed in
its entry.

Proof rule, unchanged: the real-stack journeys (parent plan S4, S5, S9, S13, S14, S16) need Docker, which the build
host does not have. The honest proof is the CI `e2e-stack` job on the pushed head of each pull request. Nothing is
marked `VERIFIED` on a local run alone.

## 5. Already exists: recorded, not rebuilt

| Thing | Evidence on `origin/main` `0a5246e` | Remaining gap |
|---|---|---|
| `public.invoice_snapshot` | `20261105220000_invoice_composer_signature.sql:40, 104-105, 123-124, 568-580`: real table, append-only, select-only grant, written by an AFTER INSERT trigger | none |
| `stock_lot` batch/expiry | `20261122020000_operational_completion.sql:1126-1240`: `public.stock_lot`, `app.office_record_stock_lot`, `app.office_stock_expiry_alerts` | no screen called it and the quantity was caller-declared: S9b |
| `/api/cron/reminders` | `apps/web/app/api/cron/reminders/route.ts`: bearer cron path and owner-only interactive path | Railway schedule and email adapter (B-61: needs MJ's vendor and sender) |
| `packages/shared` | `packages/shared/src/{rpc-contract,types,schemas}.ts`, consumed by the `/shop` pages | some `rpc-contract` entries name functions that exist only in migrations; the root `CLAUDE.md` line "planned, not built yet" is stale |
| `/office/team` and `/office/people` | `apps/web/app/office/(shell)/team/page.tsx`, `people/page.tsx` (distinct purposes) | none |
| Office and salon sign-in | Office: email + password + mandatory TOTP at AAL2. Salon: 6-digit email code. `/invite/[token]` and `/salon/signup` both create a login | none |

## 6. Parent-plan claims corrected by the review

These are the claims a reader of the earlier plan documents could still meet. They are corrected here so no slice is
specified against them:

- Sheet upload is CSV-only today; `.xlsx` arrives with S10. No zip-bomb cap or macro rejection exists until S10b.
- The PDF renderer has no watermark until S13b; only the draft HTML print sheet marks drafts.
- The 60-minute check-in rule is enforced nowhere until S17; the client sends its timestamp unconditionally.
- The outbox is built and unit-tested but unwired until S18: `startSync` has no caller, and the `/app/outbox` page
  copy "sent by themselves" is false until then.
- The office signs in with email + password + TOTP (no Google, no OTP first factor); the salon portal uses an email
  code (no magic link); two pages create a login.
- `app.office_close_order` closes a delivered, fully settled order only; the decided part-delivered remainder close is
  S6.
- The write-off is owner-only in one step today; the maker-checker path is S15.
- The rep bag, delivery and handover pages are redirect stubs already; their database grants and tests remain.
- The named test files `s4-orders-office-prove.test.ts`, `import-parser.test.ts` and `route-map.test.ts` did not
  exist; they are S4b, S10b and S16b. The database suite holds about 1,250 tests in 69 files and CI runs 10 required
  checks, not 67 tests and 7 checks.

## 7. Still waiting on MJ

| Question | Blocks | Default |
|---|---|---|
| Q1: revoke the rep delivery, bag and cash writes in the database | S7, S8, S12 | nothing is revoked |
| S11: retire the orphan bulk-import path (`app.office_bulk_import_catalogue`, `/api/import/parse`) | S11 | both paths stay |
| Q3: hosted steps (site URL, auth settings, owner with TOTP) and read-only staging checks | S3 | no hosted proof |
| Q2: is the vault (P1-05) inside this cut line | final verdict wording | reported as out of scope |
| Q6: the real catalogue, prices and commission rates | every real invoice | `[Dummy]` values |
| B-61: transactional email vendor and sender | reminder delivery | dry-run `not_configured` guard |

## 8. Order of work for this round

1. The nine running slices land as separate pull requests; each is reviewed against the parent plan's ground rules
   before it is pushed.
2. CI on each pull request is the full database suite and the real-stack journey: the first complete database
   baseline on `origin/main` comes from there (the local host cannot finish the clone-heavy files in useful time).
3. S10b follows S10. The remaining proof journeys (S4 and S5 ordering, S9 inventory, S13 and S14 billing, S16 rep)
   follow the first CI run, so they are written against code that has passed the suite once.
4. Nothing merges without MJ's word in chat for that pull request.