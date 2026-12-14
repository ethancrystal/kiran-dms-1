# Work report: Kiran DMS v1 scope, plan and the first implementation round

Date: 2026-11-25. Author: AutoClaw (session agent), for MJ.
Status: **report only**. No feature code was written in this session, no migration was applied anywhere, nothing was pushed or merged, and no status on the ACTIVITY board changed.

## 1. What you asked for

Three things, in order:

1. Scope the repository for completing a working system for ordering, inventory, billing and sales reps.
2. Plan how to achieve it, then use a workflow to implement it automatically.
3. Record the single Supabase project (`nwxidylbfeciungrqdkm`) and write this report of what was done and what was left in the middle.

## 2. What was delivered

| Deliverable | Where | State |
|---|---|---|
| Scope: current state per domain, MoSCoW, value/effort, v1 cut line, risks, decisions | [2026-11-25-scope-ordering-inventory-billing-rep.md](<docs/plans/in-progress/2026-11-25-scope-ordering-inventory-billing-rep.md>) | Written, advisory |
| Executable plan: 23 slices, dependency graph, per-slice files and checks, command set | [2026-11-25-implementation-plan.md](<.worktrees/v1-impl-b/docs/plans/in-progress/2026-11-25-implementation-plan.md>) | Written by the planning agent, committed as `c95bb0e` on `work/v1-impl-2026-11-25b` |
| Decision record: one Supabase project | [2026-11-25-mj-single-supabase-project.md](<docs/log/2026-11-25-mj-single-supabase-project.md>) | Written |
| Task log for the scoping work | [2026-11-25-scope-four-domains.md](<docs/log/2026-11-25-scope-four-domains.md>) | Written |
| Workflow scripts used | `workflows/v1-round2-2026-11-25.ts`, `workflows/v1-round3-2026-11-25.ts`, `workflows/v1-round4-full-baseline-2026-11-25.ts` | Untracked helper files |

No application code, migration, test or configuration file was changed in this session. The only commit made anywhere is the docs-only commit `c95bb0e` in the separate worktree.

## 3. What the repository actually contains

Read from `origin/main` at `8b85856`, not from the local checkout, which is stale:

| Measure | Value |
|---|---|
| Migrations | 60 files, 20,126 lines of SQL, latest `20261122120000_stock_receipt_multiline_batch` |
| Database functions | 323 distinct `app.*` functions |
| Screens | 61 `page.tsx` routes (rep app, office, salon portal) |
| Database tests | 66 files |
| Playwright specs | 23 |
| Local divergence | checkout 137 commits behind `origin/main`, 6 ahead; 41 worktrees; 61 local branches |

The four domains are mostly built. The gaps are integration, retirement of superseded flows, and proof. The scope document states this per domain with the function names.

## 4. What the hosted project shows

Read-only checks against `nwxidylbfeciungrqdkm` through the Supabase tool. No write, no migration, no setting changed.

| Check | Result |
|---|---|
| Latest applied migration | `20261122120000_stock_receipt_multiline_batch`, the same latest file as `origin/main` |
| Functions in `app` | 320 |
| Functions in `control` / `vault` / `storefront` | 44 / 5 / 2 |
| The functions earlier plans called missing | all present: `office_close_order`, `office_bulk_import_catalogue`, `owner_writeoff_receivable`, `office_record_bank_deposit`, `office_bank_deposits`, `office_receive_stock`, `office_restock_suggestions`, `office_writeoffs` |
| RLS on `public` | 76 tables, 76 with RLS enabled, 76 forced |
| RLS on `control` | 6 tables, 6 enabled, 6 forced |
| Business data | salons 0, orders 0, invoices 0, payments 0, stock movements 0, products 0, SKUs 0, stock locations 0, `user_profile` 1 |

Two conclusions:

1. **The schema is deployed and current.** The live project is not behind the repository, and the RLS posture is what the rules demand: enabled and forced on every table in both schemas.
2. **The system has never been used.** There is one profile and nothing else. No catalogue, no salon, no stock, no order. So "working system" today means "installed"; it has never carried a real transaction.

One caveat on the migration history: only 14 rows are recorded, some under re-versioned names (`20261119062940_order_steps_reminders`, `20261119062947_storefront_catalogue`, plus `enable_pg_cron`), so the history table is not a clean 60-row record of the file set. The function and RLS checks above are the stronger evidence, and they agree with the repository.

## 5. Baseline: what passed, what did not finish

Run in `.worktrees/v1-impl-b` on `work/v1-impl-2026-11-25b` at `c95bb0e`:

| Gate | Result |
|---|---|
| `pnpm install --frozen-lockfile` | exit 0 |
| `pnpm agent:preflight` | exit 0, PREFLIGHT OK |
| `pnpm lint` | exit 0, 317 files, 0 errors, 39 warnings, 2 infos |
| `pnpm typecheck` | exit 0, `packages/shared`, `packages/import`, `apps/web` |
| workspace unit tests | exit 0, 59 passed + 5 expected fail (import), 39 passed (web) |
| `pnpm activity:check` | exit 0 |
| coverage matrix | exit 0 when run from the worktree root: 120 rows, 0 uncovered routes, 21 rows without evidence |
| `pnpm db:test` (full) | **did not complete**: 24 of 66 files, 0 failures, then stuck in `log-check-rulings.test.ts` |

