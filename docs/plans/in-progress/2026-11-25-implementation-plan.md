# Implementation plan: the v1 cut line (ordering, inventory, billing, rep)

Date: 2026-11-25. Author: planning agent (AutoClaw, workflow subagent). For MJ.
Status: **advisory**. This plan sets no status on the ACTIVITY board, changes no code, and commits no work. Every slice below becomes one branch, one pull request and one `docs/log/` `TASK` entry; the board row moves only when that entry carries the evidence (ACTIVITY §12, §4). Every pull request waits for MJ's merge word for that pull request (master prompt, change control).

It executes the v1 cut line of `docs/plans/in-progress/2026-11-25-scope-ordering-inventory-billing-rep.md` (§7 of that document). Where this plan and the scope disagree, the scope wins and the difference is a defect in this file. Where either disagrees with `docs/16-project-completion-goal.md`, ACTIVITY §5 or an MJ `DECISION` entry, that source wins (ACTIVITY §1).

> **Where the scope document lives.** The scope is untracked in the main checkout at `/K/docs/plans/in-progress/2026-11-25-scope-ordering-inventory-billing-rep.md`; it does **not** exist on `origin/main` and is not in this worktree. Slice 1 copies it into the branch it works on, unchanged, so every later agent can read it from inside the repository. Until that copy lands, an agent working in a fresh worktree cannot read the scope at all.

## 1. What this plan is built on

Read for this plan, in this order:

| Source | What it governs here |
|---|---|
| `docs/plans/in-progress/2026-11-25-scope-ordering-inventory-billing-rep.md` §7, §9, §10 (main checkout; untracked) | The v1 cut line, the nine decisions MJ holds, the risks |
| `docs/16-project-completion-goal.md` (whole file) | Business rules: the office, the rep (read-only), the salon, one order engine, delivery approval, no duplicate ledgers |
| `docs/ACTIVITY.md` §5 (lines 127–184), §6 (185–228), §12 (315–437), §14 (445–515) | Hard rules H-01…H-27, the Definition of Done, the board, the blockers |
| `docs/log/2026-11-20-mj-rep-scope-stock-investors.md` | MJ's 2026-11-20 ruling: no rep bag, no rep delivery, no rep money; stock at delivery; sheet upload; availability-only catalogue |
| `docs/log/2026-11-22-rep-area-cleanup-verified.md`, `docs/log/2026-11-22-fe-rep-area-cleanup.md` | The rep UI half of that ruling is already done and verified (P1-47): `/app/stock`, `/app/deliveries`, `/app/handovers`, `/app/orders/[id]/deliver` are redirects |
| `docs/log/2026-11-25-office-deposits-writeoffs.md` | Bank deposits and write-off screens exist; the write-off function still does not match MJ's 2026-11-20 ruling |
| `docs/log/2026-11-24-order-closure-screen.md` | `office_close_order` has a caller and a database guard test; only a *delivered* order can close |
| `docs/log/2026-11-22-p1-45-goods-in-restock-reverified.md` | Goods-in is verified, including multi-line batches and replay |
| `docs/decisions/2026-11-19-mj-answers.md` (`#text=a check will stay valid for an hour`, `#text=closing the rest of a part-delivered order`) | B-31(c) one hour for a captured check-in; B-45 remainder close is decided, delivered→closed is not |
| `docs/decisions/2026-11-20-mj-writeoff-and-cleanup.md` | An owner **or** a manager decides every write-off, AAL2, checker never the maker |
| `docs/plans/in-progress/2026-11-08-p1-09-offline-rep-app.md` (Task 1, decisions 4–5) | The captured-time day, the queue contract, rejection handling; its 48-hour window is superseded by the one-hour answer |

## 2. Ground rules that apply to every slice

