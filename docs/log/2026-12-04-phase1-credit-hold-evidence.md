# 2026-12-04 14:22 PKT · Copilot · Auto · ethancrystal-catalogue-seed-corrections · TASK
**Task:** P1-25 (ORD-02 and ORD-03 credit-hold release browser evidence)
**What / why:** The ACTIVITY board said credit-hold release had not been exercised in a browser. Source review found that `apps/web/e2e-stack/roles-coverage.spec.ts` already tests creating an installment order held for `plan_not_allowed`, releasing it from `/office/orders/[id]` with a reason, and checking the resulting status and `credit_override_by`. Updated the P1-25 board note to reference this evidence; did not duplicate the journey or change application code. P1-25 remains IN PROGRESS pending its independent check.
**Evidence:**
- `pnpm agent:preflight`: PREFLIGHT OK on `ethancrystal-catalogue-seed-corrections`.
- `pnpm db:test -- -t "the office releases a credit hold"`: 1 test passed; 6003 skipped.
- Reviewed `apps/web/e2e-stack/roles-coverage.spec.ts` lines 271 to 400; test asserts the order is held before release, UI success after release, and persisted `status = confirmed` with `credit_override_by = owner.id`.
- `gh run view 44963768769`: completed successfully at head `6e8a511e81f9bb1a0b5369eb7e12c30069eb5d35`; the `office browser tests (Playwright, local Supabase stack)` job completed successfully. `git show 6e8a511:apps/web/e2e-stack/roles-coverage.spec.ts` confirms the test was present at that tested commit.
- Local E2E stack was not run because Docker is unavailable on this host. No production access or operation occurred.
- `pnpm activity:check` is blocked by the preserved, pre-existing modification to merged log `docs/log/2026-11-24-frontend-robustness-audit.md`; validation of this committed revision will use the committed-range activity checker.
- No code, migration, security policy, or data changed. Five unrelated worktree changes remain untouched.
**Next / needs:** P1-25 still awaits an independent check. Continue the Phase 1 sequence with the remaining P1-12 guarded backup restore and rehearsal work; do not touch production.

Security checklist:
[x] RLS enabled and forced; policies and role tests (no database change)
[x] Append-only respected; no historical rows changed
[x] Mutations via SECURITY DEFINER function (no mutation added)
[x] Audit trigger and hash chain unchanged
[x] No vault, supplier, or cost data in the change
[x] No secrets, real personal data, or real supplier data in the change
[x] Governance powers unchanged
[x] No control weakened or skipped
[x] Docs match code; stale status-board note corrected
[x] Tests and CI evidence recorded; local E2E limitation stated
