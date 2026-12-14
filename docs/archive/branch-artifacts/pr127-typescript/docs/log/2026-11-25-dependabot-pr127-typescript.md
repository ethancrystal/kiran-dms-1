# 2026-11-25 16:41 PKT · Grok · grok-4.7 · dependabot pull request 127 · TASK

**Task:** - (dependency housekeeping: Dependabot pull request 127, typescript 5.9.3 to 7.0.2; areas: package.json, apps/web/package.json, packages/import/package.json, packages/shared/package.json, pnpm-lock.yaml, docs/log)

**What / why:** Dependabot opened pull request 127 bumping the typescript dev dependency from 5.9.3 to 7.0.2 in the four workspace package files, with the lockfile regenerated. A bot cannot write the log entry that the required activity-log-check demands for every code change. This entry is that record. It does not adopt the major bump as proven.

**Evidence:**
- Pull request 127 head 4174e07aff680d3182422182df736e8f6af3a82f, base at the failing run b3e59a27726c191a3a9a61c309debc473208210a. git diff --stat of that range is five files: package.json, apps/web/package.json, packages/import/package.json, packages/shared/package.json, and pnpm-lock.yaml (242 insertions, 35 deletions). Each package.json typescript field reads ^7.0.2 on that head. origin/main 1bef2681150ea3e38eb0b6f4ea4da35521e3d433 still reads ^5.9.3.
- The failing command, quoted from the run, was node scripts/activity-log-check.mjs b3e59a27726c191a3a9a61c309debc473208210a HEAD, and the only failure line was "5 file(s) changed but no entry was added or updated in docs/log/." (run 45105570289, job 139169439868). This file is the entry that command requires.
- Same head, gh pr checks 127: lint + format pass, typecheck + service-role scan pass, secret scan pass, rep PWA browser tests pass, dependency advisories pass, docker image build + smoke run pass, agent-policy-files pass. migrations + RLS matrix failed in pnpm db:test with TypeError: Cannot read properties of undefined (reading 'ESNext') and ELIFECYCLE exit code 1 (job 139169436377). office browser tests failed with expect(locator).toBeVisible() failed and element(s) not found, 1 failed (job 139169441304). Those two failures are not fixed here.
- pnpm agent:preflight on this worktree, before this file, printed PREFLIGHT OK and a clean tree.
- gh pr view 127: mergeable MERGEABLE, mergeStateStatus BLOCKED, head still 4174e07. git merge-tree against origin/main printed a tree id and no conflicted paths.
- Not run locally on this head: pnpm typecheck, pnpm lint, pnpm db:test. The typecheck job above is the CI result for the bump; the database suite did not pass.

**Next / needs:** CI re-runs on the head this entry creates. activity-log-check is the check this file addresses. The TypeScript 7 bump still needs a passing migrations + RLS matrix job before anyone treats it as safe, and the office browser failure on the previous head is still open. Merge waits for MJ's word on this pull request and for the required checks on the final head.

Security checklist:
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20) (a typescript devDependency bump, its lockfile, and this entry)
[x] No control weakened, skipped or temporarily disabled (H-16) (the checker script and every required job still run; this entry adds the missing log file only)
[x] Docs match code; deviations logged (H-25) (this entry documents the bump and the two failing jobs)
[x] Tests actually run; real results recorded (H-23, H-24) (CI results above; local suite not run, and the database job failed)
[n/a] RLS, append-only, SECURITY DEFINER functions, audit trigger, vault and governance rules: no database, auth or vault object is touched