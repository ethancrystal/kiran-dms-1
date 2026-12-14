# Scope: a working ordering, inventory, billing and sales-rep system

Date: 2026-11-25. Author: AutoClaw (session agent), for MJ.
Status: **draft for decision**. It is not on the ACTIVITY status board, changes no status, and commits no work. Estimates are engineering effort, not calendar dates; each pull request still waits for MJ's merge word (ACTIVITY section 10).

Companion sources: `docs/16-project-completion-goal.md` (business rules), `docs/ACTIVITY.md` (protocol, board, blockers), `docs/log/2026-11-20-mj-rep-scope-stock-investors.md` (the rep-scope ruling this plan obeys), `docs/audit-2026-10-31/execution-map.md` (journeys; its rep-delivery wording is superseded).

## 1. Verdict

Kiran DMS is not an MVP waiting to be built. It is a large, mostly built system whose remaining work is **integration, retirement of superseded flows, and verification**.

- `origin/main` at `8b85856` carries 60 forward-only migrations (20,126 lines of SQL), 323 `app.*` functions, 61 page routes, 66 database test files and 23 Playwright specs.
- The four domains you named exist end to end at the database and RPC layer. What is missing is: a green, trustworthy baseline; screens and rules that match your 2026-11-20 rep ruling; a small number of genuinely absent flows (Excel upload, refunds, offline sync); and proof on a real stack.
- The largest risk is **state divergence**, not missing features: this checkout is 137 commits behind `origin/main` and 6 ahead, with 41 worktrees and 61 local branches. Any estimate or plan written from the working tree understates what exists and overstates the gap.

**Recommended cut:** one pilot territory, office + salon online, rep area narrowed to check-in/out, route, notes and Order Notes, with the rep custody/money/delivery flows retired rather than finished. That is five slices and roughly 22 to 32 engineer-days. Offline sync for the four rep writes adds roughly 5 to 8 engineer-days and is the only item worth negotiating.

## 2. What "working" means

A working system is not a passing build. It is these three journeys, each run on a real local Supabase stack and then once on the hosted pilot project, with every write enforced by the database:

**J1 Office (owner or manager).** Upload a product sheet with unit counts; receive stock; create an order or convert a salon request or a rep Order Note; the credit and discount checks run; approve the delivery; the invoice issues with a gapless number and a PDF; record a cash or bank payment; the receipt prints; the salon's balance and the receivables ageing move.

**J2 Salon.** Accept an invitation; sign in; see the catalogue with its own price and availability only (never unit counts); submit an order request; see the request and then the official order; see the invoice and the balance.

**J3 Sales rep.** Sign in on an approved phone; check in; open today's route; visit a salon and leave a note; leave an Order Note at a prospect; the office approves the salon and converts the note; the rep sees the order status read-only; commission accrues when the office approves the delivery.

Acceptance for each: reachable route, correct role navigation, real errors shown, data survives a reload, negative cases refused (wrong role, other territory, replayed request, bad input), audit chain verifies, and the ACTIVITY section 6 definition of done is met with commands and real output.

A fourth, non-technical criterion matters here: the office users are your wife and mother-in-law. A journey that needs a developer to interpret an error is not working.

## 3. Evidence base

Checked directly on 2026-11-25:

| Fact | Evidence |
|---|---|
| Main line state | `origin/main` `8b85856`; 60 migrations; 323 distinct `app.*` functions; 61 `page.tsx` routes; 66 `*.test.ts` database files; 23 e2e specs |
| Local checkout divergence | `HEAD` `8cf4782`, 137 commits behind `origin/main`, 6 ahead; 41 registered worktrees; 61 local branches |
| Open pull requests | 137 (vault foundation), 149 (two instances and hosted auth), 152 to 154 (dependabot) |
| Lint | `pnpm lint` exit 0, 252 files, 35 warnings, 1 info |
| Typecheck | `pnpm typecheck` exit 0, `apps/web` and `packages/import` both completed |
| Database baseline | **not established in this session**; `B-64` records that the last baseline attempt did not run. The 2026-11-24 closure plan records 4,595 pass and 12 fail on a deployment copy; that figure is unverified here |
| Phase 1 board | 38 rows: 1 `VERIFIED`, 4 `DONE (self-reported)`, 21 `IN PROGRESS`, 12 `NOT STARTED` |

