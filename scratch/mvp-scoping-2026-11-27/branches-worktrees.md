# Branch and worktree survey before the 7-slice plan (2026-11-27)

Read-only survey of `C:\Users\moizjmj\K` (Windows, PowerShell 7). No fetch, checkout, stash, commit, push or any write inside a worktree was run. `git status` was run with `--no-optional-locks`.

## How to read the columns

- **Behind / ahead**: `git rev-list --left-right --count origin/main...<ref>`. Left number = commits only on `origin/main` (behind); right number = commits only on the ref (ahead).
- **In origin/main**: `git merge-base --is-ancestor <ref> origin/main` (exit 0 = yes, 1 = no).
- **PR**: `gh pr list --head <branch> --state all --json number,state,title --limit 3`. For remote rows the `origin/` prefix was stripped from the head name.
- **Reference point**: `origin/main` = `9f1d3e6` (2026-11-26 19:45:12 +0500, "Merge pull request #161 from ethancrystal/preserve/kiran-dms-local-clean"). `FETCH_HEAD` was last written 2026-11-27 19:29:53, so the remote-tracking refs are at most about ten hours old at the time of the survey.
- The remote list skips `origin/HEAD`. Note that `for-each-ref --format=%(refname:short)` prints `origin/HEAD` as the bare word `origin`; that row (`origin|9f1d3e6`) is the alias and was excluded.

## (a) Tables

### 1. Local branches: 15 newest by committerdate (`git for-each-ref --sort=-committerdate refs/heads`)

| # | Branch | Head | Last commit (committer date, +0500) | Subject | Behind / ahead vs origin/main | In origin/main | PR |
|---|---|---|---|---|---|---|---|
| 1 | `fix/outbox-tried-assertion` | `edba0e3` | 2026-11-27 03:45:42 | feat(playwright): add workflow_dispatch and PLAYWRIGHT_GREP filtering to the e2e stack CI job | 4 / 3 | no | none |
| 2 | `feat/p1-09-wire-outbox-1126` | `c0a3a3b` | 2026-11-27 03:12:31 | fix(e2e-stack): keep the seeded outbox row out of the sync loop's way (P1-09) | 0 / 2 | no | #162 OPEN: feat(rep): queue the visit in the outbox and mount the sync loop (P1-09) |
| 3 | `test/e2e-coverage-catalog-2026-11-26` | `afe423c` | 2026-11-26 21:30:44 | test(e2e): add page-level tests for 12 catalog routes missing coverage | 0 / 1 | no | none |
| 4 | `audit/catalog-end-to-end-2026-11-26` | `9f1d3e6` | 2026-11-26 19:45:12 | Merge pull request #161 from ethancrystal/preserve/kiran-dms-local-clean | 0 / 0 | yes | none |
| 5 | `audit/fe-be-wiring-2026-11-26` | `9f1d3e6` | 2026-11-26 19:45:12 | Merge pull request #161 from ethancrystal/preserve/kiran-dms-local-clean | 0 / 0 | yes | none |
| 6 | `docs/handoff-2026-11-26` | `9f1d3e6` | 2026-11-26 19:45:12 | Merge pull request #161 from ethancrystal/preserve/kiran-dms-local-clean | 0 / 0 | yes | none |
| 7 | `feat/minimal-coherent-scope` | `9f1d3e6` | 2026-11-26 19:45:12 | Merge pull request #161 from ethancrystal/preserve/kiran-dms-local-clean | 0 / 0 | yes | none |
| 8 | `preserve/kiran-dms-local-clean` | `6ee5c05` | 2026-11-26 19:25:49 | docs(log): record PR 161 gate evidence and the office stack rerun | 1 / 0 | yes | #161 MERGED: chore(preserve): keep local docs and standalone components absent fro… (title as returned by gh) |
| 9 | `main` (local) | `2af8d94` | 2026-11-26 19:18:16 | Merge branch 'main' of https://github.com/ethancrystal/kiran-dms | 4 / 2 | no | none |
| 10 | `v1/plan-addendum` | `149acc4` | 2026-11-26 15:09:32 | docs(plan): keep the 2026-11-25 implementation plan and its addendum | 12 / 1 | no | none |
| 11 | `feat/impl-pass-2026-11-26` | `bfb291a` | 2026-11-26 15:09:14 | chore(tools): keep the council and impl-pass workflow scripts | 6 / 1 | no | none |
| 12 | `p1-08/approval-single-use` | `805ba2a` | 2026-11-26 14:51:58 | Merge pull request #159 from ethancrystal/docs/blocker-review-2026-11-26 | 4 / 0 | yes | none |
| 13 | `audit/baseline-2026-11-26` | `75ec0f1` | 2026-11-26 07:46:16 | Merge pull request #158 from ethancrystal/fix/function-gates-planted-scan | 6 / 0 | yes | none |
| 14 | `audit/baseline-2026-11-26-wsl` | `75ec0f1` | 2026-11-26 07:46:16 | Merge pull request #158 from ethancrystal/fix/function-gates-planted-scan | 6 / 0 | yes | none |
| 15 | `fix/function-gates-planted-scan` | `19598a6` | 2026-11-26 07:25:00 | Merge remote-tracking branch 'origin/main' into fix/function-gates-planted-scan | 7 / 0 | yes | #158 MERGED: fix(tests): sweep only the planted functions in the planted-gate checks |

