# 2026-11-14 23:30 PKT · Claude · Fable 5.2 · branch claude/p1-08-control-layer-plan · TASK
**Task:** P1-08 (CTL-06, CTL-11, CTL-15, CTL-16, SEC-06, SEC-08; areas: docs/plans only, documentation only)
**What / why:** MJ asked in chat on 2026-11-14 to pick up and complete what the Antigravity swarm had started. The swarm had three author lanes (P1-08, P1-09, P1-12) and stopped on a quota error before writing anything: its three worktrees and branches hold no commit and no uncommitted file. Its P1-08 lane pointed at the one-line outline in docs/plans/will-be-implemented/2026-11-06-not-yet-planned.md, so P1-08 had no step-level plan to build from, and part of it waits on B-39. This pull request adds that plan, docs/plans/will-be-implemented/2026-11-14-p1-08-control-layer.md: ten tasks in eight pull requests (the approval registry control.approval_use with adjustment and discount moved onto it behaviour-preserving, as D-25 allows; the bank-detail lock; offboarding in one transaction and one screen; the balance-confirmation sample; a stamped and logged office export; the daily owner digest; records). It was drafted by one agent and then corrected by a second, read-only critic agent that checked every cited table, function and requirement text against origin/main; the critic's changes are listed at the end of the plan with their sources. The plan carries ten open questions for MJ, each with a default, and separates what can be built today from what waits on MJ (the checker-level floor of Task 2 part b, and the B-39 points). docs/plans/README.md gets one row. No code, migration, test, workflow, policy, board row or blocker changed. Board row P1-08 stays NOT STARTED.
**Evidence:** Base origin/main 727ebb3. The two agents read with git show, git grep and git ls-tree only; neither ran a test or a build, and neither wrote to the repository (the plan text was returned to this session and saved by it). I read the plan's headings, its open questions and its PR split before committing it; I did not re-check each of its citations myself. pnpm activity:check origin/main HEAD: result in the addendum below. Not run: any test, build or migration (nothing executable changed). Not verified: every command, file name for a new file and timing in the plan is unproven until a builder runs it; Task 3 starts with a spike for that reason.
**Next / needs:** MJ reads the plan and answers its ten open questions (the class B ones block their steps). Task 1 (PR A, the registry) needs no answer beyond open question 3, whose default is D-25 as decided, and can be built next; the approval framework is an always-conflicts area (section 3), so it is built alone. MJ's OK is needed before this pull request is pushed or merged.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies + role×table tests added/updated (H-13) (n/a: documentation only)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) (n/a)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) (n/a)
[x] Audit trigger present; hash chain verifies (H-17) (n/a)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) (n/a)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15) (unchanged; the plan keeps them owner-only)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
[x] Docs match code; deviations logged (H-25) (a plan only)
[x] Tests actually run; real results recorded (H-23, H-24) (none run; said so above)

Addendum 2026-11-14 23:40 PKT, same task:
**Evidence:** pnpm activity:check origin/main HEAD on the plan commit: activity-log-check OK (1 new log entry, 3 changed files).