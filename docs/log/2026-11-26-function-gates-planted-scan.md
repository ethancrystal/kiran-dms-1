# 2026-11-26 06:55 PKT · AutoClaw · AutoClaw runtime · fix/function-gates-planted-scan · TASK

**Task:** — (test harness only, one file: supabase/tests/function-gates.test.ts; B-64, H-23, H-24). No migration, application code, policy, route or screen changed.

**What / why:** The baseline on origin/main 0a5246e had exactly one red item out of 4,927 tests: a 30 s timeout in function-gates.test.ts. Re-running that file alone showed it passes, taking 22,120 ms against a 30,000 ms budget on a 2-vCPU host, so it fails whenever the machine is also running a second suite. The cause is cost, not correctness: the file's planted-function checks each ran the full catalog sweep, which evaluates the gate and marker regexes over every callable function (about 190 of them) and then keeps only the rows whose name contains zz_planted. That is 25 sweeps of the whole catalog to read one row each. The fix narrows the sweep, for those checks only, to functions whose name matches the planted prefix; the CODE, BARE, GATED and MARKED regexes and the row predicates are unchanged, and the callers already kept only those rows. No assertion, threshold or timeout was changed: the assertions still fail if a planted function is not reported.

**Evidence:**
- Baseline this fixes: .zwork/baseline/wsl-db-test-0a5246e.log, the full suite on 0a5246e in WSL, 67 test files, 66 passed and 1 failed; 1 failed, 4910 passed, 6 expected fail, 10 todo of 4927; function-gates.test.ts took 64410 ms and the failing check was "reports a function with no gate, and does not report one that calls each kind of gate" with TestTimeoutError at 30000 ms, line 517.
- Correction to an earlier reading of that log: the file .zwork/baseline/wsl-status-0a5246e.log records "db:test exit=0", but that is the exit status of the shell pipeline that captured the output, not of vitest. Vitest's own summary in the same run says 1 failed. The baseline was therefore red, not green, and this entry treats it as red.
- Unfixed, this host, single test with --reporter=verbose: "reports a function with no gate, and does not report one that calls each kind of gate" 15313 ms, 1 passed, 19 skipped.
- Fixed, same host, same command: the same test 912 ms, 1 passed, 19 skipped. Whole file with the fix: 20 passed of 20, duration 42.48 s.
- Type check: npx tsc -p supabase/tests/tsconfig.json --noEmit, exit 0.
- Lint and format: npx biome ci . exit 0, 320 files checked, no fixes applied, 64 warnings and 3 infos (all pre-existing in files this change does not touch).
- Diff: one file, 15 insertions and 3 deletions; the change is inventoryOf(only), INVENTORY_PLANTED, UNGATED_PLANTED and DEVICE_ONLY_PLANTED, plus the two planted helpers that now use them.
- Not run: the full 67-file suite (a separate session was running a full baseline on this host at the time, and a second database run would have been the collision the earlier log entry warned about), the Playwright suites, and anything hosted. The change is inside one test file, so the rest of the suite cannot be affected by it except through the file that changed, which was run in full.
- Commit: on branch fix/function-gates-planted-scan, cut from origin/main 0a5246e. Not pushed and no pull request opened: publishing was outside what this session was asked to do, so the branch waits for MJ.

**Next / needs:** MJ: approve pushing this branch and opening its pull request. CI's migrations job is the independent check of the same file, and it is the authority on whether the timing holds on a runner. Once it is green and merged, the local baseline on this host should go from 1 failed to 0, which is what B-64 asks for.

Security checklist (tick honestly):
[ ] RLS enabled+forced; policies + role×table tests added/updated (H-13) (n/a: no table, policy or role changed; the file that changed asserts that every callable function passes a gate, and it still does)
[ ] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) (n/a: no schema or data change)
[ ] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) (n/a: no function created or altered; the planted functions the test creates live in a transaction that is always rolled back)
[ ] Audit trigger present; hash chain verifies (H-17) (n/a: no table or trigger touched)
[ ] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) (no supplier, cost or personal data read, written or quoted)
[ ] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20) (none; the diff is one SQL predicate and four constant definitions)
[ ] Governance powers still owner-only + AAL2 (H-15) (no permission described or changed)
[ ] No control weakened, skipped or "temporarily" disabled (H-16) (no gate, RLS policy, approval or rate limit touched; the assertions that prove a planted function is reported are unchanged and still run 20 of 20)
[ ] Docs match code; deviations logged (H-25) (no documented behaviour changes; the file's own comment now explains the narrowed sweep so a later reader does not read it as a weaker check)
[ ] Tests actually run; real results recorded (H-23, H-24) (the timings above are from runs on this host today, quoted with the command that produced them; the full suite and the browser suites are stated as not run)

Continuation 2026-11-26 07:25 PKT

**What / why:** The bullet above that says "Not pushed and no pull request opened" was true when it was written and is superseded by this note. MJ approved publishing the branch, so it is pushed as fix/function-gates-planted-scan and open as PR 158. Nothing else in this entry changed, and the evidence it records was not re-run for this note.

**Evidence:** gh pr view 158 reports mergeStateStatus CLEAN on head 82ffc78; gh pr checks 158 reports every required check SUCCESS, including the migrations + RLS matrix job, which runs the full 67-file database suite on a real Supabase stack. That job is the independent check this entry said was still owed, and it passes with the narrowed sweep.

**Next / needs:** MJ merges PR 158 pinned to head 82ffc78. B-64 stays OPEN until the fix is on main and the local baseline is re-run and recorded against it.