1. **Read before editing.** `CLAUDE.md`/`AGENTS.md`, `docs/ACTIVITY.md` §0–§5 plus §12 and §14, the five newest `docs/log/` entries for the slice's area (not a sweep of the log; `archive.md` is frozen), and the specific decision entries named in the slice. Then `pnpm agent:preflight`; a failure is a stop condition.
2. **Branch from `origin/main`, never from another slice's branch.** Branch name `v1/<slice-id>`; worktree under `.worktrees/v1-<slice-id>`. ACTIVITY §3 forbids stacking; if a slice cannot start because the previous PR is unmerged, it may start only when its files are disjoint, and its log entry says so.
3. **One log entry per slice**, `docs/log/YYYY-MM-DD-<branch-slug>.md` (the branch's `/` becomes `-`), with the `TASK` header, a non-empty Evidence section, real command output, the commit SHA, the pull request, and the security checklist. Sign it: agent, model, branch. Timestamps are PKT.
4. **The seven required checks** must be green on the exact head: `activity-log-check`, `db-tests`, `typecheck` (which also builds and runs the service-role scan), `docker-image`, `lint`, `dependency-audit`, `secret-scan`, `e2e`, `e2e-stack`, plus `agent-policy-files` (CI job names: `.github/workflows/ci.yml:12` onward; `agent-compliance.yml:13`). Do not claim a check is required without reading the run.
5. **Coverage matrix.** `node scripts/coverage/check.mjs` fails if a `page.tsx` under `apps/web/app` is not cited in `docs/coverage/matrix.yaml`, and if a `VERIFIED`/`DONE (self-reported)` row's evidence path does not exist (`scripts/coverage/check.mjs:16-18`). A slice that adds a route or moves a row's status updates the matrix in the same PR; a slice that retires a route updates the row that cited it.
6. **What can be proven locally on this host.** `pnpm db:test` (embedded Postgres), `pnpm lint`, `pnpm typecheck`, `pnpm -C apps/web test`, `pnpm -C apps/web build`, `pnpm activity:check`, `node scripts/coverage/check.mjs`, `pnpm agent:preflight`. The **real-stack** suites (`e2e-stack`, `pnpm test:e2e:stack`) need Docker, which this Windows host does not have; the honest proof is the CI `e2e-stack` job on the pushed head, and the entry says "not run locally, CI job <run id>". `pnpm -C apps/web test:e2e` (the rep PWA suite) needs Playwright browsers installed.
7. **Money, stock, stage, credit and approval writes stay behind `security definer` functions with a pinned `search_path` and a `client_id`** (H-08). No new direct table write from a page. No new table without RLS enabled *and* forced, its policies and its matrix rows in the same migration (H-13).
8. **Never weaken a control to finish a slice** (H-16). Never delete, skip or loosen a test because behaviour changed: rewrite it to assert the new behaviour and say in the entry what coverage moved.
9. **Migrations are forward-only**, named with the next unused timestamp in file-name order after `20261122120000`. A migration never edits an applied one.
10. **No hard delete of a business record** (H-07). Retirement is revoke-and-redirect (§6), never `drop table`.

## 3. The dependency graph

```
S1 workspace + scope copy
S2 baseline green  ─────────────┐
S3 hosted readiness (MJ)         │  independent of the rest;
                                 │  if blocked, continue at S4 and log it
S4 ordering: prove J1 office  ──► S5 ordering: intake → order ──► S6 order end states
                                                                      │
S7 retire rep delivery ◄──────────────────────────────────────────────┘ (needs the office
   │                                                                    delivery path proven in S4)
S8 retire rep bag ──► S9 inventory prove ──► S10 xlsx ──► S11 one sheet path
S12 retire rep cash ──► S13 invoice prove ──► S14 money prove ──► S15 write-off approval
S16 rep: prove J3 ──► S17 one-hour window ──► S18 wire the outbox ──► S19 commission rates
S20 security sweep (RLS matrix + attacks, after S7/S8/S12)
S21 three journeys in CI (after S4–S6, S9, S16)
S22 independent verification ──► S23 final report
```

Each arrow means "the later slice reads files the earlier one changes". Where there is no arrow, the later slice can run in parallel if its files are disjoint.

## 4. The canonical command set

Referenced by every slice as **CANON**. Run from the worktree root.

```bash
pnpm install --frozen-lockfile
pnpm agent:preflight
pnpm lint
pnpm typecheck
pnpm -C apps/web test
pnpm -C apps/web build
pnpm db:test
pnpm activity:check
node scripts/coverage/check.mjs
```

One database file: `pnpm exec vitest run --config supabase/tests/vitest.config.ts <file>.test.ts` (this form is proven in `docs/log/2026-11-24-order-closure-screen.md`). One Playwright stack test, where Docker exists: `pnpm -C apps/web exec playwright test -c playwright.stack.config.ts -g "<test title>"`. CI view of the PR: `gh pr checks <n> --watch`.

---

## 5. The slices

### S1 — `workspace-consolidation` — every slice starts from `origin/main`, and nobody duplicates another worktree's work

**Scope item:** 0.1. **Waits on MJ:** no.
**Why first:** the scope's risk 2 is 41 worktrees and 61 branches, several holding unmerged work; ACTIVITY §3 says a branch and its pull request are the claim, so the claim cannot be checked without an inventory. Building from the stale local checkout (137 behind, 6 ahead) produces work that conflicts with main.

**Change (no product code):**
- `docs/plans/in-progress/2026-11-25-scope-ordering-inventory-billing-rep.md` — copied in unchanged from the main checkout (§0 above).
- `docs/log/2026-11-25-v1-workspace-consolidation.md` — one table of every local branch and worktree: name, ahead/behind `origin/main`, whether it is checked out, whether it has an open PR, whether its commits are already on main, and a one-line verdict (keep as evidence / safe to leave / owner named).
- `docs/ACTIVITY.md` §14 — only if the inventory finds work that must be kept and is not on main: a row naming it. No status change otherwise.

**Commands:**
```bash
git fetch origin
git log --oneline -1 origin/main
git worktree list
git branch -vv --no-merged origin/main
gh pr list --state open --limit 200
git log --oneline origin/main..<branch>        # per branch, in the table
pnpm agent:preflight
pnpm activity:check
```

**Done when:** the table exists, every branch not on `main` has a verdict, the scope document is committed, and the entry records the `origin/main` SHA it was written against. No branch, worktree or file outside the two named above is touched.

---

### S2 — `baseline-green` — `db:test`, lint, typecheck and the web unit tests pass on a branch off `origin/main`, or every remaining failure is a logged BLOCKER with its test name and cause

**Scope item:** 0.2. **Waits on MJ:** no (B-64 is engineering, not a decision).
**Why here:** ACTIVITY §2.6 and B-64. Without a baseline nobody can tell a new failure from an old one, and every later slice's "it passed" is worthless. The scope records 4,595 pass / 12 fail on a *deployment copy*, unverified on this tree.

**Change:** no planned source change. Expected outputs:
- `docs/log/2026-11-25-v1-baseline.md` — the numbers, per command, plus a triage table: test file, test name, SQLSTATE or assertion, cause class (environment / seed ordering / code defect / flaky), verdict.
- `supabase/tests/setup/global-setup.ts` or `supabase/tests/vitest.config.ts` — only if a failure is genuinely environmental (collation, port, timeout). A code defect found here is **not** fixed in this slice unless it is a one-line seed fix; it gets its own slice named in the entry, because this slice's job is to say what is true, not to change behaviour under a baseline claim.
- `docs/ACTIVITY.md` §14 B-64 row — updated with the real result.

**Commands (CANON, plus):**
```bash
pnpm db:test                                   # full suite: the point of the slice
pnpm exec vitest run --config supabase/tests/vitest.config.ts <failing>.test.ts
```

**Done when:** the exact pass/fail counts are in the entry; every failure is either fixed (environment/seed only) or logged as a BLOCKER row with the test name, and `pnpm db:test` is green or B-64's row says precisely what is red and why. **Do not** proceed to build on red without that BLOCKER row (ACTIVITY §2.6).
**Risk, stated:** if `db:test` cannot finish inside the tool limit, stop, record the partial run with the file it reached, and log B-64 as still blocking. A partial run is not a baseline.

---

### S3 — `hosted-readiness` — the hosted run-through is one ordered instruction sheet, and everything verifiable from the repository is verified

**Scope item:** 0.3. **Waits on MJ:** **yes** — see §7 Q1. The slice cannot produce its proof (a hosted call answering) without MJ's dashboard steps and either read-only access or MJ running the smoke.

**Change:**
- `docs/runbooks/owner-bootstrap.md` — one new section, "Applying the migrations and proving the hosted run-through", with: the ordered list of all 60 migration files (from `supabase/migrations/`, in file-name order), the Supabase CLI command MJ runs, the exposed-schema check (`app`, `vault_api`, `storefront` if P1-33 lands; never `control`, `supplier_vault`), the exact Site URL and redirect URLs for the Railway host, the TOTP/email settings of B-53(c), and the confirm-email choice of B-47(a).
- `docs/log/YYYY-MM-DD-v1-hosted-readiness.md` — what the agent verified from the repo, what only MJ can do, and the `pnpm staging:smoke` result.

**Commands:**
```bash
pnpm staging:smoke        # needs NEXT_PUBLIC_SUPABASE_URL / ANON_KEY for staging; read-only
pnpm db:test              # proves the migration set applies to a fresh database
pnpm agent:preflight
pnpm activity:check
```

**Done when:** the runbook section is committed, the migration list matches `supabase/migrations/` file-for-file, `pnpm staging:smoke` either passes (paste the output) or is recorded as "not run: MJ's credentials" with the exact command MJ should run. **Never** run a migration, SQL or a data read against staging or production (H-19); a migration file in the repo does not mean it is applied anywhere.

---

### S4 — `orders-office-prove` — the office can create an order, be refused by credit, need a second pair of eyes on a discount, deliver, and issue a gapless invoice, all on a real stack

**Scope item:** 1.1 (J1, ordering half). **Waits on MJ:** no.

**Screens and files:**
- `apps/web/app/office/(shell)/orders/page.tsx` (`office_orders`, `office_create_order` at line 161)
- `apps/web/app/office/(shell)/orders/[id]/page.tsx` (`office_deliver`, `cancel_order`, `office_release_credit_hold`, `recheck_order`, `order_remaining`, `office_pending_deliveries`)
- `apps/web/app/office/(shell)/salons/[id]/page.tsx` (credit panel)
- `apps/web/app/office/(shell)/approvals/page.tsx` (`office_pending_approvals`, `decide_approval`)
- `apps/web/app/office/(shell)/products/page.tsx`, `.../products/upload/page.tsx` (a priced catalogue to order from)

**Functions and tables exercised:** `app.office_create_order`, `app.build_order`, `app.request_approval`, `app.decide_approval`, `app.recheck_order`, `app.salon_exposure`, `app.order_remaining`, `app.office_deliver`, `app.finalise_delivery`, `app.next_doc_number`, `app.invoice_document`; tables `sales_order`, `sales_order_line`, `control.approval_request`, `invoice`, `invoice_line`, `stock_movement`, `receivable`.

**Tests:** a new real-stack journey in `apps/web/e2e-stack/roles-coverage.spec.ts` or a new `apps/web/e2e-stack/v1-ordering.spec.ts` that asserts: an order above the credit limit is refused with the database's words and nothing is written; a discount past the threshold opens an approval and the order stays held until a **different** office user decides it (H-12); the delivery writes one invoice with the next number in the FY sequence and survives a reload; a replay of the delivery (same `client_id`) writes nothing twice. Database side: extend `supabase/tests/office-approvals.test.ts` (maker cannot decide, replay) and `supabase/tests/invoice-document.test.ts` (snapshot immutability, gapless number) if a gap is found. Every defect the journey finds gets its own commit in this slice only if it is in these files; anything wider becomes its own logged slice.

**Commands:** CANON, plus
```bash
pnpm -C apps/web exec playwright test -c playwright.stack.config.ts -g "v1 ordering"
pnpm exec vitest run --config supabase/tests/vitest.config.ts office-approvals.test.ts invoice-document.test.ts
```
and the CI `e2e-stack` job on the pushed head as the real proof.

**Done when:** the journey is in the suite, green in CI on the head commit, and the entry names what was refused, by which function, with which SQLSTATE. **Do not** touch the delivery-approval submission path here (S7 retires it).

---

### S5 — `orders-intake-convert` — a salon request and a rep's Order Note both land in one queue and become one official order

**Scope item:** 1.2 + 1.3 (merged: both paths convert through `office_open_cards` → `office_create_order`, so splitting them would prove the same function twice).

**Screens and files:**
- `apps/web/app/salon/page.tsx` (`salon_submit_request` line 438, `salon_edit_request` 597, `salon_cancel_request` 539)
- `apps/web/app/app/order-notes/page.tsx` (`rep_create_card` line 172) and `apps/web/app/app/salons/[id]/page.tsx` `CardForm` (`rep_create_card`)
- `apps/web/app/office/(shell)/orders/page.tsx` (`office_open_cards` line 106, `office_create_order(..., p_intake_card_id)` line 161, `office_dismiss_card` line 294)
- `apps/web/app/office/(shell)/salons/approvals/page.tsx` (approving a pending prospect)

**Functions and tables:** `app.salon_submit_request`, `app.salon_edit_request`, `app.salon_cancel_request`, `app.rep_create_card`, `app.my_cards`, `app.office_open_cards`, `app.office_create_order`, `app.office_dismiss_card`, `app.rep_cancel_card`, `app.office_approve_salon`; tables `order_intake_card`, `order_intake_card_close`, `salon_proposal`.

**Tests:** prove an Order Note recorded at a **pending (prospect)** salon survives the salon's approval and converts, and that a card is consumed exactly once (a second conversion of the same card is refused, not duplicated). Real-stack: extend `roles-coverage.spec.ts` (salon request → convert, already partly there) and add the prospect-card path. Database: `supabase/tests/order-cards.test.ts` (append-only, one consumption per card), `supabase/tests/requests-portal.test.ts` (salon edit/cancel only before approval).

**Commands:** CANON, plus
```bash
pnpm exec vitest run --config supabase/tests/vitest.config.ts order-cards.test.ts requests-portal.test.ts
pnpm -C apps/web exec playwright test -c playwright.stack.config.ts -g "intake"
```

**Done when:** both intake paths are proven on the real stack, the card-consume-once rule has a database test, and the entry states which role was refused which action.

---

### S6 — `order-end-states` — a part-delivered order can be closed with a reason, a delivered order closes only when settled, and `delivery_mode` is documented as dead

**Scope item:** 1.4. **Waits on MJ:** no. The remainder close is **decided** (`docs/decisions/2026-11-19-mj-answers.md`, B-45: owner or manager, mandatory reason). The two open halves — when a fully delivered order becomes `closed`, and what `delivery_mode` should change — keep today's behaviour and are recorded as `DEVIATION`/blocker text, not invented.

**Why it is a correctness fix, not a nicety:** a part-delivered order with no end keeps its undelivered value in the salon's credit exposure, because `app.salon_exposure` counts the undelivered value of orders in `('confirmed','partially_delivered')` (`supabase/migrations/20261105230000_audit_fixes.sql:1064-1073`). Closing the remainder removes that value from exposure — the effect MJ's B-45 answer intends.

**Migration** (next unused timestamp, e.g. `20261126090000_order_remainder_close.sql`):
- `create or replace function control.sales_order_guard()` — allow `('partially_delivered','closed')` in the transition table that today reads `('delivered','closed')` only (`supabase/migrations/20261028090000_orders.sql:142`, transitions at `:165-168`). Forward-only replace of the trigger function; the trigger stays.
- `create or replace function app.office_close_order(...)` — accept `partially_delivered` as well as `delivered`, keep the zero-outstanding-on-invoices rule, keep the advisory lock and the `client_id` replay (`supabase/migrations/20261122020000_operational_completion.sql:390`), and write the reason into `public.order_closure` (already append-only, already audited).

**Screens:** `apps/web/app/office/(shell)/orders/[id]/page.tsx:45` — `CLOSEABLE` becomes `["delivered","partially_delivered"]`, with the consequence words ("the undelivered rest will not be delivered; exposure drops by Rs X") sourced from the database, not hardcoded.

**Tests:** `supabase/tests/operational-completion.test.ts` (extend: remainder close succeeds, replay is idempotent, a rep is refused, a reason under 3 characters is refused, an order still `confirmed` is refused); new assertion that `app.salon_exposure` drops by the undelivered value after the close. Real-stack: extend the office order journey to close a part-delivered order and see the Closed filter move.

**Docs in the same PR (H-25):** `docs/04-domain-model.md` order states, `docs/09-*.md` if it lists the close action; a `DEVIATION` in the log for `delivery_mode` (stored, ignored; retirement of rep delivery in S7 makes it moot — MJ to close B-31(e)).

**Commands:** CANON, plus
```bash
pnpm exec vitest run --config supabase/tests/vitest.config.ts operational-completion.test.ts
pnpm -C apps/web exec playwright test -c playwright.stack.config.ts -g "close"
```

**Done when:** a part-delivered order closes with a reason, exposure drops, the transitions trigger refuses every other new edge, and the entry names the two open halves with their default.

---

### S7 — `retire-rep-delivery` — no rep can submit a delivery; the office dispatch path is untouched; every historical submission stays readable

**Scope item:** 1.5. **Waits on MJ:** **yes** — Q1 in §7 (the database half of the 2026-11-20 ruling and the doc 06 §2 / doc 13 §9 matrix rows).

**The rule this slice obeys** (`docs/log/2026-11-20-mj-rep-scope-stock-investors.md`, ruling 1): "No reps do not deliver the order the order delivery will be done by other employees but we do not need anything for that." The UI half is already done and verified (`docs/log/2026-11-22-rep-area-cleanup-verified.md`); this is the same ruling at the security boundary. The precedent to copy is `app.rep_deliver`: the signature, language, `SECURITY DEFINER` and `search_path` stay, the body's first statement raises `42501`, and every grant is revoked, so Postgres refuses before the body for every API role and invoices it issued before stay as they are (`supabase/migrations/20261105130100_delivery_approval.sql:1058-1075`).

**Migration:** replace the bodies of `app.rep_submit_delivery`, `app.my_submissions`, `app.rep_attach_signature`, `app.my_signature_status` with a refusal (`42501`, message naming MJ's 2026-11-20 ruling and the office path), and `revoke execute … from public, anon, authenticated, service_role`. **Keep**: `app.office_approve_delivery`, `app.office_reject_delivery`, `app.office_resolve_pending`, `app.office_pending_deliveries`, `app.office_deliver`, `app.finalise_delivery`, `app.office_attach_signature` — a pending or rejected submission that exists at deploy time must still be resolvable by the office. **Never** drop `delivery_submission`, `delivery_submission_decision`, `delivery_signature`, `delivery`, `delivery_line`, `pending_stock_resolution`.

**Files:** the migration; `packages/shared/src/rpc-contract.ts` (the four specs, marked refused); `apps/web/lib/outbox/types.ts:10-21` (`"rep_submit_delivery"` and `"rep_attach_signature"` leave `OutboxFn` — otherwise a queued item can be sent to a function that now refuses, and the rep gets a permanent "Needs attention" they cannot act on).

**Tests to rewrite, never delete:**
- `supabase/tests/delivery-approval.test.ts` — the rep-submission tests become refusal tests (`42501` for a rep on an approved phone), and the office approval/rejection/resolution tests stay as they are, including their replay and maker≠checker coverage.
- `supabase/tests/invoice-composer-signature.test.ts` — the rep signature tests become refusals; the office acknowledgement tests stay.
- `supabase/tests/function-gates.test.ts`, `supabase/tests/verifier-attacks.test.ts` — the grant lists that enumerate exposed `app.*` functions must lose the four names; these are the tests that would otherwise prove a revoked function is still callable.

**Docs in the same PR (H-25/H-26):** `docs/06-security-plan.md` §2 rows ("Log visits, deliveries, payments", "Approve a delivery — submits") and `docs/13-*.md` §9 where the rep submission is described; the amendment quotes MJ's 2026-11-20 words. `docs/ACTIVITY.md` §12 row P1-47 notes the database half.

**Commands:** CANON, plus
```bash
pnpm exec vitest run --config supabase/tests/vitest.config.ts delivery-approval.test.ts invoice-composer-signature.test.ts function-gates.test.ts
pnpm db:test
```

**Done when:** all four functions refuse every API role with `42501`, the office can still resolve a submission created before the migration (a test proves it with a fixture row), the outbox no longer accepts the two names, the doc rows are amended with the quote, and the entry lists exactly which powers were removed and which were kept.

---

### S8 — `retire-rep-bag` — no stock moves into or out of a rep's bag; stock take, cycle count and the warehouse are untouched

**Scope item:** 2.3. **Waits on MJ:** **yes** — Q1.

**Ruling:** "there is no need foe this bag functionality" (`docs/log/2026-11-20-mj-rep-scope-stock-investors.md`, ruling 1). The bag's remaining live surface is the issue/confirm/count family: `app.office_propose_stock_issue`, `app.office_cancel_stock_issue`, `app.rep_confirm_stock_issue`, `app.my_pending_issues`, `app.my_issue_skus`, `app.my_bag`, and the rep branch of `app.record_count` (`supabase/migrations/20261028050000_inventory.sql:622` onward: a rep may record only `daily_close` on its own bag).

**Migration:** refuse and revoke the rep-facing bag writes and reads listed above; in `app.record_count` replace only the rep branch (a rep is refused: there is no rep bag), and **keep** the office branches (`spot_check`, `cycle_count`, `stock_take`) — S9 proves them. Keep `app.office_stock`, `app.stock_on_hand`, `app.on_hand`, `app.warehouse_availability`, `app.office_pending_stock`. **Never** drop `stock_location`, `stock_movement`, `stock_count`, `rep_stock_issue` or the seeded bag locations: they are history and the stock ledger.

**Files:** the migration; `packages/shared/src/rpc-contract.ts`; `apps/web/lib/outbox/types.ts` (`"record_count"` leaves `OutboxFn`).

**Tests to rewrite:** `supabase/tests/rep-blind-stock-issues.test.ts` (its whole subject is the rep's blind count — becomes refusal tests plus the office proposal/cancellation that still exists), `supabase/tests/inventory.test.ts` (the bag movement cases stay as office-side movements), `supabase/tests/visits.test.ts` (`bagAsCounted` must go; `rep_check_in` is called with `'[]'`), `supabase/tests/verify-slices-1-3.test.ts` where it builds a bag. Real-stack: `apps/web/e2e-stack/office.spec.ts` already re-pointed the bag journeys to "proposed and cancelled" by the office (`docs/log/2026-11-22-fe-rep-area-cleanup.md`, fix pass); re-point the remaining propose-and-cancel steps so they assert the refusal, and say what coverage moved.

**Commands:** CANON, plus
```bash
pnpm exec vitest run --config supabase/tests/vitest.config.ts inventory.test.ts rep-blind-stock-issues.test.ts visits.test.ts
pnpm db:test
```

**Done when:** no function writes to or reads from a rep bag on a rep's behalf, the office's stock take and cycle count still pass their tests, and the entry names every dropped test assertion with its replacement.

---

### S9 — `inventory-prove` — goods in, stock take and the restock estimate work on a real stack, including replays

**Scope item:** 2.1. **Waits on MJ:** no.

**Screens:** `apps/web/app/office/(shell)/stock/page.tsx` (goods-in panel, issue proposals, low stock), `.../stock/levels/page.tsx` (counts).

**Functions:** `app.office_receive_stock` (`supabase/migrations/20261121010000_stock_receipt_restock_suggestions.sql`, fixed by `20261122120000_stock_receipt_multiline_batch.sql`), `app.office_restock_suggestions`, `app.record_count`, `app.office_post_adjustment`, `app.office_pending_stock`.

**Tests:** the goods-in behaviour already has database proof (`stock-receipt-multiline.test.ts`, `stock-receipt-restock.test.ts`) and CI proof (`docs/log/2026-11-22-p1-45-goods-in-restock-reverified.md`); what is missing is a real-stack journey that receives a two-SKU batch through the **page** and reads the on-hand arithmetic back, plus a stock take whose variance lands through an approval. Extend `apps/web/e2e-stack/office.spec.ts` (its sheet journey already asserts "12 units received into [Test] Warehouse"). Database gaps to close if found: a replay of the same receipt batch writes nothing twice; a rep is refused `42501` on every one of these (the existing tests cover the refusal — check, do not duplicate).

**Commands:** CANON, plus
```bash
pnpm exec vitest run --config supabase/tests/vitest.config.ts stock-receipt-restock.test.ts stock-receipt-multiline.test.ts
pnpm -C apps/web exec playwright test -c playwright.stack.config.ts -g "stock"
```

**Done when:** the page-level goods-in, the count and the restock estimate are proven on the real stack, and the entry records the on-hand arithmetic it observed.

---

### S10 — `inventory-xlsx` — the office uploads an `.xlsx` sheet, sees a dry-run preview with row numbers, and nothing is written until they apply

**Scope item:** 2.2. **Waits on MJ:** no.

**Current state, verified:** the sheet upload page parses and validates CSV in the browser (`apps/web/lib/sheet-import.ts`, `parseSheet` at line 151, `resolveSheet` at 336) and writes through per-row functions (`office_upsert_product`, `office_upsert_sku`, `office_set_sku_price`, `office_receive_stock`); its header comment says "Excel .xlsx is deferred and logged as a deviation" (`apps/web/app/office/(shell)/products/upload/page.tsx:23-24`). `exceljs` is already a dependency of `apps/web` (`apps/web/package.json`) and is used by a *second* path, `/api/import/parse` (`apps/web/app/api/import/parse/route.ts:1`), which has no product caller (only `apps/web/e2e/completion.spec.ts:37`).

**Change (one path, and this slice picks it):**
- `apps/web/lib/sheet-import.ts` — add `parseWorkbookGrid(rows: string[][])` and a `readXlsx(file: File)` that uses `exceljs` **inside the office page only** (dynamic `import("exceljs")` in the upload page, not in the rep bundle), returning the same grid that `parseSheet` consumes. Validation stays in one place: `parseSheet` + `resolveSheet`.
- `apps/web/app/office/(shell)/products/upload/page.tsx` — accept `.xlsx` alongside `.csv` in the file input, keep the 2 MB limit and `MAX_ROWS` 500 (`sheet-import.ts:51-53`), keep the batch id as sha-256 of the file bytes so a re-selected file replays (`batchIdOf`), and show the preview before any write (the page already does).
- `apps/web/lib/sheet-import.test.ts` — new cases: a two-sheet workbook uses the first sheet; a header-only file is refused with the page's words; a duplicate SKU is refused by `resolveSheet`; a formula cell (cached value) reads its value; a `.xlsx` whose grid matches the CSV template resolves to the same `ResolvedRow[]`.
- `apps/web/e2e-stack/sheet-upload.spec.ts` — a second journey that uploads a real `.xlsx` fixture (built in the test with `exceljs`, synthetic `[Dummy]` products only, H-04) and asserts products, prices and a two-line stock receipt land.

**Commands:** CANON, plus
```bash
pnpm -C apps/web test          # includes lib/sheet-import.test.ts
pnpm -C apps/web exec playwright test -c playwright.stack.config.ts -g "sheet"
```

**Done when:** `.xlsx` and `.csv` produce the same preview from the same grid, the preview precedes any write, a re-selected identical file writes nothing twice, and the entry names the deviation this closes.

---

### S11 — `inventory-single-sheet-path` — there is exactly one bulk sheet path, and the orphan is retired, not left as a second implementation

**Scope item:** 2.4. **Waits on MJ:** no (both paths are office-only at AAL2; no matrix change).

**Why:** the scope names `app.office_bulk_import_catalogue` as an orphan (declared in `supabase/migrations/20261122020000_operational_completion.sql:793`, tested in `supabase/tests/operational-completion.test.ts:88-105`, no caller under `apps/web`), and a second, *different* validated-rows path exists at `apps/web/app/api/import/parse/route.ts` whose only caller is a test. Two paths with different behaviour is the defect; the rule from `docs/16-project-completion-goal.md` ("no duplicate tables, RPCs, dashboards, order engines … or CRM systems") and the 2026-11-25 log ("the bulk function does not record opening stock and the upload page does") decide which one survives: **the page path**, because it records opening stock and is the one the office uses.

**Change:**
- Migration: `create or replace function app.office_bulk_import_catalogue(...)` with a body that raises `55000` naming the sheet upload page as the single path, and `revoke execute` from every API role. Do **not** drop it: a revoked signature keeps `packages/shared/src/rpc-contract.ts:82` and the historical tests honest, and dropping a function in a live database is a change nobody asked for.
- `apps/web/app/api/import/parse/route.ts` — delete the route (it has no product caller). `apps/web/e2e/completion.spec.ts:37` asserts it; rewrite that assertion to the single path (or drop the spec block with its removed subject named in the entry — never silently).
- `packages/shared/src/schemas.ts` — keep or retire `BulkCatalogueRowSchema`/`BulkStockReceiptRowSchema` consistently with the route decision, and say so in the entry.
- `docs/coverage/matrix.yaml` — the row citing the bulk RPC or the route, if any.

**Commands:** CANON, plus
```bash
pnpm exec vitest run --config supabase/tests/vitest.config.ts operational-completion.test.ts verifier-attacks.test.ts
pnpm -C apps/web test
```

**Done when:** one path exists, the retired function refuses with a message that sends the caller to the page, and the entry names the tests whose subject was removed.

---

### S12 — `retire-rep-cash` — no rep records a payment, counts a handover or holds a cash cap; the office records cash and bank transfers directly, and history stays readable

**Scope item:** 3.4. **Waits on MJ:** **yes** — Q1.

**Ruling:** "no rep money handling" (`docs/log/2026-11-20-mj-rep-scope-stock-investors.md`, ruling 1).

**Functions to refuse and revoke:** `app.rep_record_payment`, `app.my_cash_position`, `app.my_handovers`, `app.rep_respond_handover`, `app.rep_cash_balance`, `app.rep_cash_balance`-family reads, `app.office_count_handover`, `app.office_withdraw_handover`, `app.office_cash_cap_reps`, `app.office_inactive_rep_cash`.
**Functions that stay:** `app.office_record_cash` (cash the office collects), `app.office_record_payment` (on-behalf bank transfer), `app.office_reverse_payment`, `app.office_handovers` and `app.office_rep_cash_position` as **read-only history**, `app.office_bank_deposits`.
**Never drop:** `payment`, `payment_allocation`, `payment_reversal`, `receipt`, `cash_ledger_entry`, `handover`, `handover_line`.

**Files:** the migration; `packages/shared/src/rpc-contract.ts`; `apps/web/lib/outbox/types.ts` (`"rep_record_payment"` leaves `OutboxFn`); `apps/web/app/office/(shell)/handovers/page.tsx` (loses the count and withdraw actions, keeps the read, says plainly that handovers are history after 2026-11-20); `apps/web/app/office/(shell)/receipts/[id]/page.tsx` (unchanged, still the office's receipt); `apps/web/app/app/commission/page.tsx` stays untouched.

**Tests to rewrite:** `supabase/tests/handovers.test.ts` (subject retired: refusals + the read), `supabase/tests/office-cash.test.ts` (office paths stay, the cap tests become refusals), `supabase/tests/payments.test.ts` (rep recording becomes a refusal; office cash, on-behalf transfer, reversal stay), `supabase/tests/audit-fixes.test.ts` where it exercises the cap, `supabase/tests/rep-detail-documents.test.ts` (the rep's money read). Real-stack: `apps/web/e2e-stack/office.spec.ts` journeys "a manager opens Cash handover; counting a rep who holds nothing…", "cash handovers: the owner settles disputes…", "a rep at the cash limit is refused more cash", "cash held by a suspended rep…" — rewrite each against the office-only reality and name the removed coverage; `p130-screens.spec.ts` holds the last three.

**Docs in the same PR:** `docs/06-security-plan.md` §2 rows ("Handover count", "Log visits, deliveries, payments", and the payments paragraph at §2 line 80), `docs/13-*.md` §9 (PAY, CTL-17 threshold for the cap), `docs/ACTIVITY.md` B-48(b), B-49, B-51 — the first loses its subject, the other two become moot; mark them so MJ can close them rather than leaving three open blockers describing a retired flow.

**Business consequence to state in the entry, not hide:** a salon that pays cash at delivery is recorded by the office (`office_record_cash` → office cash pool). There is no rep collection and no feature for "other employees"; MJ ruled none is needed ("we do not need anything for that"). The pilot's money path is therefore office-recorded.

**Commands:** CANON, plus
```bash
pnpm exec vitest run --config supabase/tests/vitest.config.ts payments.test.ts handovers.test.ts office-cash.test.ts
pnpm db:test
```

**Done when:** no rep can record money or a handover, the office can still record cash, a transfer and a reversal, historical handovers and rep cash positions still read, and the entry names what became moot.

---

### S13 — `billing-invoice-prove` — an invoice issues with a gapless number, an immutable snapshot and a server-rendered PDF

**Scope item:** 3.1. **Waits on MJ:** no.

**Screens and files:** `apps/web/app/office/(shell)/invoices/page.tsx`, `.../invoices/[id]/page.tsx`, `.../orders/[id]/invoice/page.tsx`, `apps/web/app/salon/invoices/[id]/page.tsx`, `apps/web/app/api/invoices/[id]/pdf/route.ts`, `apps/web/lib/invoice-pdf.ts` (+ `invoice-pdf.test.ts`).

**Functions:** `app.finalise_delivery`, `app.next_doc_number` (gapless per FY, H-11), `app.invoice_document`, `app.invoice_document_live`, `app.salon_invoice_document`, `app.salon_my_invoices`, `app.office_save_invoice_draft`.

**Tests:** `supabase/tests/invoice-document.test.ts` (snapshot immutability: a later price change does not move an issued invoice; a reversed payment does not lower the balance — the B-52 concern), `apps/web/lib/invoice-pdf.test.ts` (the renderer's arithmetic and the absence of cost/margin fields, H-05). New: a real-stack journey that issues an invoice, opens the PDF route, asserts the document number is the next in sequence and that the page survives a reload; and a database test that two issues in one transaction cannot take the same number.

**Commands:** CANON, plus
```bash
pnpm -C apps/web test
pnpm exec vitest run --config supabase/tests/vitest.config.ts invoice-document.test.ts invoice-composer-signature.test.ts
```

**Done when:** the number sequence, the snapshot and the PDF are proven, no cost or margin field appears in the document, and the entry records the numbers it observed.

---

### S14 — `billing-money-prove` — cash and bank payments, a reversal, a receipt, the ageing and a bank deposit all work on a real stack

**Scope item:** 3.2. **Waits on MJ:** no. (Two thresholds stay open — B-48(a) manager reversal above Rs 10,000, B-51 what the manager sees about refused collections — and their default is "as built"; S12 removes B-51's subject.)

**Screens:** `apps/web/app/office/(shell)/salons/[id]/page.tsx` (MoneySection, office mode), `.../receipts/[id]/page.tsx`, `.../receivables/page.tsx`, `.../deposits/page.tsx`.

**Functions:** `app.office_record_cash`, `app.office_record_payment`, `app.office_reverse_payment`, `app.receipt_document`, `app.office_receivables_ageing`, `app.salon_balance`, `app.office_record_bank_deposit`, `app.office_bank_deposits`, `app.installment_state`.

**Tests:** `supabase/tests/payments.test.ts` (replay, server time, maker≠checker on reversal), `supabase/tests/receivables-ageing.test.ts`, `supabase/tests/office-cash.test.ts`. New real-stack journey: record a cash payment, see the balance fall and survive a reload, reverse it as the owner and see the receipt carry the reversal, then record a deposit and see office cash fall; a deposit larger than office cash is refused **or** allowed exactly as the database decides — assert what happens, do not assert a wish.

**Commands:** CANON, plus
```bash
pnpm exec vitest run --config supabase/tests/vitest.config.ts payments.test.ts receivables-ageing.test.ts office-cash.test.ts
pnpm -C apps/web exec playwright test -c playwright.stack.config.ts -g "payment"
```

**Done when:** every money write has a real-stack proof and a replay test, and the entry states which amounts and balances the database reported.

---

### S15 — `billing-writeoff-approval` — a receivable write-off is requested by one office user and decided by another, at AAL2, owner or manager

**Scope item:** 3.3. **Waits on MJ:** no. MJ decided this on 2026-11-20 ("1 Owner and Manager both") and the decision file states the permission-matrix change is approved by that instruction (`docs/decisions/2026-11-20-mj-writeoff-and-cleanup.md`).

**The defect, verified:** `app.owner_writeoff_receivable` (`supabase/migrations/20261122020000_operational_completion.sql:255`) calls `app.assert_owner()` and writes the write-off in one step with `approved_by = auth.uid()` — a manager is refused, and the maker *is* the checker. That contradicts the decision on both counts. `app.request_approval` already forces `checker_role_required = 'manager'` for kind `write_off` with the maker≠checker constraint (`20261120020000_writeoff_checker_role.sql:29`), so the approval machinery exists; the receivable path simply bypasses it.

**Migration:** a new `app.office_writeoff_receivable(p_client_id, p_installment_id, p_amount_paisa, p_reason)` that opens a `control.approval_request` of kind `write_off` (AAL2, `app.assert_office()`, checker ≠ maker), and a decision path that inserts `public.receivable_writeoff` only when `app.decide_approval` approves it — with the number from `app.next_doc_number('WO')` allocated inside the approving transaction, the same remaining-balance checks, and the same `client_id` replay. `app.owner_writeoff_receivable` keeps its signature and refuses with a message naming the replacement (the S7 precedent); its `EXECUTE` is revoked. **Never** drop `receivable_writeoff`: historical rows stay.

**Screens:** `apps/web/app/office/(shell)/writeoffs/page.tsx` (request form + the pending list), `apps/web/app/office/(shell)/approvals/page.tsx` (the decision, filtered to `write_off`).

**Tests:** `supabase/tests/operational-completion.test.ts:88-105` region and the write-off tests become: a manager may request; a manager cannot decide their own request (`42501`/`55000` from the maker≠checker constraint); the owner decides a manager's request; the old function refuses; replay writes one row; the write-off appears in `app.office_writeoffs()`. Add a real-stack journey only if time allows; the database proof is the acceptance here, because the maker≠checker rule lives in the constraint (H-12).

**Docs in the same PR:** `docs/06-security-plan.md` §2 and `docs/13-*.md` §5 M4 / §9 — replace "owner only" with the 2026-11-20 wording, quoting the decision. `docs/coverage/matrix.yaml` PAY row.

**Commands:** CANON, plus
```bash
pnpm exec vitest run --config supabase/tests/vitest.config.ts operational-completion.test.ts office-approvals.test.ts
```

**Done when:** owner and manager can each decide a write-off the other requested, nobody can decide their own, a rep is refused, and the doc rows quote the decision.

---

### S16 — `rep-prove-j3` — a rep signs in on an approved phone, checks in, opens the route, visits, notes, writes an Order Note and reads the order status, all on a real stack

**Scope item:** 4.1. **Waits on MJ:** no.

**Screens:** `apps/web/app/app/page.tsx` (Today), `app/day/page.tsx` + `app/rep-day.tsx` (`rep_check_in` line 170, `rep_check_out` 330, `rep_reorder_route` 233/246, `rep_add_stop` 279), `app/route/page.tsx` (`my_route`, `rep_add_stop` 185, `rep_reorder_route` 182), `app/salons/[id]/page.tsx` (`log_visit` 258, `add_salon_note` 314, `CardForm`), `app/order-notes/page.tsx` (`rep_create_card` 172, `my_cards`), `app/orders/page.tsx` (`my_territory_orders`, read-only), `app/cards/page.tsx`, `app/commission/page.tsx`.

**Functions:** `app.rep_check_in`, `app.rep_check_out`, `app.log_visit`, `app.add_salon_note`, `app.rep_create_card`, `app.my_cards`, `app.my_route`, `app.rep_add_stop`, `app.rep_reorder_route`, `app.my_territory_orders`, `app.reveal_phone`, `app.due_list`, `app.office_force_close_rep_day`; tables `rep_day`, `visit`, `salon_note`, `route`, `route_stop`, `order_intake_card`, `phone_reveal_log` (control).

**Tests:** `apps/web/e2e-stack/office.spec.ts` journeys "a rep signs in with an email code, waits for approval, then checks in and out", "the rep checks out", "a manager builds a rep's route…" already cover part of this; the slice closes the gaps: a visit without GPS is refused with the database's words; a note is append-only (no edit control exists); an Order Note at a **prospect** is created and the rep reads its outcome; the rep's order list is read-only (no create/approve control anywhere). Database: `supabase/tests/visits.test.ts`, `routes.test.ts`, `order-cards.test.ts`, `device-guard.test.ts` (an unapproved phone is refused on every one of these paths — check, do not duplicate).

**Commands:** CANON, plus
```bash
pnpm exec vitest run --config supabase/tests/vitest.config.ts visits.test.ts routes.test.ts device-guard.test.ts
pnpm -C apps/web exec playwright test -c playwright.stack.config.ts -g "rep"
```

**Done when:** J3's online path is proven end to end and the entry lists the refusals it observed with their SQLSTATE.

---

### S17 — `rep-offline-window` — a check-in captured on the phone counts for one hour; older or future-captured calls are refused or treated as now

**Scope item:** 4.2. **Waits on MJ:** no (B-31(c) is decided: "a check will stay valid for an hour").

**The gap, verified:** `app.rep_check_in` stores `p_at_client` as evidence and takes the day from `app.karachi_today()` regardless of it (`supabase/migrations/20261118120000_rep_day_no_bag_count.sql:6-50`); nothing bounds how old a captured time may be. `supabase/tests/verify-slices-1-3.test.ts:378-388` asserts a 2020 timestamp is accepted and stored verbatim — that assertion is the behaviour MJ's answer changes.

**Migration** (`offline_capture_day`, the file the P1-09 plan names at `docs/plans/in-progress/2026-11-08-p1-09-offline-rep-app.md`, Task 1, with a current timestamp):
- `app.rep_check_in`: the day becomes the Karachi date of `coalesce(p_at_client, now())` when the captured time is at most **1 hour** before `now()`; a capture older than 1 hour is refused (`22023`, message: the phone's time is more than an hour old, use the current time); a future capture is treated as `now()` and never moves a record later (H-09). `check_in_at` stays server `now()`; `check_in_at_client` stays the phone's evidence.
- `app.rep_check_out` and `app.log_visit`: same one-hour bound for their captured times, for consistency, or left as evidence only — **decide once and write the reason in the entry**; MJ's words were about a check-in, so the narrow reading (check-in only) is the default and the wider one needs a sentence saying why.
- The DEVIATION: H-09 is bent only inside this window, recorded in the log and in `docs/ACTIVITY.md` §15 as an assumption if it survives.

**Tests:** new `supabase/tests/offline-capture.test.ts`: a capture 30 minutes old lands on its captured day; a capture at 23:50 synced at 00:10 lands on yesterday and opens that day; a capture 61 minutes old is refused and leaves no row; a future capture is accepted and its `day` is today; a replay of the same `client_id` returns the same day. Update `verify-slices-1-3.test.ts:378-388` to the new rule and say in the entry that the assertion changed because MJ decided it.

**Commands:** CANON, plus
```bash
pnpm exec vitest run --config supabase/tests/vitest.config.ts offline-capture.test.ts
```

**Done when:** the window is enforced server-side, the midnight case is proven, and the entry quotes MJ's answer.

---

### S18 — `rep-offline-wire` — check-in, visit, note and Order Note are captured on the phone, sent when the signal returns, and a refusal is shown to the rep

**Scope item:** 4.3. **Waits on MJ:** no. **No hard blocker found** — see §8 for the four risks and why none of them stops the slice.

**What exists, verified:** the outbox core is complete — `submit()` (queue then send), `startSync()`, `drain()`, `classifyFailure`, the encrypted IndexedDB store and the sync history (`apps/web/lib/outbox/*`). `startSync` is exported but called nowhere (`apps/web/lib/outbox/index.ts:255`; grep over `apps/web` finds no caller), and `submitWithOutbox` (`apps/web/lib/outbox/submit-feedback.ts`) has no caller either. The four writes still call `rpc(...)` directly, online only.

**Change:**
- `apps/web/app/app/layout.tsx` — mount `startSync()` in an effect for the gated rep shell (and unmount it on sign-out), so the queue drains on reconnect, on visibility and every 30 s.
- `apps/web/app/app/rep-day.tsx` — check-in and check-out go through `submitWithOutbox` with `fn: "rep_check_in"` / `"rep_check_out"`, `capturedAt` at the tap, the `client_id` that already exists as component state, and the queued message shown in the page's existing `Notice`. Check-out must depend on the check-in item (`dependsOn`) so a queue never closes a day it has not opened.
- `apps/web/app/app/salons/[id]/page.tsx` — `VisitForm` (`log_visit` line 258) and `NoteForm` (`add_salon_note` line 314) through `submitWithOutbox`; the visit keeps its GPS requirement (a device fix needs no network), and the queue item carries the coordinates taken at capture.
- `apps/web/app/app/order-notes/page.tsx` — `rep_create_card` (line 172) through `submitWithOutbox`, with `dependsOn` the visit item when the card is written from a visit.
- `apps/web/lib/outbox/types.ts` — remove `"rep_record_payment"`, `"rep_submit_delivery"`, `"rep_attach_signature"`, `"record_count"` from `OutboxFn` if S7/S8/S12 landed first (they retire the functions); keep `create_salon`, `record_demand`, `log_visit`, `add_salon_note`, `rep_create_card`, `rep_check_in`, `rep_check_out`.
- `apps/web/components/OfflineIndicator.tsx` — unchanged, but the entry confirms it shows the waiting and refused counts for the four writes.

**Tests:**
- `apps/web/e2e/outbox-*.spec.ts` (Node, pure logic) — unchanged unless a type changes; they already prove queue order, dependency, replay and rejection.
- New real-stack browser journey in `apps/web/e2e-stack/`: a rep context with `setOffline(true)` captures a check-in, a visit, a note and an Order Note; the outbox page shows four waiting items; `setOffline(false)` plus the page's "Send now" drains them; the office sees the check-in, the visit, the note and the card; a fifth item captured with a bad payload is refused and shows the database's words under "Needs attention". If the desktop project cannot carry a phone context, add a `rep-phone` project to `apps/web/playwright.stack.config.ts` with `devices["Pixel 5"]`.

**Commands:** CANON, plus
```bash
pnpm -C apps/web test:e2e            # the Node outbox specs (needs browsers)
pnpm -C apps/web exec playwright test -c playwright.stack.config.ts -g "offline"
```

**Done when:** the four writes survive a reload with no signal, reach the database exactly once, a refusal is visible and retryable, and the entry states what a queued item costs the rep (no receipt, no server id until it sends).

---

### S19 — `rep-commission` — a rep reads a statement that matches the invoices it was stamped on, and the office records a commission payment

**Scope item:** 4.4. **Waits on MJ:** no. The *rates* are MJ's data (B-10, B-54); the slice proves the mechanism with `[Dummy]` rates and say so. No real rate goes into a seed, test or log (H-04).

**Screens:** `apps/web/app/office/(shell)/commission/page.tsx` (`office_set_commission_rate`, `office_commission`, `office_commission_reps`, `office_record_commission_payment`, `office_reverse_commission_payment`), `apps/web/app/app/commission/page.tsx` (`my_commission`, read-only).

**Tests:** `supabase/tests/commission.test.ts` (rate stamped at approval and never moved afterwards; a reversed invoice does not keep a commission; a rep reads only its own statement; a salon login reads nothing), plus the real-stack journey already present ("commission: the manager sets the rate, an office-delivered invoice earns at it…").

**Commands:** CANON, plus
```bash
pnpm exec vitest run --config supabase/tests/vitest.config.ts commission.test.ts
pnpm -C apps/web exec playwright test -c playwright.stack.config.ts -g "commission"
```

**Done when:** the statement's arithmetic is reproduced from invoices in a test, the rep's read is own-only, and the entry says plainly that the rates are dummy until MJ supplies them.

---

### S20 — `security-sweep` — the RLS matrix and the attack suites are green as real signed-in roles on the post-retirement tree

**Scope item:** 5.1. **Waits on MJ:** no. Runs after S7, S8 and S12 because those slices change grants: a matrix that was green before a revocation can be green for the wrong reason.

**Files:** `supabase/tests/rls-matrix.test.ts`, `function-gates.test.ts`, `append-only-sweep.test.ts`, `schema-hygiene.test.ts`, `verifier-attacks.test.ts`, `reverify*-attacks.test.ts`, `crm-attacks.test.ts`, `office-order-access.test.ts`.

**What the sweep must show (ACTIVITY §7's list, on this tree):** every table RLS-enabled and forced; `UPDATE`/`DELETE` refused on every append-only table for every application role; a rep cannot read another territory's salons or a salon list; a salon cannot read another salon's order, invoice or balance by changing an id; an office session at AAL1 reaches no `assert_office` function; the actor in audit rows comes from the session; a replayed `client_id` changes nothing twice. Where a test's subject was retired (S7/S8/S12), the matrix row is removed with its reason and the sweep still covers the surviving surface — removing a row is a matrix change and is stated as such.

**Commands:** CANON, with `pnpm db:test` as the centrepiece, plus
```bash
pnpm exec vitest run --config supabase/tests/vitest.config.ts rls-matrix.test.ts function-gates.test.ts append-only-sweep.test.ts verifier-attacks.test.ts
```

**Done when:** the full database suite is green and the entry names each attempt that was refused, by role and SQLSTATE, rather than summarising "tests pass".

---

### S21 — `journeys-in-ci` — three journeys (J1 office, J2 salon, J3 rep) run in CI against a real local stack and fail loudly if the stack does not start

**Scope item:** 5.2. **Waits on MJ:** no.

**Files:** `apps/web/e2e-stack/v1-journeys.spec.ts` (new, three tests), `scripts/e2e-stack-seed.mjs` (synthetic fixtures: one territory, one rep, one salon, one prospect, `[Dummy]` catalogue — no real data, H-02/H-03), `.github/workflows/ci.yml` `e2e-stack` job (already fails loudly: `supabase start` has no fallback and the seed needs the database, `.github/workflows/ci.yml:208-245`).

**The three journeys, each with its acceptance from the scope §2:** J1 — sheet upload → goods in → order → discount approval by a second user → delivery → invoice with the next number → cash payment → balance and ageing move. J2 — invitation → salon sign-in → own price and availability only (never unit counts) → request → office converts → invoice and balance visible. J3 — device approval → check-in → route → visit → note → Order Note → office converts → the rep reads the status read-only → commission accrues at delivery approval. Each asserts a reload, one negative refusal, and the absence of a control the role may not use.

**Commands:** CANON, plus
```bash
pnpm -C apps/web exec playwright test -c playwright.stack.config.ts -g "J1|J2|J3"
gh pr checks <n> --watch          # e2e-stack job is the CI proof
```

**Done when:** the three tests pass in CI on the head commit, and the entry pastes the job id. A frontend-only pass is not this slice.

---

### S22 — `independent-verification` — a different agent than the builder verifies each slice from a clean checkout and sets `VERIFIED` or reopens it

**Scope item:** 5.3, first half. **Waits on MJ:** no (the builder may also verify its own work under MJ L-0401, but then the entry says `**Self-verification:**` and never calls it independent; for the four domains here an independent agent is available and should be used).

**Files:** one `docs/log/YYYY-MM-DD-<slice>-verified.md` `VERIFIED` entry per slice, `docs/ACTIVITY.md` §12 rows, `docs/coverage/matrix.yaml` statuses and evidence lines. A defect found reopens the row with a `CORRECTION` and sets it back to `IN PROGRESS` (ACTIVITY §7).

**The seven attempts (ACTIVITY §7), per area:** run the full suite and the RLS matrix; try vault reads with a rep token and an un-granted manager token (no vault change expected here — confirm none was added); try `UPDATE`/`DELETE` on an append-only table as each application role; read another territory's salons as a rep and try a list dump; approve one's own request; replay an offline mutation and submit a backdated client timestamp; read the diff for secrets, real data and weakened controls.

**Commands:** CANON on the merge candidate, plus the per-slice commands of the slice being verified, plus
```bash
git checkout <head sha>   # clean checkout, not the builder's working tree
pnpm db:test
pnpm -C apps/web build
```

**Done when:** every v1 row in these four domains is `VERIFIED` with a citing stem or is `BLOCKED` with a B-number, and each entry records the attempt that failed to break the control.

---

### S23 — `final-report` — one report, one verdict, and nothing claimed that was not proven

**Scope item:** 5.3, second half. **Waits on MJ:** no to write it; the verdict's wording needs MJ's answer on the vault claim (Q2 in §7) because "PHASE 1 VERIFIED COMPLETE" would assert a phase that still contains P1-05.

**Change:** `docs/log/YYYY-MM-DD-v1-final-report.md` with the master prompt's structure — summary, baseline (the real numbers from S2), results per priority, CI, security, commits, remaining work, and exactly one of `PHASE 1 VERIFIED COMPLETE`, `PARTIALLY COMPLETE`, `BLOCKED`, `NOT COMPLETE`, with the reason. It also states plainly: which slices are `BLOCKED`/`DEFERRED — FUTURE PHASE`, what is offline and what is not, that prices and commission rates are dummy until MJ supplies them (B-10, B-54), and the hosted state as it actually is (S3).

**Commands:** CANON, plus `gh pr list --state merged --limit 50` for the commit list and `gh pr checks` for each merged head.

**Done when:** the report exists, every claim in it traces to a log entry or a command in it, and the verdict is honest about anything omitted.

---

## 6. The retirement rule (S7, S8, S12), stated once

Authorised by `docs/log/2026-11-20-mj-rep-scope-stock-investors.md` (DECISION, ranking above doc 16 and older fixed decisions under ACTIVITY §1): no rep bag, no rep delivery, no rep money handling; delivery is done by other employees with no dedicated feature; the office order and delivery-approval path stays. The UI half is done and verified (P1-47).

The mechanics, in every case:

1. **Refuse, do not drop.** `create or replace function` keeps the signature, the language, `SECURITY DEFINER` and the pinned `search_path`; the first statement raises `42501` naming the ruling and the surviving path. Precedent: `app.rep_deliver` (`supabase/migrations/20261105130100_delivery_approval.sql:1058-1075`).
2. **Revoke every grant** on the function: `revoke execute … from public, anon, authenticated, service_role`. Postgres then refuses before the body, so an old client cannot reach it either.
3. **Never drop a table, a column or a row.** `delivery_submission`, `delivery_signature`, `stock_location`, `stock_movement`, `stock_count`, `handover`, `cash_ledger_entry`, `payment`, `receipt` all stay; historical documents keep printing from them.
4. **Keep the office's history reads** (`office_pending_deliveries`, `office_handovers`, `office_rep_cash_position`, `office_stock`), so a pending item left over at deploy time can still be resolved.
5. **Amend the documents in the same PR** (`docs/06-security-plan.md` §2 rows, `docs/13-*.md` §9, the board row) quoting MJ's words (H-25, H-26).
6. **Rewrite the tests, never delete the coverage:** each removed assertion is named with its replacement in the log entry.
7. **If a revoke would also remove a power outside these paths** — an office power another screen needs, a salon read, a rep read required by J3 — **stop and escalate**: that is a permission-matrix change beyond the ruling, and H-26 makes it MJ's.

## 7. Decisions only MJ can make

| # | Question | Blocks | Default if MJ is silent |
|---|---|---|---|
| Q1 | The scope's decision 1: approve the **database** half of the 2026-11-20 ruling — revoking the rep delivery submission, the rep bag writes and the rep money/handover writes, and amending the doc 06 §2 / doc 13 §9 rows to match. Everything else in the ruling is already built (P1-47, verified). | S7, S8, S12 | Nothing is revoked; the three slices stay blocked and the pilot keeps three live paths that contradict the ruling |
| Q2 | Drop the vault (P1-05) from the Phase 1 claim for this cut line, so the final report can carry a phase verdict | S23's verdict wording | The report says `PARTIALLY COMPLETE` and names P1-05 as out of this scope |
| Q3 | May an agent run read-only checks (`pnpm staging:smoke`) against staging, and which project is staging — or will MJ run it and paste the output? Plus B-53(b) Site URL/redirects, (c) auth settings, (d) owner creation, B-47(a) confirm-email | S3 | No hosted proof; the runbook ships with MJ's steps unexecuted |
| Q4 | B-45, second half: when does a fully delivered order become `closed` — manually after the last installment is paid (today's behaviour), or automatically | Nothing (today's behaviour ships) | Manual close after settlement, documented in doc 04/09 |
| Q5 | B-31(e): what should `delivery_mode` change, now that no rep delivers | Nothing | Stored and ignored; retirement makes it dead, recorded as `DEVIATION`; MJ closes the blocker |
| Q6 | B-10 and B-54: the real catalogue, prices, cycle days and commission rates | Nothing in the build; every real invoice or commission | `[Dummy]` values; nothing real is invoiced |
| Q7 | Close B-49 and B-51 and B-48(b) once S12 lands: their subject (rep cash, the cap, short-handed reversals) is retired | Nothing | They stay open describing a flow that no longer exists; the report names them |

Q1 and Q3 are the two that stop work. Q1 stops three slices; Q3 stops one. Everything else has a stated default and does not stop a slice.

## 8. Offline sync: in scope, with the risks named

Verdict: **not blocked.** Four writes — check-in/out, visit, note, Order Note — are queued on the phone. The queue, the classifier, the encrypted store, the dependency chain and the sync-history page exist and are tested at the logic level; the binding (S18) is a wiring job, plus one browser journey.

Risks and how the slice handles them (none is a blocker):

1. **The visit needs coordinates, not signal.** `log_visit` refuses without lat/lng and checks distance from the salon pin. A device GPS fix needs no network; if the phone has no fix, the rep cannot capture the visit offline either — the page must say so, not silently queue a broken item.
2. **A queued check-in and an open day.** `log_visit` and `rep_create_card` need an open day server-side. The queue is FIFO by capture order and check-out depends on check-in; a note captured before the queued check-in sends will be refused by the database, and the rep sees the refusal and retries after the check-in lands. `dependsOn` is the mechanism; S18 uses it where the dependency is knowable (visit → note, visit → card).
3. **A token that expires with no signal.** `classifyFailure` holds the whole queue as `auth` and the page says "sign in again or the phone needs approval"; nothing is dropped. Already built and tested (`apps/web/e2e/outbox-gate.spec.ts`).
4. **The IndexedDB store's browser coverage is incomplete** (the P1-09 board row says so). The real-stack journey in S18 is the proof; if the store cannot be opened in the CI browser, that is a defect found in the slice, not a reason to cut the feature.

What the rep must be told, and the slice must show: a queued item is not yet a row in the database — no server id, no receipt, no confirmation from the office until it sends.

## 9. Out of scope, entirely

Not built, not touched, not planned here: supplier vault and purchase orders (P1-05, B-63); the public shop and Shopify (P1-32 to P1-37); independent agents (P1-15); the reminder scheduler and any e-mail or WhatsApp sending (P1-38's job, B-61); SMS receipts (B-08); batch and expiry (P3/P2-05, B-46); a second Supabase instance, map provider and geofencing (P1-03, MAP-*); investor recurring returns (already built, P1-20 area — untouched); refunds (v1.1, note N-1); the owner dashboard and in-app notifications (v1.1, P1-10); every Phase 2 and Phase 3 item. A slice that finds it needs one of these logs a BLOCKER and stops; it does not widen (H-22).

## 10. Traceability: scope item → slice

| Scope item | Slice |
|---|---|
| 0.1, 0.2, 0.3 | S1, S2, S3 |
| 1.1, 1.2, 1.3, 1.4, 1.5 | S4, S5, S6, S7 |
| 2.1, 2.2, 2.3, 2.4 | S9, S10, S8, S11 |
| 3.1, 3.2, 3.3, 3.4 | S13, S14, S15, S12 |
| 4.1, 4.2, 4.3, 4.4 | S16, S17, S18, S19 |
| 5.1, 5.2, 5.3 | S20, S21, S22 + S23 |

Every Must item on the v1 cut line has exactly one slice. Items 3.5 (refunds), 3.6 (SMS), 6.1 to 6.8 are v1.1/v2 and have none, on purpose.

## 11. What this plan verified by reading, and what it did not

Verified by reading the tree at `v1-completion` (`origin/main`, `8b85856`): the 60 migrations and their newest file names; 66 database test files; the 61 `page.tsx` routes; the `e2e-stack` specs and their test titles; `apps/web/lib/outbox/*` and the absence of any caller of `startSync` or `submitWithOutbox`; `app.rep_check_in`'s body (no captured-time bound); `control.sales_order_guard`'s transition list (no `partially_delivered → closed`); `app.office_close_order` (delivered only, zero outstanding); `app.salon_exposure` (undelivered value counts only for `confirmed`/`partially_delivered`); `app.owner_writeoff_receivable` (owner only, one step, `approved_by = auth.uid()`); `app.record_count`'s rep branch; the sheet upload page (CSV only) and the second `exceljs` path at `/api/import/parse`; the CI job list and the `e2e-stack` job's absence of a fallback; `scripts/coverage/check.mjs`'s route-completeness rule; the write-off and B-45/B-31(c) decision texts.

**Not run and not claimed:** any build, test, `pnpm db:test`, Playwright suite, or anything hosted. This plan asserts no pass anywhere. The "4,595 pass / 12 fail" figure the scope quotes is attributed to a 2026-11-24 plan and remains unverified — S2 exists to replace it with a measured number.