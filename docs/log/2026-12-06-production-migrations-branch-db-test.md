# 2026-12-06 02:32 PKT · Developer · Auto · chore/production-migrations-2026-12-04 · TASK
**Task:** — (publish MJ's unpushed WSL branch as a draft pull request; prove the RLS and database suite finishes locally)
**What / why:** MJ's working copy held two commits never pushed (bcfa4b5, the 27-product seed made target-less on conflict so it applies on the versioned storage schema already used in production; 24d3779, the notification cron calls its RPCs in the app schema). Main 8cf02b5 was merged in with no conflicts and no code change. The two Dec 4 entries from that branch got only format fixes so the log check passes: the header now carries the PKT time from each commit and the branch, and "Evidence (commands and real results)" became the standard Evidence label. Their content is unchanged.
**Evidence:** Merge commit on top of 24d3779 and 8cf02b5. pnpm install --frozen-lockfile OK; pnpm typecheck OK; pnpm lint OK; pnpm service-role:scan OK. pnpm db:test on embedded local Postgres finished: Test Files 85 passed (85); Tests 5988 passed, 6 expected fail, 10 todo (6004); 421 s. For comparison, main 8cf02b5 gave the same counts. node scripts/activity-log-check.mjs origin/main HEAD OK. Not run: browser tests (main is red on owner-manager.spec.ts:921, fixed in pull request 182, and on office.spec.ts:991 and roles-coverage.spec.ts:510). No Supabase project was touched.
**Next / needs:** Code Reviewer and Optimizer review. The seed migration file was edited after it was applied; that edit matches what production received on 2026-12-04, so no database apply is needed (Code Deployer to confirm in the release plan). The notification cron still fails with permission denied for schema app under a session-less client; API Bot owns that fix on a branch from this one. No merge without MJ naming this pull request.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies + role×table tests added/updated (H-13) (unchanged; full suite passed)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) (unchanged)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) (unchanged)
[x] Audit trigger present; hash chain verifies (H-17) (unchanged)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15) (unchanged)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
[x] Docs match code; deviations logged (H-25)
[x] Tests actually run; real results recorded (H-23, H-24)