Not checked, and therefore not relied on: a full `db:test` run, the Playwright suites, the hosted Supabase projects, the 41 worktrees' uncommitted contents, and every log entry older than the five newest per area. Two older plan sets in this folder (`2026-11-24-phase-*.md`) were written against a different tree and contradict this one; where they disagree with `origin/main`, main wins.

## 4. Domain state

Verdicts: **WORKS** means built and exercised by a test here; **BUILT, UNPROVEN** means code and tests exist but no real-stack proof in this scope; **SUPERSEDED** means your 2026-11-20 ruling removed the need but the code is still live; **ABSENT** means nothing in the tree.

### 4.1 Ordering

| Capability | Evidence | Verdict |
|---|---|---|
| Product, SKU, price, per-salon price, pictures | `office_upsert_product`, `office_upsert_sku`, `office_set_sku_price`, `office_set_salon_price`; `/office/products` | BUILT, UNPROVEN |
| Salon request to office review to official order | `salon_submit_request` writes the shared `order_intake_card`; `office_open_cards` is the review queue; `/salon`, `/office/orders` | BUILT, UNPROVEN |
| Rep Order Note, including at a pending prospect, to office conversion | `rep_create_card`, `my_cards`, `office_open_cards`; migration `20261120070000`; `/app/order-notes` | BUILT, UNPROVEN |
| Credit gate, discount approval, maker-checker | `build_order`, `request_approval`, `decide_approval` | BUILT, UNPROVEN |
| Delivery with the salon's signed acknowledgement and office approval | `office_approve_delivery`, `office_attach_signature`, `rep_submit_delivery` | BUILT, UNPROVEN |
| Close a part-delivered order with a reason | `office_close_order` in migration `20261122020000`; PR 150 | BUILT, UNPROVEN |
| Invoice issues on approval, gapless per financial year | `finalise_delivery`, `next_doc_number`, invoice snapshot tests | BUILT, UNPROVEN |
| Rep delivers and collects | `rep_deliver`, `rep_record_payment`; still reachable by URL or direct RPC | SUPERSEDED by MJ, 2026-11-20 |
| When a fully delivered order becomes closed | Board blocker B-45, second half | ABSENT (decision) |
| `delivery_mode` semantics | B-31 (e) | ABSENT (decision) |

### 4.2 Inventory

| Capability | Evidence | Verdict |
|---|---|---|
| Warehouse, locations, on-hand as a sum of movements | `stock_on_hand`, `on_hand`, `stock_movement`; `inventory.test.ts` | WORKS |
| Goods in (receipt batch, single-use, replay-safe) | `office_receive_stock`; `/office/stock` goods-in panel on main | BUILT, UNPROVEN |
| Sheet upload of products and unit counts | `origin/main:apps/web/app/office/(shell)/products/upload/page.tsx`; writes through upsert, price and receipt RPCs | BUILT, UNPROVEN |
| Excel `.xlsx` input | Page comment: "CSV (UTF-8); Excel .xlsx is deferred and logged as a deviation" | ABSENT |
| Second bulk path | `office_bulk_import_catalogue` exists in `20261122020000`; no caller under `apps/web` | ORPHAN |
| Restock estimate from history | `office_restock_suggestions`; screen on main | BUILT, UNPROVEN |
| Stock take and cycle count | `record_count`, `stock_count_kind`; `/office/stock/levels` | BUILT, UNPROVEN |
| Salon sees availability only | `warehouse_availability`, `/salon` catalogue | WORKS (P1-39) |
| Rep bag, issue, confirm, return, spot check | `office_propose_stock_issue`, `rep_confirm_stock_issue`, `my_pending_issues` | SUPERSEDED by MJ, 2026-11-20 |
| Batch and expiry | B-46: no data anywhere | ABSENT (deferred) |

