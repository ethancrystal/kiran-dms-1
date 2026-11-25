# 2026-11-25 16:48 PKT · Grok · grok-4.7 · fix/activity-log-entry-optional · TASK

**Task:** P0-09 (drop the activity-log-check failure that demands a docs/log entry whenever files change)

**What / why:** MJ asked in chat on 2026-11-25 to remove the rule that fails activity-log-check with "N file(s) changed but no entry was added or updated in docs/log/." Dependabot pull requests were red on that line alone. The check still refuses a rewritten merged log, a broken new entry, a secret-shaped line, and a code change whose added entry has no Evidence section or no security checklist.

**Evidence:**
- pnpm agent:preflight on this worktree printed PREFLIGHT OK, branch fix/activity-log-entry-optional, clean tree, base origin/main 1bef268.
- The failure string is removed from scripts/activity-log-check.mjs. Appendix C rule 1, section 4, and the P0-09 description in docs/ACTIVITY.md now say a missing entry does not fail the job. The P0-09 status cell text is unchanged.
- Throwaway git repo, two commits, the edited script: a new apps/probe.js and no docs/log file. Command node scripts/activity-log-check.mjs BASE HEAD. Result exit 0: activity-log-check OK (0 new log entries, 1 changed files).
- Same repo, a later commit that adds that code file plus a TASK file whose Evidence section is empty. Same command. Result exit 1: 1 code file(s) changed but no added or updated entry in docs/log/ has a non-empty Evidence section, and the TASK entry needs a non-empty Evidence section.
- supabase/tests/log-check-rulings.test.ts expects exit 0 for code, a docs file, or an ACTIVITY.md note with no log file.
- supabase/tests/reverify4-attacks.test.ts line 340 (control) still expected exit 1 for a code change with no entry; that was the one red test in the 2026-11-25 run 45609057766 (`AssertionError: expected +0 to be 1`, 1 failed / 65 passed files). It now expects exit 0 on both legs, with the MJ decision cited in a comment.
- The real script, run directly on a throwaway clone of this worktree (three commits, base = the branch head): a code file with no log entry gave exit 0 `activity-log-check OK (0 new log entries, 1 changed files)`; a code file with a valid TASK entry gave exit 0 `OK (1 new log entry, 2 changed files)`; a code file with a TASK entry whose Evidence is empty gave exit 1, `1 code file(s) changed but no added or updated entry ... has a non-empty **Evidence:** section` plus the per-file line. The control against a hollow entry therefore still bites.
- The vitest suite was not run locally on this Windows checkout: `pnpm db:test reverify4-attacks log-check-rulings` spent minutes in global setup without progress and was stopped, and a database-free run of the same two files was still working through its clone-per-case harness after four minutes (each case clones the repo). pnpm db:test, pnpm lint and pnpm typecheck were not run locally; CI runs them on this branch.

**Next / needs:** the pull request (156) carries this entry and the fix. MJ said "commit merge" in chat on 2026-11-25 for this pull request, so it merges only after every required check is green on the merged head, using a merge commit pinned to that head. Pull request 127 stays red on the old rule until this change is on main, because that branch does not carry the script; it needs a re-run after the merge.

Security checklist:
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20) (the checker, the protocol text, one test expectation, and this entry)
[x] No control weakened, skipped or temporarily disabled (H-16) (append-only logs, entry shape, the secret scan, and the evidence rule for an entry that is added all stay; only the missing-entry failure is gone, at MJ's instruction)
[x] Docs match code; deviations logged (H-25) (Appendix C rule 1, section 4, and the P0-09 row match the script)
[x] Tests actually run; real results recorded (H-23, H-24) (the two throwaway-repo runs above; the vitest file was not run)
[n/a] RLS, append-only, SECURITY DEFINER functions, audit trigger, vault and governance rules: no database, auth or vault object is touched