### 2. Remote branches: 10 newest by committerdate under `refs/remotes/origin` (skip `origin/HEAD`)

| # | Remote branch | Head | Last commit (committer date, +0500) | Subject | Behind / ahead vs origin/main | In origin/main | PR |
|---|---|---|---|---|---|---|---|
| 1 | `origin/feat/p1-09-wire-outbox-1126` | `c0a3a3b` | 2026-11-27 03:12:31 | fix(e2e-stack): keep the seeded outbox row out of the sync loop's way (P1-09) | 0 / 2 | no | #162 OPEN: feat(rep): queue the visit in the outbox and mount the sync loop (P1-09) |
| 2 | `origin/main` | `9f1d3e6` | 2026-11-26 19:45:12 | Merge pull request #161 from ethancrystal/preserve/kiran-dms-local-clean | 0 / 0 | yes (itself) | none |
| 3 | `origin/preserve/kiran-dms-local-clean` | `6ee5c05` | 2026-11-26 19:25:49 | docs(log): record PR 161 gate evidence and the office stack rerun | 1 / 0 | yes | #161 MERGED (title as above) |
| 4 | `origin/v1/plan-addendum` | `149acc4` | 2026-11-26 15:09:32 | docs(plan): keep the 2026-11-25 implementation plan and its addendum | 12 / 1 | no | none |
| 5 | `origin/feat/impl-pass-2026-11-26` | `bfb291a` | 2026-11-26 15:09:14 | chore(tools): keep the council and impl-pass workflow scripts | 6 / 1 | no | none |
| 6 | `origin/preserve/kiran-dms-local-2026-11-26` | `ab98c14` | 2026-11-26 15:08:41 | chore(preserve): keep local work that is absent from main | 302 / 2 | no | #160 CLOSED: Preserve/kiran dms local 2026 11 26 |
| 7 | `origin/docs/doc-consolidation-2026-11-26` | `dd4fc8b` | 2026-11-26 12:46:32 | docs: consolidation patch parts 4-6 | 6 / 5 | no | none |
| 8 | `origin/fix/function-gates-planted-scan` | `19598a6` | 2026-11-26 07:25:00 | Merge remote-tracking branch 'origin/main' into fix/function-gates-planted-scan | 7 / 0 | yes | #158 MERGED |
| 9 | `origin/docs/blocker-review-2026-11-26` | `b2ba5a6` | 2026-11-26 06:41:33 | docs: publish the 2026-11-26 blocker review with its log entry | 11 / 0 | yes | #159 MERGED: docs: the 2026-11-26 blocker review, published with its log entry |
| 10 | `origin/docs/b-52-closed` | `c85f01e` | 2026-11-26 04:05:18 | docs: close B-52 - the reversal filter is in 20261105230000 | 11 / 0 | yes | #157 MERGED: docs: close B-52 - the reversal filter is in 20261105230000 |

`gh pr list --state open` returns exactly one open pull request in the repository: #162 on `feat/p1-09-wire-outbox-1126`.

### 3. Worktrees: 15 with the newest directory LastWriteTime (68 worktrees total; none missing on disk)

Rows are ordered by directory LastWriteTime, newest first. "Behind / ahead" and "In origin/main" were computed on the worktree's HEAD.

