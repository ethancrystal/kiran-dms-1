# Phase 1 plan: closure (2026-11-24)

One of four phase plans: [Phase 0](2026-11-24-phase-0-plan.md), [Phase 2](../will-be-implemented/2026-11-24-phase-2-plan.md), [Phase 3](../will-be-implemented/2026-11-24-phase-3-plan.md). Phase definition: `docs/11-roadmap.md`.

Draft plan written from a check of every plan in `docs/plans/`, the board and blockers in `docs/ACTIVITY.md`, the execution map, the coverage matrix and the newest log entries. It is **not committed, not on the board and has no log entry yet**. Status words are those of the master prompt. Nothing in this file changes a status on the board.

Checked against: branch `feat/p1-closure`, 10 commits ahead of `origin/main` `b3e59a2` (local only, not pushed).

**Limits of this check (2026-11-24):** the three large plan sets (alignment, handoff, remediation; offline, security, storefront; the coverage matrix) were read by three delegated researchers. Their conclusions were used and the figures this plan rests on were re-checked directly: the 120 matrix rows and their status counts, the missing B-63 row, the stray `D` line at `docs/ACTIVITY.md` line 513, the P1-35 row against the two shop pages, the missing Ubuntu runbook. Their per-step detail tables were **not saved** (the notes path was refused), so these points rest on the researchers' summaries alone and were not re-read here: the open step list of each of the eleven plans in those sets, the list of the 23 `NOT STARTED` requirement IDs, and the content of `docs/log/2026-11-23-gemini-port.md`. Re-read those plans before starting any step of section 3 that cites them (steps 3, 4 and 7).

## 1. Goal

**Phase 1 of Kiran DMS works end to end on a real local Supabase stack for the three journeys of doc 16 (manager and owner, sales rep, client salon), with every Phase 1 requirement VERIFIED in the coverage matrix, so that MJ can run the pilot (P1-13) and sign Gate 1.**

Done means all of these are true:

1. The coverage matrix has no `IN PROGRESS` row: today 95 of 120 rows are `IN PROGRESS`, 23 `NOT STARTED`, 2 complete. Every row is `VERIFIED` with a cited log entry, or `BLOCKED` / `DEFERRED — FUTURE PHASE` with a named reason and owner.
2. Each of the eight domains of the completion report of 2026-11-24 is `VERIFIED`, not `IMPLEMENTED — NOT VERIFIED`: the supplier vault is built or removed from the Phase 1 claim by MJ's decision.
3. The client promises nothing the server does not enforce: rep writes go through the outbox and sync, and the one-hour offline check-in window is refused by the server.
4. Local checks are green in Ubuntu and in CI: typecheck, lint, unit, `db:test` (including the 12 known failures in the three `reverify*-attacks` suites), Playwright on the real stack.
5. No agent-built commit exists only on one disk, and no open branch holds work that `main` lacks.
6. Phase 2 and 3 work stays untouched (H-22), production is never touched (H-19), and every pending choice is logged as a `BLOCKER` for MJ rather than guessed.

Out of scope: Gate 1 itself (20 pilot working days), P1-13, P1-14, Phase 2 and 3.

## 2. What the check found

### 2.1 State of the plans

| Source | What it says | Is it current? |
|---|---|---|
| `docs/coverage/matrix.yaml` | 120 rows: 95 `IN PROGRESS`, 23 `NOT STARTED`, 1 `DONE (self-reported)` (INV-12), 1 `VERIFIED` (SEC-05) | Newest source (2026-11-24) |
| `docs/coverage/2026-11-24-phase-1-completion-report.md` | Verdict `PARTIALLY COMPLETE`; four claims contradicted by the tree: invoice PDF, supplier vault, route popups, automatic outbox sync | Yes, but assessed before the harvest commits on this branch |
| `docs/plans/README.md` | Verdict "plans ready for an implement-only agent: none" | Stale: written 2026-11-06 against `main` `c2348fb`; several of its lines are already corrected by newer plans |
| `docs/audit-2026-10-31/execution-map.md` | Six genuine gaps, four screens first | Yes (2026-11-24) |
| Two-instance and Ubuntu plan | Step 1 done; steps 2 to 6 open | Yes |
| Alignment, handoff, remediation plans | C0 to C2 partly done; vault phase on hold | Baselines stale; the three contradict each other (Excel support in or out, vault in C0 or held, `matrix.yaml` or `matrix.json`) |
| Offline plan (P1-09), security plan (P1-12) | Step-level, still marked DRAFT, "not run" | Stale: both boards now `IN PROGRESS`; the plan's 48-hour window was replaced by MJ's 1-hour rule |
| Storefront plans C to G, `not-yet-planned.md` | Registers or task-level only | Wait on MJ (B-54 to B-59, B-61) |

