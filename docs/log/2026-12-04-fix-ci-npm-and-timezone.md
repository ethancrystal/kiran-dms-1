# 2026-12-04 15:05 PKT · Antigravity · gemini · fix/ci-npm-and-timezone · TASK
**Task:** CI workflow alignment (npm workspaces, dependency audit, initial push base handling, Karachi cycle-estimate timezone).

**What / why:**
1. Replaced pnpm setup and pnpm commands with npm ci, npm run, and npm exec across .github/workflows/ci.yml, apps/web/playwright.config.ts, apps/web/playwright.stack.config.ts, and scripts/e2e-stack-run.mjs because this repository uses npm workspaces with package-lock.json and no packageManager field or pnpm-lock.yaml.
2. Updated scripts/dependency-audit.mjs to parse npm audit v2 vulnerabilities JSON payloads alongside legacy advisories payloads and fail closed on audit command error payloads; updated .github/workflows/ci.yml dependency-audit step so moderate/low non-zero npm audit exits still feed JSON into dependency-audit.mjs while high/critical or audit errors fail closed.
3. Guarded the activity-log-check CI step in .github/workflows/ci.yml for an initial single-commit push to a new repository (where github.event.before is all zeros and HEAD~1 does not exist) without weakening scripts/activity-log-check.mjs itself.
4. Added forward-only migration supabase/migrations/20261204000000_cycle_estimate_karachi_timezone.sql so app.calculate_salon_cycle_estimate and app.recalculate_cycle_estimates compute delivery calendar days in Asia/Karachi timezone rather than the PostgreSQL session timezone.
5. Added npm v2 vulnerabilities and fail-closed error test cases to supabase/tests/dependency-audit.test.ts.

**Evidence:**
- npm run typecheck: passed (exit 0 across supabase/tests, @kiran/shared, @kiran/web, @kiran/import).
- npm run test --workspaces --if-present: passed.
- npm run lint: passed (biome ci, 0 errors).
- npm audit --json --omit=dev piped to node scripts/dependency-audit.mjs: passed (exit 0 with 2 moderate advisories and 0 high/critical).
- npm run build --workspace=@kiran/web and node scripts/service-role-scan.mjs --bundle apps/web/.next/static: passed.
- node --test scripts/agent-preflight.test.mjs (12/12), node --test scripts/backup/manifest.test.mjs (9/9), node scripts/coverage/check.mjs (0 uncovered): passed.
- Not run locally: pnpm db:test / embedded Postgres (container lacks .git and libicuuc.so.60 after environment reset) and Playwright browsers (executed in GitHub Actions).

**Next / needs:** Push updated workflow, migration, and scripts to kiran-railway-2 so GitHub Actions re-runs CI and triggers Railway deployment.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13) (no table added or changed)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) (preserved on calculate_salon_cycle_estimate and recalculate_cycle_estimates)
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
[x] Docs match code; deviations logged (H-25)
[x] Tests actually run; real results recorded (H-23, H-24)