| # | Directory | Dir LastWriteTime | Branch | HEAD | Last commit (committer date, +0500) | Subject | Behind / ahead | In origin/main | PR | Dirty (`git status --short`) |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `C:/Users/moizjmj/K-worktrees/minscope` | 2026-11-27 19:32:50 | `feat/minimal-coherent-scope` | `9f1d3e6` | 2026-11-26 19:45:12 | Merge pull request #161 from ethancrystal/preserve/kiran-dms-local-clean | 0 / 0 | yes | none | clean |
| 2 | `C:/Users/moizjmj/K` (main worktree) | 2026-11-27 03:51:45 | `fix/outbox-tried-assertion` | `edba0e3` | 2026-11-27 03:45:42 | feat(playwright): add workflow_dispatch and PLAYWRIGHT_GREP filtering to the e2e stack CI job | 4 / 3 | no | none | ` M apps/web/next.config.ts`; `?? .playwright-cli/` (2 untracked files: `element-2026-11-26T22-52-51-100Z.png`, `page-2026-11-26T22-51-46-496Z.yml`) |
| 3 | `C:/Users/moizjmj/K-worktrees/p1-09-wire-1126` | 2026-11-26 23:49:29 | `feat/p1-09-wire-outbox-1126` | `c0a3a3b` | 2026-11-27 03:12:31 | fix(e2e-stack): keep the seeded outbox row out of the sync loop's way (P1-09) | 0 / 2 | no | #162 OPEN | clean |
| 4 | `C:/Users/moizjmj/K-worktrees/fe-be-wiring` | 2026-11-26 23:37:50 | `audit/fe-be-wiring-2026-11-26` | `9f1d3e6` | 2026-11-26 19:45:12 | Merge pull request #161 from ethancrystal/preserve/kiran-dms-local-clean | 0 / 0 | yes | none | 9 untracked: `.swarm/tmp/_sig.json`, `.swarm/tmp/lane4-shapes.md`, `.swarm/tmp/lane4-shapes.mjs`, `.swarm/tmp/lane6-money.md`, `.swarm/tmp/orphans.mjs`, `.swarm/tmp/signature-check.md`, `.swarm/tmp/signature-check.mjs`, `.swarm/tmp/wiring-scan.md`, `.swarm/tmp/wiring-scan.mjs` |
| 5 | `C:/Users/moizjmj/K-worktrees/handoff-1126` | 2026-11-26 22:58:02 | `docs/handoff-2026-11-26` | `9f1d3e6` | 2026-11-26 19:45:12 | Merge pull request #161 from ethancrystal/preserve/kiran-dms-local-clean | 0 / 0 | yes | none | 2 staged, not committed: `A  docs/log/2026-11-26-next-agent-handoff.md`, `A  docs/reports/2026-11-26-next-agent-handoff.md` |
| 6 | `C:/Users/moizjmj/K-worktrees/e2e-coverage-1126` | 2026-11-26 21:15:02 | `test/e2e-coverage-catalog-2026-11-26` | `afe423c` | 2026-11-26 21:30:44 | test(e2e): add page-level tests for 12 catalog routes missing coverage | 0 / 1 | no | none | clean |
| 7 | `C:/Users/moizjmj/K-worktrees/audit-catalog-1126` | 2026-11-26 19:56:47 | `audit/catalog-end-to-end-2026-11-26` | `9f1d3e6` | 2026-11-26 19:45:12 | Merge pull request #161 from ethancrystal/preserve/kiran-dms-local-clean | 0 / 0 | yes | none | 2 staged, not committed: `A  docs/log/2026-11-26-audit-catalog-end-to-end.md`, `A  docs/reports/2026-11-26-catalog-end-to-end-audit.md` |
| 8 | `C:/Users/moizjmj/K-worktrees/pr161-checklist` | 2026-11-26 18:49:03 | `preserve/kiran-dms-local-clean` | `6ee5c05` | 2026-11-26 19:25:49 | docs(log): record PR 161 gate evidence and the office stack rerun | 1 / 0 | yes | #161 MERGED | clean |
| 9 | `C:/Users/moizjmj/K/.worktrees/p1-08-approvals` | 2026-11-26 17:03:55 | `p1-08/approval-single-use` | `805ba2a` | 2026-11-26 14:51:58 | Merge pull request #159 from ethancrystal/docs/blocker-review-2026-11-26 | 4 / 0 | yes | none | 3 entries in default mode; 21,698 with `--untracked-files=all`. The first 40 of those are all under `.zwork/` (`.zwork/scratch-parse.mjs`, then `.zwork/scratch-pg-1795694880384/…`, a Postgres data directory). The remaining 21,658 entries were not enumerated. |
| 10 | `C:/Users/moizjmj/K-worktrees/audit-2026-11-26` | 2026-11-26 13:47:22 | `audit/baseline-2026-11-26` | `75ec0f1` | 2026-11-26 07:46:16 | Merge pull request #158 from ethancrystal/fix/function-gates-planted-scan | 6 / 0 | yes | none | clean |
| 11 | `C:/Users/moizjmj/K-worktrees/impl-pass-1126` | 2026-11-26 08:23:35 | `feat/impl-pass-2026-11-26` | `bfb291a` | 2026-11-26 15:09:14 | chore(tools): keep the council and impl-pass workflow scripts | 6 / 1 | no | none | clean |
| 12 | `C:/Users/moizjmj/K-worktrees/blocker-review-2026-11-26` | 2026-11-26 06:49:35 | `docs/blocker-review-2026-11-26` | `b2ba5a6` | 2026-11-26 06:41:33 | docs: publish the 2026-11-26 blocker review with its log entry | 11 / 0 | yes | #159 MERGED | clean |
| 13 | `C:/Users/moizjmj/K-worktrees/fg-planted-perf` | 2026-11-26 06:49:03 | `fix/function-gates-planted-scan` | `19598a6` | 2026-11-26 07:25:00 | Merge remote-tracking branch 'origin/main' into fix/function-gates-planted-scan | 7 / 0 | yes | #158 MERGED | clean |
| 14 | `C:/Users/moizjmj/K-worktrees/baseline-2026-11-26` | 2026-11-26 05:00:32 | `fix/baseline-2026-11-26` | `0a5246e` | 2026-11-25 23:51:07 | chore(deps-dev): bump cross-env from 7.0.3 to 10.1.0 (pull request 154) | 12 / 0 | yes | none | clean |
| 15 | `C:/Users/moizjmj/K-worktrees/v1-plan-addendum` | 2026-11-26 04:08:06 | `v1/plan-addendum` | `149acc4` | 2026-11-26 15:09:32 | docs(plan): keep the 2026-11-25 implementation plan and its addendum | 12 / 1 | no | none | clean |

