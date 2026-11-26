# 2026-11-26 05:15 PKT · AutoClaw · AutoClaw runtime · docs/blocker-review-2026-11-26 · TASK

**Task:** — (blocker triage documentation only: docs/reports/2026-11-26-blocker-review.md and this entry; no code, migration, test, route, screen or configuration changed)

**What / why:** On 2026-11-26 MJ asked for a review of every open blocker row in section 14, to clear what can be cleared and to say plainly what cannot. That review was carried out by a session that ended on exhausted credits: it wrote the report into the primary worktree as an untracked file and stopped before committing it, so the work existed only on one machine. This branch publishes that report unchanged, plus this entry. Nothing in the report is presented here as newly verified; the three factual claims that could have moved since it was written were re-checked against GitHub and origin/main today, and they still hold (below). The report's own section 8 already states what it did not do, and that statement is unchanged.

**Evidence:**
- Branch and base: `git worktree add .worktrees/blocker-review-2026-11-26 -b docs/blocker-review-2026-11-26 origin/main`; base commit 0a5246e (the tip of origin/main).
- Report file: 12,851 bytes, copied byte-for-byte from the primary worktree with `Copy-Item`; its content was not edited.
- Open pull requests, re-checked: `gh pr list --state open` returns exactly three, 157, 149 and 127. The report's claim that PR 153 was closed holds; its three remaining rows are the three still open.
- PR 157, re-checked: `gh pr checks 157` showed one FAILURE, office browser tests, and the failed job log (run 45718655321) reads `failed to bind host port 0.0.0.0:54322/tcp: address already in use`. That is a GitHub runner port collision, not a code or test failure, so the row stays "checks red for an environmental reason". The job was re-requested with `gh run rerun 45718655321 --failed` at 05:05 PKT and was IN_PROGRESS when this entry was written; this entry does not claim its result.
- PR 149, re-checked: `gh pr checks 149` shows migrations + RLS matrix FAILURE (job 139268546098, assertion at reverify9-attacks.test.ts:195 expecting 0 and getting 1) and `gh run view 45632329496` confirms it ran on head 32b090a. `git rev-list --count origin/feat/two-instance-flags-rebased..origin/main` returns 17, so the branch predates 17 main commits, which is consistent with a checker-version drift rather than a new defect. The report's classification (open, premise contradicted by the 2026-11-25 single-project decision) is unchanged.
- PR 127, re-checked: `gh pr checks 127` shows migrations + RLS and office browser both FAILURE; the migrations log fails with `TypeError: Cannot read properties of undefined (reading 'ESNext')` inside a generated probe. `git grep -n transpileModule origin/main` finds three test files that call `ts.transpileModule` (reverify3, reverify4, reverify5), so the bump removes an API those probes depend on. The report's "a major toolchain change needs its own slice" still holds.
- B-52 closure basis, re-checked: `git grep -l invoice_document origin/main -- supabase/migrations` ends with 20261105230000_audit_fixes.sql, which is therefore the newest file to define those functions; `payment_reversal` appears 32 times in it. A fresh database applies that file last, so the reversal filter it carries is the one in force.
- pnpm activity:check: see the result recorded in the continuation note below; the command is `node scripts/activity-log-check.mjs` over docs/ACTIVITY.md and docs/log/.
- Not run by this task: pnpm db:test, the Playwright suites, lint, typecheck, any hosted read or write. A separate session was running a full database baseline on this host while this entry was written, and this task did not add a competing database run.

**Next / needs:** MJ: the three pull-request decisions the report leaves open, which are his by section 10 and by the 2026-11-25 single-project decision, named in the continuation note below. This entry commits documentation only.

Security checklist (tick honestly):
[ ] RLS enabled+forced; policies + role×table tests added/updated (H-13) (n/a: documentation only)
[ ] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) (n/a: documentation only)
[ ] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) (n/a: documentation only)
[ ] Audit trigger present; hash chain verifies (H-17) (n/a: documentation only)
[ ] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) (the report and this entry name no supplier, cost or personal data; the only identifiers are a GitHub run and job number and a migration file name)
[ ] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20) (none; no key, token or connection string appears)
[ ] Governance powers still owner-only + AAL2 (H-15) (no permission described or changed)
[ ] No control weakened, skipped or temporarily disabled (H-16) (none touched; the report recommends no relaxation of any control)
[ ] Docs match code; deviations logged (H-25) (the report is a status document; each of its claims that could have drifted was re-checked above, and none is presented as verified where it was not read)
[ ] Tests actually run; real results recorded (H-23, H-24) (no test was run by this task and none is claimed; the check results quoted here are GitHub's own check runs, read through gh, and are attributed as such)

Continuation 2026-11-26 05:20 PKT

**What / why:** The report is committed unchanged; this note records only the state at commit time and what the next reader must not have to rediscover.

**Evidence:** Files in this branch: docs/reports/2026-11-26-blocker-review.md and this entry, nothing else. The report's own section 3 lists three pull requests, which matches the three open today; its section 6 names five items an agent could take without a decision, and its section 7 names 32 rows that are MJ's. This entry adds no new claim to either list.

**Next / needs:** MJ, three decisions in one batch: (1) merge PR 157 once its office browser rerun is green, since it closes B-52 and carries its ACTIVITY row and log entry; (2) PR 149, close it as superseded by the single-project decision of 2026-11-25, or rebase it and treat the two-instance flags as live scope; (3) PR 127, close the TypeScript 7 bump and open a slice for the three probe files that call `ts.transpileModule`, or fund that slice now. B-38 stays at its documented default (leave as is) until MJ approves the empty-bundle rule, because the row's owner of answer is MJ.
