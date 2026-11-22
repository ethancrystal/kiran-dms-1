# 2026-11-22 07:55 PKT · AutoClaw (MJ's session agent) · AutoClaw runtime · feat/rep-area-cleanup · TASK

**Task:** P1-47 (alignment slice C3, section 5 of the frontend-backend alignment plan docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md; areas: retiring the bag, rep delivery and cash handover surfaces in apps/web/app/app with redirects, removing the money-handling section from the rep salon page, the affected rep PWA e2e journeys, docs/ACTIVITY.md section 12 row P1-47, this entry; no database change)

**What / why:** MJ's sequential cluster build continues after Phase B (P1-44), slice C1 (P1-45), slice C2 (P1-46) and the integration-plan adoption (PR 139). Slice C3 finishes the 2026-11-20 ruling in the rep area: the dashboard links are already hidden on main (docs/log/2026-11-20-hermes-rep-order-notes.md) but the bag, rep delivery and cash handover pages remain URL-reachable, and the rep salon page still carries money handling. The slice retires those surfaces behind redirects, keeps the rep's read-only and Order Notes surfaces untouched, keeps every database control intact (no migration, no function change), and leaves lib/outbox untouched - the offline wiring is P1-09 and slice C5's claim, not this one. Scope guard: /app/commission stays (the ruling removes money handling, not the rep's own commission view); check-in and out, route, notes, Order Notes, salons and the outbox page are untouched.

**Evidence:**
- git worktree add -b feat/rep-area-cleanup C:/Users/moizjmj/K/.worktrees/rep-cleanup origin/main: exit 0; origin/main tip 0dad9f714e6f6c91c8c3ffa711ef932b3e59ef7f.
- node scripts/activity-log-check.mjs origin/main and node scripts/agent-preflight.mjs after this commit: results in the continuation.
- Not run: lint, typecheck, tests, build - no code exists yet; the executor records its real results in the continuation, and CI runs the full set on the opened pull request. Nothing pushed.

**Next / needs:** the executor reads the ruling and the affected pages first, retires the routes with redirects, updates the affected rep PWA journeys to assert the new behaviour (never deleting or skipping a test - the behaviour changed, the tests follow), runs install, typecheck, lint and build, and records everything; the reviewer verifies; the matrix rows are re-pointed after the P1-44 matrix pull request merges; MJ's merge approvals in order (PR 136, then 134, then 139, then the feature PRs).

Security checklist:
[x] RLS enabled and forced; policies and role x table tests (H-13) - n/a, no database object touched
[x] Append-only respected (H-06, H-07) - n/a, no write path changed
[x] Mutations via SECURITY DEFINER functions (H-08) - n/a, no rpc surface added or removed
[x] Audit trigger and hash chain (H-17) - n/a
[x] No vault, supplier or cost data outside vault (H-01, H-05) - n/a
[x] No secrets or real personal or supplier data in the diff (H-02, H-03, H-20) - checked at the executor's and reviewer's passes
[x] Governance powers owner-only and AAL2 (H-15) - the database keeps every control; only rep-facing UI is retired
[x] No control weakened, skipped or temporarily disabled (H-16) - the retired pages call no function after this change; nothing is bypassed
[x] Docs match code; deviations logged (H-25) - the ruling is already recorded; this entry records the UI completion of it
[x] Tests actually run; real results recorded (H-23, H-24) - the executor's continuation records exactly what ran and what did not