The cut at rank 15 is tight: rank 16, `C:/Users/moizjmj/K-worktrees/v1-inventory-stock-lots` (branch `v1/inventory-stock-lots`, HEAD `0a5246e`), has a directory LastWriteTime of 2026-11-26 04:07:54, 12 seconds older than rank 15. It was not surveyed.

## (b) Overlap with the planned slices

Method: for every ref not contained in `origin/main`, `git diff --name-only origin/main...<ref>` intersected with `supabase/migrations/*`, `supabase/tests/*`, `apps/web/app/app/*`, `apps/web/app/office/*`, `apps/web/lib/*`; then the full `git diff origin/main...<ref>` text scanned for the ten requested function names. One line can match several names. Hits are counted on the whole diff text (added and removed lines, including prose in docs).

### B1. Real code overlap: one branch, `feat/p1-09-wire-outbox-1126` (PR 162)

The local branch, `origin/feat/p1-09-wire-outbox-1126` and the worktree `K-worktrees/p1-09-wire-1126` are the same commit `c0a3a3b`, so this is one item, not three.

- 7 files, 178 insertions, 21 deletions (`git diff --stat origin/main...origin/feat/p1-09-wire-outbox-1126`; `gh pr view 162` reports `changedFiles: 7`, `additions: 178`, `deletions: 21`, `mergeable: MERGEABLE`, `isDraft: false`, base `main`). `origin/main` is an ancestor of the PR head (no rebase needed).
- Files inside the listed areas (4 of 7): rep screens 2, `apps/web/lib` 2.

| Status | Path | In a listed area | Lines |
|---|---|---|---|
| M | `apps/web/app/app/layout.tsx` | rep screens | 7 |
| M | `apps/web/app/app/salons/[id]/page.tsx` | rep screens | 47 |
| A | `apps/web/lib/outbox/actions.ts` | `apps/web/lib` | 44 |
| A | `apps/web/lib/outbox/actions.test.ts` | `apps/web/lib` | 47 |
| M | `apps/web/e2e-stack/office.spec.ts` | no | 17 |
| M | `docs/ACTIVITY.md` | no | 2 |
| A | `docs/log/2026-11-26-p1-09-visit-wiring.md` | no | 35 |