### 2.2 Defects in the planning set itself

- `docs/ACTIVITY.md` section 14 cites **B-63** (rows P1-43, P1-46) but no B-63 row exists; the table ends at B-62.
- A stray line containing only `D` sits between the B-60 and B-61 rows of section 14 and breaks the table.
- The board says P1-35 (storefront pages) is `NOT STARTED` while `/shop` and `/shop/[slug]` exist in the tree.
- Board rows P1-18 to P1-31 still read "awaiting an independent check" after their pull requests merged.
- `docs/deploy/ubuntu-runbook.md` is named by the two-instance plan as built, and does not exist in this repository.

### 2.3 Repository state

- `feat/p1-closure` holds 10 commits that exist on no remote.
- 16 other local branches hold commits `main` lacks (largest: `feat/p1-31-invoice-pdf` 6, `fix/roles-coverage-salon-refusal` 6, `feat/p1-05-vault-foundation` 4, `feat/staging-env-readiness` 4, `feat/p1-09-capture-time` 3).
- 24 worktrees are checked out under `.worktrees/`.
- Open pull requests: 145 (invoice PDF), 137 (vault foundation), 127 (dependabot TypeScript 7).
- Uncommitted: the shop badge wording ("Out of stock" to "Not available") in two files, and an untracked `workflows/` folder of three scripts.
- Baseline recorded by the last entry: typecheck exit 0, 42 unit tests pass, repo-wide lint fails on pre-existing `useTemplate` findings, `db:test` not run on this branch (the deployment copy: 4,595 pass, 12 fail).

## 3. Plan, in dependency order

One branch and one pull request per step, one log entry per branch, `pnpm agent:preflight` before implementation. A step starts only when the one before it is at least `DONE (self-reported)`. Each step says who must act: **agent** or **MJ**.

### Step 0: nothing is lost (agent; push needs MJ)

