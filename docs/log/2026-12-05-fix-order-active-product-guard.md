# 2026-12-05 20:01 PKT · Manus · model not exposed · fix/order-active-product-guard · TASK
**Task:** P0-11 (INV-01, INV-13; ORD-01, ORD-11–14; canonical order builder and Office order path).
**What / why:** Restore the active-parent-product check in canonical `app.build_order` after the December 1 order-engine remediation left only the active-SKU check. An active SKU must not be orderable when its parent product is inactive. Preserve the canonical 12-argument function contract, existing Office controls, pricing, approvals, credit checks, audit behavior and idempotency. Added a database regression that deactivates the product while its SKU remains active, expects SQLSTATE `22023`, verifies zero order, line and approval writes, and restores the fixture in `finally`. P0-11 remains `IN PROGRESS`; no staging or production action is authorized or made.
**Evidence:**
- Repository `ethancrystal/kiran-dms`; branch `fix/order-active-product-guard`; base commit `8cf02b53a93411ca0c43591ff8a04686cda75fce`; worktree was clean at start. The earlier draft PR #178 was merged to main on 2026-12-03; no production or staging action followed.
- Checked remote branches and open PRs. No open order/product-guard claim overlapped this task; the current open PRs are #176, #175 and #174. The prior P0-11 branch is historical.
- Baseline `pnpm agent:preflight`: exit 0. Baseline `pnpm lint`: exit 0, Biome checked 422 files, no errors, 93 warnings and 6 infos. Baseline `pnpm typecheck`: exit 0. Baseline `pnpm db:test`: exit 0, 85 files passed, 5,988 passed tests, 6 expected failures and 10 TODOs; RLS matrix 4,243 checks; duration 715.98 seconds. Baseline `pnpm -r --if-present test`: exit 0, import package 59 passed and 5 expected failures; web 116 passed.
- Post-change focused `pnpm exec vitest run --config supabase/tests/vitest.config.ts -t "active SKU under an inactive product"`: exit 0; 1 test file passed and 84 were skipped; 1 test passed and 6,004 were skipped; duration 3.30 seconds. This directly ran the new Office-order regression, including the before/after approval-count assertion, against the embedded PostgreSQL test setup.
- Final full `pnpm db:test`: exit 0; 85 files passed, 5,989 tests passed, 6 expected failures and 10 TODOs; RLS matrix 4,243 checks; duration 712.83 seconds.
- Post-change `pnpm -r --if-present test`: exit 0; import package 59 passed and 5 expected failures; web package 17 files and 116 tests passed. Post-change `pnpm typecheck` and `pnpm lint`: exit 0; Biome checked 422 files, no errors, 93 warnings and 6 infos. `git diff --check`: exit 0.
- Post-change `pnpm agent:preflight`: exit 0. `node scripts/activity-log-check.mjs HEAD`: exit 0 before this final evidence update. The default `pnpm activity:check` failed before a feature commit because it fell back to the root commit and treated the frozen archive as new; rerun after the first feature commit.
- Latest completed base-branch CI run 47307538856 on `8cf02b53a93411ca0c43591ff8a04686cda75fce`: migration/RLS, lint, typecheck, activity-log, secret, dependency and Docker jobs passed; Rep PWA Playwright and Office Playwright jobs failed. Agent-compliance run 47307539217 passed. This is base-branch evidence only; this feature branch has not yet run CI.
- No local browser E2E, hosted database, staging or production was used. No PR has been opened for this branch yet.

Security checklist:
- [x] RLS enabled and forced; policies and role matrix unchanged; the full 4,243-check RLS matrix passed.
- [x] Append-only respected; no ledger permissions or append-only mutation behavior changed; the new negative test verifies no partial order artifacts.
- [x] Mutation remains behind the existing `SECURITY DEFINER` function with pinned `search_path`, idempotency and unchanged authorization boundary.
- [x] Audit triggers and hash chain behavior unchanged; the full database suite passed.
- [x] No vault, supplier or cost data added or exposed.
- [x] No secrets, real personal data or supplier data in the diff; test fixtures are synthetic.
- [x] Governance powers remain owner-only and AAL2; no permissions broadened.
- [x] No control weakened, bypassed or disabled.
- [x] Board and task log trace the active-catalogue requirement and current branch; no business-rule deviation.
- [x] Tests actually ran; exact commands and results are recorded above.

**Next / needs:** Review the complete diff; commit the coherent change on `fix/order-active-product-guard`; rerun default activity check and preflight; push and open a draft PR if those gates pass; inspect the new branch's exact CI results and update this entry. Keep P0-11 `IN PROGRESS` until branch CI and review gates are resolved. Do not merge or deploy without MJ's explicit approval for that exact action.


**Progress update — 2026-12-05 20:38 PKT:**
- Implementation commit: `64eab6c3f46af37e47ff1988fa7d7deaa5ccb867` (`fix(orders): reject inactive parent products`). `git status --short --branch` was clean after the commit; `git diff HEAD --check` passed.
- After the first feature commit, `pnpm activity:check` passed: `activity-log-check OK (1 new log entry, 4 changed files)`. `pnpm agent:preflight` passed on `fix/order-active-product-guard`, reporting a clean worktree and `PREFLIGHT OK`.
- Pushed `fix/order-active-product-guard` to `origin`; opened draft PR #181: https://github.com/ethancrystal/kiran-dms/pull/181. PR head at the time of CI was exactly `64eab6c3f46af37e47ff1988fa7d7deaa5ccb867`.
- Exact-head CI run 47535561648 completed with failure. Passed jobs: activity-log-check, secret scan, Docker image build/smoke, migrations + RLS matrix, typecheck + service-role scan, lint/format, dependency advisories. Failed jobs: Rep PWA Playwright and Office Playwright. Separate agent-compliance run 47535561680 passed (`agent-policy-files`).
- Compared the branch failures with base CI run 47307538856. The Rep PWA job has the same `owner-manager.spec.ts` Goods-In notice assertion failure on both heads (the expected “Goods in recorded...” text is absent after 5 seconds). The Office job lists the same `office.spec.ts` P1-19 product/order test and `roles-coverage.spec.ts` test on both heads; the base P1-19 failure times out waiting for the product picture, and the branch roles-coverage failure times out waiting for “waiting for your manager”. These are fresh failures on the feature head, not passing checks; their same test identities were already failing on base, and no additional failed CI job was observed.
- `gh pr checks 181`, GraphQL `statusCheckRollup`, and the REST commit check-runs endpoint were not accessible to this integration (403 “Resource not accessible by integration”). Used `gh run list`/`gh run view` and job logs instead; these exposed the exact head SHA and per-job conclusions. No CI check was skipped or treated as green because of the API limitation.
- No local browser E2E, hosted database, staging or production action was performed. The migration remains unapplied outside ephemeral CI/local tests.

**Current state and next / needs:** P0-11 remains `IN PROGRESS`. The database fix is implemented and locally tested; the exact-head CI migration/RLS and other non-browser jobs pass; browser E2E remains failing on the same named cases previously failing on base. PR #181 is draft and not merge-ready. Keep it unmerged and undeployed. Next, resolve or separately disposition the existing browser-test failures, then inspect fresh required checks on the exact current PR head and obtain MJ's explicit approval before any merge or deployment.