- Function-name hits: `log_visit` = 9 lines. One per file in `apps/web/app/app/salons/[id]/page.tsx` (a removed line, `-          await rpc("log_visit", {`), `apps/web/lib/outbox/actions.test.ts` (`+    expect(input.fn).toBe("log_visit");`), two in `apps/web/lib/outbox/actions.ts` (a comment naming the `app.log_visit(...)` parameters, and `+    fn: "log_visit",`), five in `docs/log/2026-11-26-p1-09-visit-wiring.md`. The other nine requested names: 0 hits.
- Touches nothing under `supabase/migrations`, `supabase/tests` or `apps/web/app/office`.
- Direct bearing on the plan: this PR moves the rep's visit write from a direct `rpc("log_visit", …)` call to the outbox queue, and mounts the sync loop in the rep layout. The `app.log_visit` + `salon_follow_up` slice and the visit/route rep screens will land on top of it. Its own log entry states a known limit: "`app.log_visit` still stamps `rep_day_id` from `my_open_day_id()` at send time" (quoted from the added lines of `docs/log/2026-11-26-p1-09-visit-wiring.md` in this diff).

### B2. Function-name hits in documentation only (no file inside the listed areas)

| Branch / worktree | Files changed vs origin/main | Files in listed areas | Hits (lines) | Hit files |
|---|---|---|---|---|
| `fix/outbox-tried-assertion` (main worktree `K`) | 71 | 0 | `build_order`=6, `finalise_delivery`=19, `office_reverse_payment`=8, `reveal_phone`=4, `log_visit`=6, `next_doc_number`=3, `write_invoice_snapshot`=2, `office_close_order`=5, `restock_suggestions`=3, `invoice_signature_gate`=5 | `docs/decisions/2026-11-27-mj-decision-sheet.md`; `docs/plans/in-progress/2026-11-27-minimal-coherent-scope.md`; `docs/reports/2026-11-26-phase-a-baseline.md`; `docs/reports/audit-2026-11-26/01-orders.md`; `scratch/minscope-billing.md`; `scratch/minscope-crosscut.md`; `scratch/minscope-inventory.md`; `scratch/minscope-orders.md`; `scratch/minscope-payments.md`; `scratch/minscope-visits.md` |
| `main` (local) | 49 | 0 | `finalise_delivery`=3 | `docs/reports/2026-11-26-phase-a-baseline.md`; `docs/reports/audit-2026-11-26/01-orders.md` |
| `v1/plan-addendum` (= `origin/v1/plan-addendum`, worktree `v1-plan-addendum`) | 2 | 0 | `next_doc_number`=3, `restock_suggestions`=1, `finalise_delivery`=3, `log_visit`=7, `office_close_order`=4, `build_order`=1, `office_reverse_payment`=2, `reveal_phone`=1 | `docs/plans/in-progress/2026-11-25-implementation-plan.md`; `docs/plans/in-progress/2026-11-26-implementation-plan-addendum.md` (both added by this branch) |

The sampled hit lines in `fix/outbox-tried-assertion` are plan prose (for example `+**If 8a = b or c:** one check in \`office_reverse_payment\` and a test.`); they are not code. These three are the plan's own documents, not competing implementations.

Outside the five listed globs but relevant: `fix/outbox-tried-assertion` also changes `apps/web/e2e-stack/office.spec.ts` (M), `apps/web/package.json` (M), `pnpm-lock.yaml` (M) and `.github/workflows/ci.yml` (M). PR 162 changes `apps/web/e2e-stack/office.spec.ts` too. Whether the two changes conflict was not tested.

### B3. `origin/preserve/kiran-dms-local-2026-11-26`: large intersection, but the branch is not forward work