### 4.3 Billing

| Capability | Evidence | Verdict |
|---|---|---|
| Invoice document, immutable snapshot, reprint | `invoice_document`, `invoice_document_live`; `invoice-document.test.ts` | WORKS |
| Server-side PDF with logo | PR 145 merged on main (`c9df960`); `apps/web` PDF route | BUILT, UNPROVEN |
| Cash and bank payment, allocation, reversal | `office_record_payment`, `office_record_cash`, `office_reverse_payment`; `payments.test.ts` | BUILT, UNPROVEN |
| Receipt document | `receipt_document`, `/office/receipts/[id]` | BUILT, UNPROVEN |
| Receivables ageing and salon balance | `office_receivables_ageing`, `salon_balance`, `/office/receivables` | BUILT, UNPROVEN |
| Write-off with maker-checker, owner or manager | `owner_writeoff_receivable` in `20261122020000`; `/office/writeoffs`; B-39 decision | BUILT, UNPROVEN |
| Bank deposits | `office_record_bank_deposit`, `office_bank_deposits`; `/office/deposits` | BUILT, UNPROVEN |
| Installments and credit exposure | `plan_schedule`, `installment_state`, `salon_exposure` | BUILT, UNPROVEN |
| Refund on salon request with owner approval | Note N-1 in `docs/decisions/2026-11-19-mj-answers.md`; no `refund` anywhere in code | ABSENT |
| SMS receipt | No adapter; B-08 provider question | ABSENT |
| Rep cash collection, handover, intraday cap | `rep_record_payment`, `office_count_handover`, `office_cash_cap_reps`; still live | SUPERSEDED by MJ, 2026-11-20 |

### 4.4 Sales rep

| Capability | Evidence | Verdict |
|---|---|---|
| Invitation, device approval, MFA, suspension | `office_invite`, `approve_device`, `office_set_member_status`; `/office/devices` | BUILT, UNPROVEN |
| Check-in and check-out, open day, office force-close | `rep_check_in`, `rep_check_out`, `office_force_close_rep_day`; `/app/day` | BUILT, UNPROVEN |
| Route, due list, manual stops | `my_route`, `rep_add_stop`, `due_list`; `/app/route` | BUILT, UNPROVEN |
| Visits, salon notes, stages, phone reveal | `log_visit`, `add_salon_note`, `salon_visits`, `reveal_phone` | BUILT, UNPROVEN |
| Order Notes at approved and pending salons | `rep_create_card`; `/app/order-notes` | BUILT, UNPROVEN |
| Commission rates, statement, payment history | `office_set_commission_rate`, `my_commission`, `office_record_commission_payment`; `/app/commission` | BUILT, UNPROVEN (rates need MJ) |
| Read-only orders and order status | `my_orders`, `my_territory_orders`; `/app/orders` | BUILT, UNPROVEN |
| Offline queue, sealed store, sync history | `apps/web/lib/outbox/*`; `/app/outbox` | BUILT, NOT WIRED: no page calls submit and `startSync` is not mounted |
| One-hour window for a captured offline check-in | B-31 (c) answered by MJ; not implemented at the server | ABSENT |
| Bag, delivery, cash pages | `/app/stock` redirects; delivery and handover pages still exist and still work | SUPERSEDED, residual |

## 5. MoSCoW

Effort: XS under a half day, S half to one day, M two to three days, L about a week, XL over two weeks. Value is tied to J1 to J3.

