# 2026-11-25 21:47 PKT · AutoClaw · AutoClaw runtime · fix/roles-coverage-salon-refusal · TASK
**Task:** — (scope only; ordering, inventory, billing and sales rep; areas read: origin/main tree, docs/ACTIVITY.md, docs/16-project-completion-goal.md, docs/audit-2026-10-31/execution-map.md, docs/log/2026-11-20-mj-rep-scope-stock-investors.md, docs/log/2026-11-21-autoclaw-consolidation.md, docs/log/2026-11-23-impl-pass-baseline-blocked.md)
**What / why:** MJ asked for a scope that would complete a working system for ordering, inventory, billing and sales reps. I read the board, the business goal, the newest log entries for those areas, the migration and route inventory on origin/main, and the open branches and worktrees, then wrote one scoping document: docs/plans/in-progress/2026-11-25-scope-ordering-inventory-billing-rep.md. It states what exists per domain, what is superseded by MJ's 2026-11-20 rep-scope ruling, what is genuinely absent, a MoSCoW table, a value and effort matrix, the v1 cut line with an effort range, a phase roadmap, and the decisions that stay with MJ. No code, migration, test, status board row or configuration was changed; no status was set. The plan is advisory and says so.

Findings that matter: origin/main at 8b85856 carries 60 migrations, 323 distinct app functions, 61 page routes, 66 database test files and 23 e2e specs, so the four domains are mostly built and the remaining work is integration, retirement of superseded rep flows, and verification. The local checkout is 137 commits behind origin/main and 6 ahead, with 41 worktrees and 61 local branches, so any estimate taken from the working tree is wrong. Several screens and functions that earlier plans called missing are already merged on main: close order, bank deposits, write-offs, goods in, restock estimate and the sheet upload page. Genuinely absent: Excel xlsx input, refunds, SMS receipts, the one-hour offline window, wired offline sync, and the rule for when a fully delivered order becomes closed. Retiring rep custody, delivery and cash at the database would make blockers B-49 and B-51 moot and remove B-48(b).

**Evidence:**
Commands and real results on 2026-11-25:
- git log and rev-list against origin/main: HEAD 8cf4782 is 6 ahead and 137 behind origin/main 8b85856.
- git worktree list: 41 worktrees. git branch: 61 local branches. gh pr list: open PRs 137, 149, 152, 153, 154.
- git ls-tree on origin/main: 60 files under supabase/migrations, 61 page.tsx routes, 66 *.test.ts files under supabase/tests, 23 e2e specs; 20,126 lines under supabase/migrations; 323 distinct app function names from git grep.
- pnpm lint: exit 0, 252 files checked, 35 warnings, 1 info.
- pnpm typecheck: exit 0, apps/web and packages/import both completed with no errors.
- Source reads behind the domain tables: 20261120070000_rep_order_notes_pending_salon.sql, 20261120020000_writeoff_checker_role.sql, 20261121010000_stock_receipt_restock_suggestions.sql, origin/main:supabase/migrations/20261122020000_operational_completion.sql, origin/main:apps/web/app/office/(shell)/products/upload/page.tsx, origin/main:apps/web/app/app/page.tsx, origin/main:apps/web/app/app/stock/page.tsx.
- Not run here: pnpm db:test, the Playwright suites, anything hosted, the contents of the 41 worktrees, and any read of the hosted Supabase projects. The db baseline is not established; B-64 records the same. The 4,595 pass and 12 fail figure quoted in the plan is attributed to the 2026-11-24 closure plan and marked unverified.
Commit: none for this entry; the plan file is untracked in the working tree on branch fix/roles-coverage-salon-refusal.

**Next / needs:** MJ decides the nine questions in section 9 of the plan, starting with the two that unblock everything: approve the retirement of rep custody, delivery and cash together with dropping the vault from the Phase 1 claim, and say whether offline sync is v1 or v1.1. Then slice 0.1 rebases onto origin/main and 0.2 establishes a real baseline. Until B-64 closes there is no green baseline and no build.

Security checklist (tick honestly):
[ ] RLS enabled+forced; policies + role×table tests added/updated (H-13) (n/a: docs only)
[ ] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) (n/a)
[ ] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) (n/a)
[ ] Audit trigger present; hash chain verifies (H-17) (n/a)
[ ] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) (no supplier or cost data quoted)
[ ] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20) (none)
[ ] Governance powers still owner-only + AAL2 (H-15) (no permission changed; the plan asks MJ before any is)
[ ] No control weakened, skipped or temporarily disabled (H-16) (none touched)
[ ] Docs match code; deviations logged (H-25) (no code changed; the plan records the tree's state and names what is unproven)
[ ] Tests actually run; real results recorded (H-23, H-24) (lint and typecheck run and recorded; db:test and e2e stated as not run)