- Not contained in `origin/main`: 302 behind, 2 ahead. Commits not on `origin/main`: `ab98c14` "chore(preserve): keep local work that is absent from main" and `145e3a2` "delete". Merge base with `origin/main` is `727ebb3` (2026-11-11 08:19:50 +0500).
- `git diff --name-status origin/main...origin/preserve/kiran-dms-local-2026-11-26` over its 429 files: **A = 6, D = 421, M = 2**.
- Files in the listed areas: `supabase/migrations` 47, `supabase/tests` 63, rep screens 19, `apps/web/app/office` 33, `apps/web/lib` 24. The 50 entries I listed under `supabase/migrations` (from `20261024223304_foundation.sql` to `20261109200000_salon_self_signup.sql`) are all `D`.
- Function-name hits: `build_order`=54, `finalise_delivery`=67, `office_reverse_payment`=21, `reveal_phone`=40, `log_visit`=53, `next_doc_number`=30, `write_invoice_snapshot`=3, `office_close_order`=1, `restock_suggestions`=0 shown as a separate key only where nonzero (the full ordered count returned was: `write_invoice_snapshot`=3, `next_doc_number`=30, `invoice_signature_gate`=5, `finalise_delivery`=67, `log_visit`=53, `office_close_order`=1, `build_order`=54, `office_reverse_payment`=21, `reveal_phone`=40; `restock_suggestions` had no entry, i.e. 0). Hit files include `supabase/migrations/20261028060000_salons.sql`, `20261028070000_visits.sql`, `20261028100000_deliveries.sql`, `20261103154528_payments.sql`, `20261104090000_office_orders_cards.sql`, `20261105130100_delivery_approval.sql`, `20261105220000_invoice_composer_signature.sql`, `20261105230000_audit_fixes.sql`, `supabase/tests/visits.test.ts`, `office-orders.test.ts`, `delivery-approval.test.ts`, `invoice-composer-signature.test.ts`, `apps/web/app/office/(shell)/orders/[id]/page.tsx`, `apps/web/components/order-form.tsx`, `apps/web/components/salon-payments.tsx`, `apps/web/lib/outbox/types.ts`.
- PR #160 for this head is CLOSED. Given that 421 of its 429 changed paths are deletions relative to its merge base, I treat this as a stale snapshot rather than work that overlaps the plan. That reading is an inference from the name-status counts; I did not inspect the two commits' intent beyond their subjects.

### B4. Extra check (not in the requested pattern): the names the plan will create

I also scanned every non-contained branch for `office_issue_order_invoice|order_payment_state|rep_create_order|salon_follow_up|owner_digest|delivery_signatures`. Result: 0 lines on `feat/p1-09-wire-outbox-1126`, `test/e2e-coverage-catalog-2026-11-26`, local `main`, `feat/impl-pass-2026-11-26`, `origin/docs/doc-consolidation-2026-11-26` and `v1/plan-addendum`; 11 lines on `fix/outbox-tried-assertion`, all in `docs/plans/in-progress/2026-11-27-minimal-coherent-scope.md`, `scratch/minscope-crosscut.md`, `scratch/minscope-visits.md`. `origin/preserve/kiran-dms-local-2026-11-26` was not scanned for these names.

### B5. Non-contained branches with no overlap

| Branch | Behind / ahead | Files vs origin/main |
|---|---|---|
| `test/e2e-coverage-catalog-2026-11-26` | 0 / 1 | A `apps/web/e2e-stack/catalog-coverage.spec.ts`; A `docs/log/2026-11-26-e2e-coverage-catalog.md` |
| `feat/impl-pass-2026-11-26` (= `origin/feat/impl-pass-2026-11-26`) | 6 / 1 | A `workflows/council-repo-review.ts`; A `workflows/impl-pass-2026-11-23.ts`; A `workflows/impl-pass-loop-fill.ts` |
| `origin/docs/doc-consolidation-2026-11-26` | 6 / 5 | 9 added: `.github/workflows/apply-docs-consolidation.yml`, `docs/_consolidation/w40-000.txt` … `w40-006.txt`, `docs/log/2026-11-26-doc-consolidation.md` |
| `main` (local) | 4 / 2 | 49: the two commits `dcb59f9` (2026-11-26 18:45:24, subject "commit") and `2af8d94` (merge). Paths are under `docs/reports/`, `skills/` and `.swarm/goals/`; none in the listed areas. `main` is an ancestor of `fix/outbox-tried-assertion`, so that branch sits on these two local commits. |

## (c) Stale or redundant

**Local branches fully contained in `origin/main` (9 of 15):**

| Branch | Head | Note from the commands |
|---|---|---|
| `audit/catalog-end-to-end-2026-11-26` | `9f1d3e6` | equals `origin/main`; no PR |
| `audit/fe-be-wiring-2026-11-26` | `9f1d3e6` | equals `origin/main`; no PR |
| `docs/handoff-2026-11-26` | `9f1d3e6` | equals `origin/main`; no PR |
| `feat/minimal-coherent-scope` | `9f1d3e6` | equals `origin/main`; no PR |
| `preserve/kiran-dms-local-clean` | `6ee5c05` | 1 behind; PR #161 MERGED |
| `p1-08/approval-single-use` | `805ba2a` | 4 behind; no PR |
| `audit/baseline-2026-11-26` | `75ec0f1` | 6 behind; no PR |
| `audit/baseline-2026-11-26-wsl` | `75ec0f1` | 6 behind; same head as the row above; no PR |
| `fix/function-gates-planted-scan` | `19598a6` | 7 behind; PR #158 MERGED |

