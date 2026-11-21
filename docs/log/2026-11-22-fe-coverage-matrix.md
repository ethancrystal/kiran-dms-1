# 2026-11-22 04:47 PKT · AutoClaw (MJ's session agent) · AutoClaw runtime · feat/coverage-matrix · TASK

**Task:** P1-44 (Phase B, section 4 of the frontend-backend alignment plan docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md; areas: docs/coverage/matrix.yaml, docs/coverage/COVERAGE.md, docs/coverage/population-source.md, scripts/coverage/, one step in the agent-policy-files job of .github/workflows/agent-compliance.yml, .gitignore coverage pattern, docs/ACTIVITY.md section 12 row P1-44, this entry)

**What / why:** MJ ordered in chat: start the whole alignment build with a cluster of agents, executed sequentially, one slice at a time in dependency order. Phase B goes first because every later slice updates its matrix rows in the same pull request. Claim created on that explicit start order before PR 136 and PR 134 merge: the branch is cut from origin/main at 0dad9f7; the pull request will be opened later and stays merge-gated until PR 136 lands, because every pull request inherits the office browser check that is red on main until then. The evidence set under docs/coverage/evidence/ arrives with PR 134, so this branch duplicates none of those files. The gitignore pattern coverage/ is root-anchored to /coverage/ here, the same single-line change PR 134 makes, so docs/coverage/ is trackable on this branch before 134 lands. The checker and renderer are dependency-free node with a strict parser over the emitted subset format: no new dependency, no lockfile churn, and one step added to the existing agent-policy-files job instead of a new required check, which would need a branch-protection change that is MJ-only.

**Evidence:**
- git worktree add -b feat/coverage-matrix C:/Users/moizjmj/K/.worktrees/fe-coverage origin/main: exit 0; origin/main tip 0dad9f714e6f6c91c8c3ffa711ef932b3e59ef7f (Merge pull request 130 from ethancrystal/fix/roles-coverage-salon-refusal).
- Gate state at claim time: PR 136 head 8417159 office browser job failed (run 44961951759, 8 of 9 checks green); PR 134 open at c1c6b04; no P1-4x rows exist on origin/main, P1-40 sits on PR 134, P1-42 on PR 136, P1-43 on PR 135, so P1-44 is the next free id.
- node scripts/agent-preflight.mjs from the repository root and node scripts/activity-log-check.mjs origin/main with cwd .worktrees/fe-coverage: results recorded in the continuation after this entry is committed.
- Not run: lint, typecheck, unit tests, database tests, build — this commit adds a log entry and one gitignore line; the cluster children run the checker they build, and CI runs the full set on the opened pull request. Nothing pushed; no pull request opened yet (gate: PR 136).

**Next / needs:** sequential cluster run on this branch: the researcher extracts the Phase 1 requirement universe into docs/coverage/population-source.md; the executor builds matrix.yaml, scripts/coverage/check.mjs and render.mjs, the agent-compliance step, the section 12 row and the evidence; the reviewer verifies with break-tests and spot-checks. MJ: merge approval for PR 136, then for this pull request; rulings B-63 (vault encryption) and Excel versus CSV stay open and gate other slices, not this one.

Security checklist:
[x] RLS enabled and forced; policies and role x table tests added or updated (H-13) — n/a, no database object touched
[x] Append-only respected; UPDATE and DELETE denied for all app roles (H-06, H-07) — n/a, no table touched
[x] Mutations via SECURITY DEFINER functions, pinned search_path, idempotent (H-08) — n/a
[x] Audit trigger present; hash chain verifies (H-17) — n/a
[x] No vault, supplier or cost data outside vault; leakage tests pass (H-01, H-05) — n/a; matrix rows name schema objects, routes and tests only
[x] No secrets, real personal data or real supplier data in the diff (H-02, H-03, H-20) — the diff is one log entry and one gitignore line
[x] Governance powers still owner-only and AAL2 (H-15) — n/a, no permission changed
[x] No control weakened, skipped or temporarily disabled (H-16) — the agent-compliance job gains one step; no rule, path or test is excluded
[x] Docs match code; deviations logged (H-25) — the dependency-free subset-parser choice is recorded here and in the script header when built
[x] Tests actually run; real results recorded (H-23, H-24) — preflight and activity check results recorded in the continuation; the not-run list is explicit