1. List every local-only commit and every worktree's uncommitted change in a log entry, with SHAs.
2. Commit the shop badge wording fix on its own branch with its test.
3. MJ approves the push of `feat/p1-closure`; open its pull request. Do not merge without MJ's word for that pull request.
4. Decide each of the 16 other branches: has a pull request (keep), superseded by `main` (record and leave it; never delete another agent's branch), or unmerged work (becomes a slice below).

### Step 1: Ubuntu baseline (agent)

1. Make git usable from WSL for this checkout (`git config --global --add safe.directory /mnt/c/Users/moizjmj/K`), and note that WSL runs as root, so files it creates may show as mode or owner changes.
2. From Ubuntu: `pnpm install --frozen-lockfile` (native binaries installed from Windows will not run under Linux).
3. Run and record: `pnpm agent:preflight`, `pnpm typecheck`, `pnpm lint`, `pnpm -C apps/web test`, `pnpm db:test`, `pnpm activity:check`. A red baseline is fixed first or logged as a `BLOCKER`.
4. Fix the pre-existing lint failures; triage the 12 `reverify*-attacks` failures one by one (fix the defect, or log a blocker; never loosen the test, H-23).
5. Write `docs/deploy/ubuntu-runbook.md` from what actually worked.

### Step 2: the four screens with no caller (agent) — `IMPLEMENTED — NOT VERIFIED` today

Each database function exists and has no reference under `apps/web`:

| Slice | Function | Screen |
|---|---|---|
| 2a | `app.office_bulk_import_catalogue` | `/office/products/upload` calls the bulk RPC once per file, shows the dry run and the per-row rejections |
| 2b | `app.office_record_bank_deposit`, `app.office_bank_deposits` | A deposits screen under payments, with the list read back |
| 2c | `app.owner_writeoff_receivable`, `app.office_writeoffs` | Request and decide flow, maker != checker, AAL2, owner or manager (MJ, 2026-11-20) |
| 2d | `app.office_close_order` | Closure of a part-delivered order with the mandatory reason, refused in the database's words |

Each with a browser test on the real stack and negative cases (wrong role, other territory, replay).

### Step 3: offline promises the server keeps (agent) — P1-09, NFR-01

1. One-hour check-in window: `app.rep_check_in` compares `check_in_at_client` with `now()`; boundary test. Start from the 3 commits on `feat/p1-09-capture-time` after reading them.
2. Wire rep writes through the outbox and mount `startSync` on `online` (the `.worktrees/offline` branch); a browser test of a full offline day.
3. Encrypted persistent read cache (P1-09 plan tasks 6 to 9), and the deferred B-20 observations.
4. P1-09 plan text updated from DRAFT: the 1-hour rule replaces the 48-hour window.

### Step 4: two Supabase instances (agent, then MJ)

1. Agent: harvest the remaining google slices as separate pull requests: route-map popups, keyboard pins and legend (P1-03, MAP-01 waits on H-21 for the map provider), low-stock indicators with their migration checked against ours, the three browser suites checked before copying.
2. Agent: one page under `/app` calls `supabaseFieldBrowser()`; run `e2e/supabase-instances.spec.ts` in the browser job.
3. **MJ, Gate A:** approve a read-only check that `mbtrgtacikkqfyffbgbb` carries the Kiran migrations.
4. **MJ, Gate B:** set cross-project token trust so `field` accepts `kiran-dms` tokens.
5. Only then, in a `DECISION` entry: `NEXT_PUBLIC_FIELD_INSTANCE_ENABLED` becomes true. Until then the field routing stays off.

### Step 5: the unfinished domains (agent; each waits on MJ where marked)

| Domain | Work | Waits on |
|---|---|---|
| Orders and delivery | Pull request 145 (server-side A4 invoice PDF with logo, B-46) reviewed and merged | MJ's merge word |
| Supplier vault (P1-05) | Pull request 137 (foundation snapshot); then suppliers, POs, goods-receipt bridge, documents, grants, access log | **B-63, which is not defined**: MJ must state it, and choose the encryption option |
| Money and credit (P1-07) | Deposits screen (step 2b); SMS receipts | OQ-11 (B-08), provider choice |
| Control layer (P1-08) | Digest, balance-confirmation list, bank-detail lock, offboarding; B-39 (b) to (g) | MJ on B-39 |
| Owner dashboard, admin (P1-10, P1-11) | Dashboard, notifications, company and rep profile | none |
| Independent agents (P1-15) | Not started; how an agent is represented is undecided | B-31 (g) |
| Storefront | Reconcile P1-35 with the tree; B-62 schema move applied on the hosted project | MJ for the hosted migration; B-54, B-56 to B-59 |
| Reminders (P1-38) | A scheduler runs the reminder job | B-61 |

### Step 6: verification pass (agent, self-verification declared)

1. For each of the 95 `IN PROGRESS` rows: the independent pass of ACTIVITY section 7 from a clean checkout (full suite, vault reads with rep and un-granted manager tokens, `UPDATE`/`DELETE` on append-only tables, cross-territory reads, self-approval, replay, diff inspection), then a `VERIFIED` file and a board update.
2. P1-12: dependency and secret scans in CI, encrypted backup with a guarded restore rehearsal, the acceptance index; then MJ's one real drill.
3. Final report per the master prompt, with exactly one verdict.

### Step 7: the planning set agrees with itself (agent, docs only)

Remove the stray `D` line; add the B-63 row once MJ states it; correct P1-35; close the "awaiting an independent check" wording on P1-18 to P1-31 after step 6; rewrite the assessment in `docs/plans/README.md` against the current `main`; reconcile the three contradictions between the alignment, handoff and remediation plans; mark the P1-09 and P1-12 plans as no longer DRAFT.

## 4. Decisions only MJ can make (log each as a `BLOCKER`)

| # | Question | Blocks |
|---|---|---|
| 1 | Approve pushing `feat/p1-closure` and opening its pull request | Step 0, CI evidence |
| 2 | What is B-63 (vault encryption choice)? | P1-05, pull request 137, Gate 1 vault tests |
| 3 | Gate A: read-only check of the field project's schema | Step 4 |
| 4 | Gate B: cross-project token trust | Step 4 |
| 5 | Route rule or per-RPC instance flags | Step 4 |
| 6 | Keep the supplier vault in the Phase 1 claim, or remove it | Goal criterion 2 |
| 7 | B-39 (b) to (g): approval use, write-off details, credit override | P1-08 |
| 8 | B-48 to B-52: reversal threshold, office cash below zero, handover variance, owner discount reason, cash-cap listing | Money controls |
| 9 | B-53 (b) to (d), B-47: hosted auth settings, the owner account, confirm-email | Gate 0 criterion 1 |
| 10 | B-08 (receipts provider), B-56 to B-59 (shop), B-61 (e-mail service), B-31 (b), (d) to (g) | Receipts, storefront, reminders, agents |
| 11 | Which of the 16 local branches are superseded | Step 0 |
| 12 | Map provider approval (H-21) | P1-03 |

## 5. How progress is judged

- After each step: its log entry carries the exact commands, real results, commit SHA and a `**Self-verification:**` line where the builder verified its own work.
- After step 3: the four client-versus-server gaps are closed, and the completion report's contradicted claims are down to what the vault and the hosted gates explain.
- After step 6: the matrix count of `IN PROGRESS` rows is 0. That count is the single number for this goal.
- End: one verdict, `PHASE 1 VERIFIED COMPLETE`, `PARTIALLY COMPLETE`, `BLOCKED` or `NOT COMPLETE`, with the reason.