**Remote branches fully contained in `origin/main` (4 besides `origin/main` itself):**

| Remote branch | Head | Note |
|---|---|---|
| `origin/preserve/kiran-dms-local-clean` | `6ee5c05` | 1 behind; PR #161 MERGED |
| `origin/fix/function-gates-planted-scan` | `19598a6` | 7 behind; PR #158 MERGED |
| `origin/docs/blocker-review-2026-11-26` | `b2ba5a6` | 11 behind; PR #159 MERGED |
| `origin/docs/b-52-closed` | `c85f01e` | 11 behind; PR #157 MERGED |

**Worktrees whose HEAD is contained in `origin/main` (10 of 15):** `minscope`, `fe-be-wiring`, `handoff-1126`, `audit-catalog-1126`, `pr161-checklist`, `.worktrees/p1-08-approvals`, `audit-2026-11-26`, `blocker-review-2026-11-26`, `fg-planted-perf`, `baseline-2026-11-26`.

**Worktrees that are both clean and exactly at `origin/main` (1):** `K-worktrees/minscope` (branch `feat/minimal-coherent-scope`, HEAD `9f1d3e6`, 0 / 0, `git status --short` empty).

Three of the ten contained worktrees are not safe to treat as redundant, because they hold work that is on no branch:
- `handoff-1126`: two staged, uncommitted files (`docs/log/2026-11-26-next-agent-handoff.md`, `docs/reports/2026-11-26-next-agent-handoff.md`).
- `audit-catalog-1126`: two staged, uncommitted files (`docs/log/2026-11-26-audit-catalog-end-to-end.md`, `docs/reports/2026-11-26-catalog-end-to-end-audit.md`).
- `fe-be-wiring`: nine untracked files under `.swarm/tmp/`.

The main worktree `K` is not in this section: its branch is not contained and it is dirty.

## (d) Not checked

- **Freshness of remote refs.** No fetch was run. The remote-tracking refs and the `origin/main` baseline reflect the state as of `FETCH_HEAD` (2026-11-27 19:29:53). A branch pushed or merged on GitHub after that is invisible here, except for PR state, which came live from `gh`.
- **Branches outside the three groups.** Local branches ranked 16 and older, remote branches ranked 11 and older, and the 53 worktrees outside the newest 15 were not surveyed for overlap. Several of those sit on names close to the plan (`K-worktrees/close-order`, `invoice-pdf`, `v1-order-end-states`, `v1-rep-route-map`, `dev/office-gap-screens` at `C:/Users/moizjmj/K-new`); their heads shown by `git worktree list --porcelain` (`7438819`, `3e6357b`, `0a5246e`, `72a53fe`) were not diffed. Many share the single commit `0a5246e`, which `fix/baseline-2026-11-26` shows to be contained in `origin/main`, but containment was only tested for the branches in the tables.
- **Merge conflicts.** Not tested for any pair (a trial merge writes objects). The shared file `apps/web/e2e-stack/office.spec.ts` between PR 162 and `fix/outbox-tried-assertion` is a candidate only.
- **Uncommitted content.** I recorded which files are dirty, not what the changes are. `apps/web/next.config.ts` in the main worktree and `.playwright-cli/` were not opened, per instruction.
- **Dirty-file completeness for `p1-08-approvals`.** 21,698 untracked files; only the first 40 were listed. The three entries in default (collapsed) mode were not printed.
- **Whether PR 162's checks are green.** Only `mergeable: MERGEABLE` and `state: OPEN` were read; check runs were not queried.
- **Origin of the function-name hits on `origin/preserve/kiran-dms-local-2026-11-26`.** Counted over the whole diff text; I did not separate added from removed lines, and I did not read that branch's two commits.
- **PR titles truncated by gh.** #161's title came back cut with "…"; the full title was not fetched.
- **Dir LastWriteTime as an activity signal.** It reflects the last time an entry was added to or removed from the top-level directory, not the last edit of a file. `minscope` is the newest directory but is clean and at `origin/main`.