The database suite is the blocker, and B-64 stays open. The cause is measured, not guessed: `log-check-rulings.test.ts` has 36 cases, each cloning this 753-commit repository and running a full-history log check. On this Windows host that is minutes per case. `%TEMP%` holds 256 stale `kiran-*` clone directories totalling 11.8 GB, which shows the harness cleanup is failing here and makes every later run slower. The `reverify4` to `reverify11` probes clone per case as well.

Nothing failed. One file could not finish in the available time, which is different from red, and it is reported as unknown rather than passed.

## 6. The plan

The planning agent produced 23 slices in dependency order, each with files, checks and a definition of done. The shape:

- **S1 to S3** workspace consolidation, green baseline, hosted readiness.
- **S4 to S6** ordering: prove the office journey, prove both intake channels convert to one order, settle the order's end states.
- **S7, S8, S12** retire the rep delivery, bag and cash writes (revoke and redirect, history kept).
- **S9 to S11** inventory: prove goods-in, stock take and restock; add `.xlsx`; leave one bulk sheet path.
- **S13 to S15** billing: prove invoice and PDF; prove payments, reversal, receipt, ageing, deposits; prove the write-off approval.
- **S16 to S19** rep: prove the day; the one-hour offline window; wire the outbox; commission.
- **S20 to S23** security sweep, three journeys in CI, independent verification, final report.

Full detail, including the exact test files and commands per slice, is in the plan file.

## 7. What the workflow runs did, and why each stopped

| Run | What it did | Outcome |
|---|---|---|
| 1 | Planning | Stopped by the session at the planning stage; had produced the 23-slice plan; about 9.1M tokens |
| 2 | Copied the plan into a clean branch, ran the baseline | Completed as intended, stopping at the red/unknown baseline (database suite did not finish); 260k tokens, 54 minutes |
| 3 | Attempted a split baseline (57 files locally, 9 clone-heavy files deferred to CI) | Stopped by me when you said the database baseline must not be split |
| 4 | Full database suite, no exclusions | Stopped by me for this report; 31 minutes in, 24 of 66 files done, 0 failures, still climbing |

So the implementation slices S4 and S10 were **planned and staged but never started**. That is the main thing left in the middle.

## 8. What is left, explicitly

1. **The database baseline.** Run the whole suite on a host where `git clone` is fast (Linux CI), or after clearing the 11.8 GB of stale clone directories. Until it completes, B-64 stays open and the repository's own rule forbids building on it.
2. **S4 to S23** as listed above. Nothing of them is implemented.
3. **Q1**, your decision: may the rep delivery, bag and cash writes be revoked in the database, with doc 06 section 2 and doc 13 section 9 amended? This blocks S7, S8 and S12. The UI half is already retired and verified (P1-47).
4. **Q3**, hosted steps: Site URL and redirects, the auth settings, the owner account with TOTP, the confirm-email choice. These are dashboard actions only you can take, now known to affect the single live project.
5. Smaller decisions with safe defaults: B-45 second half (when a delivered order closes), B-31(e) (`delivery_mode` is dead once no rep delivers), B-10 and B-54 (real catalogue, prices and commission rates).
6. **Data.** The live project has no products, prices or stock. Even with every slice finished, nothing real can be invoiced until the catalogue and opening stock are loaded, by you or the office, through the sheet upload.

## 9. Leftover artifacts, so nothing is a surprise

- Branch `work/v1-impl-2026-11-25b` with one docs commit `c95bb0e`; worktree `.worktrees/v1-impl-b`. Not pushed.
- Older branch `work/v1-completion-2026-11-25` and worktree `.worktrees/v1-completion` from the first run, left in place because they hold another line's work; not deleted.
- Untracked files in the worktree: `.probe.cjs`, `.tmp-dbtest/`, `.full-dbtest.log`, `.full-dbtest.pid`.
- Untracked in the root checkout: this report, the scope document, two log entries, three workflow scripts, and four plan files from an earlier session.
- 256 stale `%TEMP%\kiran-*` clone directories, 11.8 GB.
- 41 worktrees and 61 local branches remain, as before this session.

## 10. Next actions, in order

1. Decide the clone-heavy test question: run the full suite on Linux CI (fastest, no cleanup), or authorise deleting the stale `%TEMP%` clone directories and re-run here.
2. Answer Q1, so the three retirement slices can start.
3. Run S4 and S10 as two separate workflow runs, not one, so a failure costs one slice rather than the round.
4. Do the hosted steps of Q3 yourself, then a read-only smoke check.
5. Only then start the pilot clock (P1-13) and Gate 1.

The honest one-line status: **the scope and the plan are done and checked against the live database; the implementation has not started, because the repository's own gate — a complete database baseline — has not passed on this host.**