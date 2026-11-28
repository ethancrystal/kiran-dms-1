# 2026-11-28 02:40 PKT · AutoClaw · claude-sonnet-4.5 · fix/outbox-tried-assertion · TASK

**Task:** Restore `apps/web/lib/outbox/types.ts` on the preserve branch (PR 167) to the origin/main version. The `OutboxFn` allowlist edit that dropped `rep_submit_delivery` and `rep_attach_signature` and added the three route functions lives on the correct carrier, thread 1's branch `fix/p1-09-outbox-remaining-writes`; keeping it on the preserve branch broke the e2e specs that still use the retired names.

**What / why:** CI on head 76f2481 failed four gates: typecheck (9 TS2322/TS2367 errors in e2e/outbox-drain.spec.ts and e2e/outbox-queue.spec.ts referencing the retired function names), which also stopped the Playwright webServer, so the rep PWA and office browser jobs failed, and the docker smoke job failed. Restoring types.ts to origin/main puts the allowlist back in sync with the e2e specs on this branch. No e2e spec, application caller, migration, policy, grant, trigger or threshold was changed.

**Evidence:** `git diff origin/main -- apps/web/lib/outbox/types.ts` is empty after the restore. Locally on this worktree: pnpm typecheck all four workspace projects Done (was 9 errors); pnpm lint 0 errors; pnpm activity:check OK (3 new log entries, 95 changed files). The branch's own `gh pr checks 167` results on head 76f2481 are the record of the four failures. Thread 1's branch was read-only verified to hold the new allowlist with its P1-09 wiring commits.

**Self-verification:** Builder's own check, not an independent review. Verified locally: typecheck, lint and activity:check pass after the restore; no test suite was run locally in this correction (the CI browser jobs will verify). Not claiming the browser or docker jobs green locally. Merge remains MJ-only.

Security checklist (tick honestly): no RLS policy, grant, revoke, trigger, threshold or MFA control touched; no test deleted, skipped or loosened; no secrets or real personal/supplier data in the diff.

**Next / needs:** push, then `gh pr checks 167 --watch`; merge is MJ's call (ACTIVITY section 10, H-19).