| # | Item | MoSCoW | Effort | Value | Quadrant | Phase |
|---|---|---|---|---|---|---|
| 0.1 | Consolidate onto `origin/main`; one branch per slice; freeze the other worktrees | Must | M | High | Quick win | v1 |
| 0.2 | Green baseline: lint, typecheck, unit, `db:test`; triage the recorded 12 failures | Must | M (risk XL) | High | Strategic bet | v1 |
| 0.3 | Hosted readiness: migrations, auth settings, owner TOTP, redirects (agent prepares, MJ executes) | Must | S | High | Quick win | v1 |
| 1.1 | Prove J1 office ordering on a real stack, including discount and credit refusal | Must | M | High | Quick win | v1 |
| 1.2 | Prove salon request to official order | Must | S | High | Quick win | v1 |
| 1.3 | Prove rep Order Note to official order, including a pending prospect | Must | S | High | Quick win | v1 |
| 1.4 | Resolve and implement order end states: fully delivered order closes; remainder close; `delivery_mode` | Must | M | Medium | Strategic bet | v1 (needs MJ) |
| 1.5 | Retire rep delivery at the database and UI, keep office dispatch | Must | M | High | Strategic bet | v1 |
| 2.1 | Prove goods-in, stock take and restock estimate, including replays | Must | S | High | Quick win | v1 |
| 2.2 | Excel `.xlsx` support in the sheet upload, plus a dry-run preview | Must | M | High | Quick win | v1 |
| 2.3 | Retire rep bag, issue, confirm, return and spot check; warehouse and office only | Must | M | High | Strategic bet | v1 |
| 2.4 | Delete or wire the orphan `office_bulk_import_catalogue` (one sheet path, not two) | Should | XS | Low | Fill-in | v1 |
| 3.1 | Prove invoice issue, numbering, snapshot immutability and PDF | Must | M | High | Quick win | v1 |
| 3.2 | Prove payments, reversal, receipt, ageing and deposits | Must | M | High | Quick win | v1 |
| 3.3 | Prove write-off with maker-checker at AAL2 | Must | S | Medium | Quick win | v1 |
| 3.4 | Retire rep cash collection, handover and the rep cash cap | Must | M | High | Strategic bet | v1 |
| 3.5 | Refunds: salon request plus owner approval | Should | M | Medium | Fill-in | v1.1 |
| 3.6 | SMS receipts | Could | M plus provider | Low | Avoid for now | v2 |
| 4.1 | Prove J3 rep day: check-in, route, visit, note, Order Note, device binding | Must | M | High | Quick win | v1 |
| 4.2 | Server-side one-hour window for a captured offline check-in | Must | S | Medium | Quick win | v1 |
| 4.3 | Wire the offline outbox for check-in, visit, note and Order Note, with rejection shown | Must | L | High | Strategic bet | v1 |
| 4.4 | Set real commission rates and prove the statement and payment | Must | S (data from MJ) | Medium | Quick win | v1 |
| 5.1 | RLS matrix and attack suites green as real signed-in roles | Must | M | High | Strategic bet | v1 |
| 5.2 | Three journeys in CI on a real local stack, failing loudly if the stack does not start | Must | L | High | Strategic bet | v1 |
| 5.3 | Board rows to `VERIFIED` with evidence; one final report | Must | M | High | Quick win | v1 |
| 6.1 | Owner dashboard, in-app notifications | Should | M | Medium | Fill-in | v1.1 |
| 6.2 | Physical count variance approval beyond stock take | Could | M | Low | Fill-in | v1.1 |
| 6.3 | Supplier vault, purchase orders, documents, grants | Won't (this phase) | XL | Medium | Avoid | v2 |
| 6.4 | Public shop, Shopify, storefront tracking | Won't (this phase) | XL | Medium | Avoid | v2 |
| 6.5 | Independent agents and agent pricing | Won't (this phase) | L | Low | Avoid | v2 |
| 6.6 | Reminder scheduler and e-mail | Won't (this phase) | M | Low | Avoid | v2 |
| 6.7 | Batch and expiry tracking | Won't (this phase) | L | Low | Avoid | v2 |
| 6.8 | Second Supabase instance and map provider | Won't (this phase) | L | Low | Avoid | v2 |

