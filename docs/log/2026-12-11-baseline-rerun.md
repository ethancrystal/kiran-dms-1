# 2026-12-11 01:20 PKT · Copilot · Auto-selected model · fix/office-role-device-guard-2026-12-08 · TASK

**Task:** Wave 3 baseline rerun on this checkout (HEAD `7697dd2`), after the 2026-12-08 wave3 log recorded a run on a different mirror checkout (`39caec7`).
**Status:** BASELINE ESTABLISHED — not a phase-completion claim.
**What / why:** Confirm the recorded totals reproduce on this branch and worktree, with the current uncommitted evidence files preserved.
**Baseline:** Branch `fix/office-role-device-guard-2026-12-08`; HEAD `7697dd2`. Worktree had 7 pre-existing changes (6 modified artifact PNGs, one merged-log mode change, one untracked wave3 log); all preserved, none edited.
**Results (real runs):**
- `pnpm agent:preflight` → `PREFLIGHT OK` (7 changes listed, none discarded).
- `pnpm typecheck` → pass (shared, import, web, test projects).
- `pnpm lint` → exit 0; 93 warnings / 6 infos, all pre-existing (`reverify9-attacks.test.ts:203` and neighbours).
- `pnpm activity:check` → OK (1 new log entry, 7 changed files).
- `pnpm -C apps/web test` → 17/17 files, 116/116 tests pass, EXIT 0.
- `pnpm db:test` → `2 failed | 84 passed (86)`; `2 failed | 5989 passed | 6 expected fail | 10 todo (6007)`; duration 4714.89s; started 23:55:27.
**The two failures (unchanged, both P0-09 activity-log-check, both reproduce isolated per the 2026-12-08 log):**
- `reverify10-attacks.test.ts:259` — `AssertionError: expected 1 to be +0` (synthetic P1-01 citation returns status 1 where 0 expected).
- `reverify5-attacks.test.ts:345` — `Error: edit anchor missing: docs 04, 06 | VERIFIED (L-0116) | C-001 |` (stale board-row fixture; the anchor exists only in that test's own fixture at line 443).
These are fixture/status issues, not application regressions. Per H-23, no test was edited or loosened; this needs a logged P0-09 owner decision.
**E2E:** not rerun here. The 2026-12-08 record shows 129 passed / 4 failed, all `EADDRINUSE` on 54321, and the stack seed blocked by an existing owner — environmental.
**Security:** no production writes or DDL; local synthetic fixtures only; no secrets recorded.
**Evidence:** `/tmp/dbtest-20261210.log` and `/tmp/webtest-20261210.log` in WSL Ubuntu.