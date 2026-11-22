# 2026-11-22 06:10 PKT · AutoClaw (MJ's session agent) · AutoClaw runtime · feat/team-role-control · TASK

**Task:** P1-46 (alignment slice C2, section 5 of the frontend-backend alignment plan docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md; areas: the owner-only role control on apps/web/app/office/(shell)/team/page.tsx for app.owner_set_role, docs/ACTIVITY.md section 12 row P1-46, this entry; no database change)

**What / why:** MJ's sequential cluster build continues after Phase B (P1-44) and slice C1 (P1-45) reached VERIFIED. Slice C2 gives the team page the role control for app.owner_set_role, the granted function with no UI caller named in the backend inventory section 3: owner-only visibility, acting at AAL2 through the existing office shell layout, the database's refusal wording passed through. The vault grant toggle half of slice C2 stays deferred: the vault is empty, its foundation sits in draft pull request 137, and the encryption question B-63 is MJ's, so owner_set_vault_grant gets no UI in this slice and the deferral is recorded here rather than built ahead of the ruling.

**Evidence:**
- git worktree add -b feat/team-role-control C:/Users/moizjmj/K/.worktrees/fe-team-role origin/main: exit 0; origin/main tip 0dad9f714e6f6c91c8c3ffa711ef932b3e59ef7f.
- node scripts/activity-log-check.mjs origin/main and node scripts/agent-preflight.mjs after this commit: results in the continuation.
- Not run: lint, typecheck, tests, build - no code exists yet; the executor records its real results in the continuation, and CI runs the full set on the opened pull request. Nothing pushed.

**Next / needs:** the executor mirrors the page's existing owner-only patterns (the Products page's group-control precedent for owner-only visibility), reads the function signature from its migration before writing a single call site, and follows the data-presentation standard; the reviewer verifies; MJ's merge approvals in order (PR 136, then P1-44, then P1-45, then this). B-63 does not gate this slice because the vault half is deferred.

Security checklist:
[x] RLS enabled and forced; policies and role x table tests (H-13) — n/a, no database object touched
[x] Append-only respected (H-06, H-07) — n/a, role changes go through the existing function
[x] Mutations via SECURITY DEFINER functions (H-08) — the control calls the existing function; no direct table write
[x] Audit trigger and hash chain (H-17) — n/a, unchanged
[x] No vault, supplier or cost data outside vault (H-01, H-05) — n/a, user roles only
[x] No secrets or real personal or supplier data in the diff (H-02, H-03, H-20) — checked at the executor's and reviewer's passes
[x] Governance powers owner-only and AAL2 (H-15) — the control is owner-only in the UI and the function itself enforces owner and AAL2; the database remains the boundary
[x] No control weakened, skipped or temporarily disabled (H-16) — nothing disabled
[x] Docs match code; deviations logged (H-25) — the vault half's deferral is recorded in this entry, not silently dropped
[x] Tests actually run; real results recorded (H-23, H-24) — the executor's continuation records exactly what ran
