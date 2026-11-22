# 2026-11-22 05:44 PKT · AutoClaw (MJ's session agent) · AutoClaw runtime · feat/office-goods-in-restock-ui · TASK

**Task:** P1-45 (alignment slice C1, section 5 of the frontend-backend alignment plan docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md; areas: panels on apps/web/app/office/(shell)/stock/page.tsx for the two functions app.office_receive_stock and app.office_restock_suggestions, docs/ACTIVITY.md section 12 row P1-45, this entry; no database change)

**What / why:** MJ's sequential cluster build continues after Phase B reached VERIFIED. Slice C1 gives screens to the two granted business functions that have no UI caller: office_receive_stock (the warehouse goods-in path built in migration 20261121010000 with 7 passing db tests, single-use batch, replay reported) and office_restock_suggestions (the weekly INV-07 estimate, cover days default 14 under assumption A-26, worded as an estimate and never stored). Claim created on MJ's standing start order before the Phase B pull request merges; this pull request opens after PR 136 lands; when the P1-44 matrix pull request has merged, this pull request flips its affected docs/coverage/matrix.yaml rows in the same PR (frontend gains the stock page path; status moves with this entry as evidence).

**Evidence:**
- git worktree add -b feat/office-goods-in-restock-ui C:/Users/moizjmj/K/.worktrees/fe-goodsin origin/main: exit 0; origin/main tip 0dad9f714e6f6c91c8c3ffa711ef932b3e59ef7f.
- node scripts/activity-log-check.mjs origin/main and node scripts/agent-preflight.mjs after this commit: results in the continuation.
- Not run: lint, typecheck, tests, build — no code exists yet; the executor records its real results in the continuation, and CI runs the full set on the opened pull request. Nothing pushed.

**Next / needs:** the executor builds the two panels on the existing stock page following the frontend-structure plan's screen rules and the alignment plan's data-presentation standard (five states, provenance lines, no browser arithmetic, the database's refusal wording); the reviewer verifies; MJ's merge approvals in order (PR 136, then P1-44, then this). Rulings B-63 and Excel versus CSV do not gate this slice.

Security checklist:
[x] RLS enabled and forced; policies and role x table tests (H-13) — n/a, no database object touched; reads and writes go through the existing security definer functions
[x] Append-only respected (H-06, H-07) — the receipt path inserts movements only; no update or delete UI
[x] Mutations via SECURITY DEFINER functions (H-08) — the panel calls the existing function; no direct table write
[x] Audit trigger and hash chain (H-17) — n/a, unchanged
[x] No vault, supplier or cost data outside vault (H-01, H-05) — stock quantities and SKU names only
[x] No secrets or real personal or supplier data in the diff (H-02, H-03, H-20) — checked at the executor's and reviewer's passes
[x] Governance powers owner-only and AAL2 (H-15) — the page already sits behind the office AAL2 layout; no permission change
[x] No control weakened, skipped or temporarily disabled (H-16) — nothing disabled
[x] Docs match code; deviations logged (H-25) — the plan's slice definition is followed; deviations would be logged here
[x] Tests actually run; real results recorded (H-23, H-24) — the executor's continuation records exactly what ran
