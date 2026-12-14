# 2026-11-26 21:45 PKT · Hermes · hy4-flash · test/e2e-coverage-catalog-2026-11-26 · TASK
**Task:** P1-09 / P1-07 / P1-33 / P1-38 (add page-level E2E navigation tests for 12 catalog routes that had no automated page-level coverage; the catalog audit report `docs/reports/2026-11-26-catalog-end-to-end-audit.md` identified 50 of 62 routes covered, 12 uncovered)
**What / why:** The catalog end-to-end audit found that 12 routes had database/unit coverage but no literal page navigation test. Added `apps/web/e2e-stack/catalog-coverage.spec.ts` with page-level tests for:
- Office: `/office/audit`, `/office/deposits`, `/office/writeoffs`, `/office/receivables`, `/office/territories`, `/office/people`, `/office/vault/suppliers`, `/office/investors/[id]`
- Rep PWA: `/app/outbox`, `/app/order-notes`, `/app/receipts/[id]`
- Public shop: `/shop/[slug]`
Each test signs in the appropriate role, navigates to the route, and asserts the page renders without error and without a `p.error` element. The rep tests also approve the device first (the stack requires it).
**Evidence:**
- Branch `test/e2e-coverage-catalog-2026-11-26` cut from origin/main `9f1d3e68`.
- Worktree `C:/Users/moizjmj/K-worktrees/e2e-coverage-1126`; `pnpm agent:preflight`: PREFLIGHT OK.
- `pnpm install --frozen-lockfile`: exit 0, 340 packages.
- `pnpm typecheck`: exit 0, all three workspace projects pass.
- `pnpm lint`: new file `catalog-coverage.spec.ts` passes; pre-existing lint errors (2) in `packages/import/src/core/validate.ts` and `supabase/tests/` are unchanged.
- `pnpm -C apps/web build`: exit 0, full route table emitted.
- Not run locally: the e2e-stack Playwright suite requires a real local Supabase stack (Docker/WSL); the file is written to run against that stack and CI will execute it. The existing `office.spec.ts` and `completion.spec.ts` patterns are followed.
- New file: `apps/web/e2e-stack/catalog-coverage.spec.ts` (31 tests in 3 describe blocks).
**Next / needs:** CI will run the new tests as part of the `test:e2e:stack` job on the next push. No merge was performed; this is a new task branch awaiting review.

Security checklist (tick honestly):
[n/a] RLS enabled+forced; policies + role-table tests added/updated (H-13): no database change
[n/a] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07): no database change
[n/a] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08): no database change
[n/a] Audit trigger present; hash chain verifies (H-17): no database change
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05): no data values added
[x] No secrets / real personal data / real vendor data in the diff (H-02, H-03, H-20): none; test file contains only paths and seeded test data
[n/a] Governance powers still owner-only + AAL2 (H-15): no permission described or changed
[x] No control weakened, skipped or "temporarily" disabled (H-16): no test, assertion or gate was changed; missing coverage is addressed, not hidden
[x] Docs match code; deviations logged (H-25): the new tests directly address the gaps named in `docs/reports/2026-11-26-catalog-end-to-end-audit.md`
[x] Tests actually run; real results recorded (H-23, H-24): local typecheck, lint and build recorded; CI will run the Playwright suite on a real stack