## 6. Value-effort matrix

```
 High value │
            │  Strategic bets                 Quick wins
            │  offline outbox (L)             baseline green (M)
            │  retire rep custody (M)         prove J1/J2/J3 (M)
            │  real-stack journeys (L)        hosted readiness (S)
            │  order end states (M)           xlsx upload (M)
 ───────────┼─────────────────────────────────────────────────
            │  Avoid                          Fill-ins
            │  vault, storefront              refunds (M)
            │  agents, reminders              orphan RPC cleanup (XS)
            │  batch/expiry, map              owner dashboard (M)
 Low value  │  SMS receipts
            └──────────────────────────────────────────────────
              High effort  ←──────────────→  Low effort
```

## 7. MVP cut line

### v1: pilot-ready

- 0.1 to 0.3 foundation and hosted readiness
- 1.1 to 1.5 ordering
- 2.1 to 2.3 inventory
- 3.1 to 3.4 billing
- 4.1 to 4.4 rep
- 5.1 to 5.3 verification

Total: roughly **22 to 32 engineer-days** (about 5 to 6.5 engineer-weeks), driven mainly by verification breadth and by the database-side retirement of rep custody and cash.

Offline (4.3) is the one item I would let you move. Including it: **27 to 40 engineer-days**. Excluding it, the rep app is online-only during the pilot and that must be logged as a `DEVIATION` against NFR-01, not treated as a quiet cut. My recommendation is to include it: the rep's whole job is in the field, and retrofitting the queue after the pilot touches every write path again.

On the cut line, and why:

- Everything above already has a database function and, in most cases, a screen and tests. The work is proving it, then fixing what the proof finds. That is cheap per item and expensive in aggregate, which is why the verification slice is not optional.
- Retiring rep custody and cash is in v1 because leaving them live contradicts your 2026-11-20 ruling at the security boundary, and because it closes two open blockers: B-49 (handover variance) and B-51 (who sees reps refused by the cash cap) become moot, and B-48(b) (office cash after a short-handed reversal) loses its subject. It also removes the largest block of tests that would otherwise need re-verification.
- Order end states stay in v1 because a part-delivered order with no end corrupts receivables exposure, which is a billing defect, not a nicety.
- Refunds move to v1.1: your note N-1 defines the rule, but no pilot salon will need a refund in week one, and building it now expands the money surface before the payment path is proven.
- Vault, storefront, agents, reminders, batches and the second instance are out. None of the three journeys needs them. The vault in particular is a Phase 1 board item with an undefined blocker (B-63); keeping it in the claim makes the phase unclosable for no business gain in these four domains.

## 8. Phase roadmap

| Phase | Content | Effort | Milestone | Decision point |
|---|---|---|---|---|
| v1a | 0.1 to 0.3, 5.1 | 6 to 9 d | Green baseline on `origin/main`; hosted project reachable with the owner signed in | MJ: approve the plan and the retirement of rep custody and cash |
| v1b | 1.1 to 1.5, 2.1 to 2.3, 3.1 to 3.4, 4.1, 4.2, 4.4 | 12 to 17 d | J1, J2 and J3 pass on a local stack | MJ: B-31 (d) and (e), B-45 closure rule, real prices and rates (B-10, B-54) |
| v1c | 4.3 offline, 5.2, 5.3 | 9 to 14 d | Three journeys in CI; board rows verified; final report | MJ: pilot go or no-go |
| Pilot | One territory, 4 weeks, Excel frozen (`P1-13`) | MJ-run | Gate 1 evidence | After week 1: is offline good enough; after 20 days: Gate 1 |
| v1.1 | Refunds, owner dashboard, notifications, orphan cleanup | 5 to 8 d | Post-pilot friction removed | MJ: which pilot complaints to fund |
| v2 | Vault, storefront, agents, reminders, batches | not estimated | Phase 2 | MJ and Gate 1 |

Calendar depends on merge cadence: every pull request needs your word, and the repo's checks must be green on the exact head before a merge. The effort figures assume one agent and no waiting.

## 9. Decisions only you can make

| # | Question | Blocks | Default if you stay silent |
|---|---|---|---|
| 1 | Approve the scope changes: retire rep custody, delivery and cash at the database, and drop the vault from the Phase 1 claim | v1a, v1b | Nothing is retired; the vault stays a phase blocker |
| 2 | Offline in v1 or v1.1 | v1c | Included in v1 |
| 3 | B-31 (d): one invoice per delivery or one per order | J1 billing | As built: one per delivery |
| 4 | B-31 (e): what `delivery_mode` changes, now that reps do not deliver | Order/delivery model | As built: ignored; retirement makes it moot |
| 5 | B-45: when a fully delivered order becomes closed | Order end states | As built: stays open until fully paid |
| 6 | B-10 and B-54: the real catalogue, prices and commission rates | Any real invoice or commission | Dummy `[Dummy]` data only |
| 7 | B-53 (b) to (d) and B-47: hosted auth settings, redirect URLs, owner account, confirm-email | Hosted run-through | Nothing hosted is proven |
| 8 | B-64: re-run the baseline gates with timings inside the tool limit | Everything | No green baseline, no build |
| 9 | B-08: SMS provider for receipts | SMS receipts only | Printed and PDF receipts |

## 10. Risks

1. **Stale working tree.** The local checkout is 137 commits behind and 6 ahead. Building here produces work that conflicts with main and estimates that ignore merged features. Mitigation: start every slice from a fresh branch off `origin/main`.
2. **Branch and worktree sprawl.** 61 local branches, 41 worktrees, several holding unmerged work (invoice PDF, close order, deposits, write-offs, goods-in, sheet import). Duplicate implementations already exist (two bulk import paths). Mitigation: a named owner per branch, one line per branch in a log entry, and no new implementation before the inventory is agreed.
3. **Unproven baseline.** B-64 is open. Until `db:test` runs to completion and its failures are triaged, no one can tell a new failure from an old one. This is the first gate.
4. **Verification debt.** 1 of 38 Phase 1 rows is `VERIFIED`. Many rows say "merged, awaiting an independent check". A merge is not a pass.
5. **Dummy data.** No real prices, rates or catalogue exist in the repo, by design (H-04). The system cannot invoice real money until you supply them.
6. **Hosted state unknown.** A migration in the repo does not mean it is applied anywhere. B-53 and B-62 are still partly open.
7. **Scope pull.** Storefront, investor returns and the vault all have momentum in the docs. Each is a phase of its own; letting any of them into this cut doubles it.

## 11. Assumptions

- "Billing" means the customer side: invoice, receipt, payment, receivables, write-off, deposit. Supplier payables belong to the vault (P1-05), which this scope excludes.
- "Working" is judged in one pilot territory with synthetic or `[Dummy]` data first, then real data entered by you or the office.
- Your 2026-11-20 ruling stands: no rep bag, no rep delivery, no rep money handling, and delivery is done by other employees with no dedicated feature.
- The salon portal stays invitation-only with one login per salon (L-0376, L-0382).
- Estimates are for one competent agent including tests and log evidence, not calendar promises.

## 12. How this plan is checked

This document is advisory and sets no status. Each slice becomes one branch, one pull request and one `TASK` entry in `docs/log/`, with the commands, the real result and the commit in it. The board row changes only when that evidence exists. The scope is met when the three journeys pass on a real stack, the board has no `IN PROGRESS` row in these four domains, and the final report carries one verdict.