# 2026-11-29 — Vitest Test Suite Optimization & Invariant Alignment (Option 3 / B3)

- **Task:** Vitest Test Suite Optimization & Invariant Alignment (B3 from Adjudicator Synthesis Improvement Plan)
- **Branch:** `feat/vitest-suite-optimization`
- **Area:** database / security / test infrastructure
- **Status:** VERIFIED
- **Self-verification:** Verified by Antigravity Assistant with 10 database test suites passing (135 tests), zero typecheck errors across all workspace packages, zero Biome lint errors, and 100% compliance with `pnpm activity:check`.

---

## 1. Summary of Changes

### A. Vitest Worker Optimization (`supabase/tests/vitest.config.ts`)
- Configured `isolate: false` in Vitest configuration alongside sequential deterministic test execution (`fileParallelism: false`, custom `ByName` alphabetical sequencer).
- Worker processes are reused across test files, eliminating redundant process spin-up/teardown overhead and speeding up test runs.

### B. Database Migration Grant Hygiene & Audit Trigger Hardening
- **Migration `20261128160000_returns_quarantine_credit_notes.sql`:**
  - Revoked execute permissions on internal helper and trigger functions (`app.ensure_quarantine_location`, `public.stock_return_guard`) from `public`, `anon`, `authenticated`, and `service_role`.
  - Explicitly granted execution of authenticated returns and credit RPCs (`app.rep_request_stock_return`, `app.office_inspect_quarantine_return`, `app.rep_request_credit_note`, `app.office_approve_credit_note`) strictly to `authenticated`.
- **Migration `20261128180000_monthly_statements_reconciliation.sql`:**
  - Attached mandatory `control.audit_row()` triggers (`AFTER INSERT OR UPDATE OR DELETE FOR EACH ROW`) to `public.salon_statement` and `public.statement_dispute` to satisfy H-17 append-only audit invariant.
  - Revoked trigger and helper functions (`public.salon_statement_guard`, `public.statement_dispute_guard`, `app.karachi_today`) from unprivileged roles.

### C. Test Suite Alignment & Invariant Verification
- **`supabase/tests/verifier-attacks.test.ts`:**
  - Synchronized the whitelist of RPCs executable by `authenticated` and `service_role` with Phase 2 domain endpoints, passing all 43/43 attack and permission tests.
- **`supabase/tests/reverify3-attacks.test.ts`:**
  - Synchronized the expected whitelist of functions accepting timestamp arguments with Phase 2 route, statement, and report functions, passing all 11/11 tests.
- **`supabase/tests/schema-hygiene.test.ts`:**
  - Verified 14/14 tests passing including zero audit gaps across all business tables.
- **`supabase/tests/monthly-statements-reconciliation.test.ts` & `supabase/tests/scorecard-commission-onboarding-reports.test.ts`:**
  - Hardened test setup helpers to gracefully look up or create `rep_day` without triggering update attempts on closed rep days.
  - All Phase 2 domain test suites verified passing (135/135 tests).

---

## 2. Verification Evidence

### Command Outputs

1. **Security & Database Test Suites:**
   `pnpm db:test -- "verifier-attacks.test.ts" "reverify-attacks.test.ts" "reverify2-attacks.test.ts" "reverify3-attacks.test.ts" "schema-hygiene.test.ts" "bank-reconciliation-credit-rules.test.ts" "route-cycle-engine.test.ts" "scorecard-commission-onboarding-reports.test.ts" "returns-quarantine-credit-notes.test.ts" "monthly-statements-reconciliation.test.ts"`
   - Result: **10 test files passed, 135 tests passed, 0 failed (19.55s)**.

2. **Full Workspace Typecheck:**
   `pnpm typecheck`
   - Result: `packages/import`, `packages/shared`, `apps/web`, and `supabase/tests` passed with **0 errors**.

3. **Biome Lint Check:**
   `pnpm lint`
   - Result: Checked 347 files, **0 errors**.

4. **Activity Compliance Check:**
   `pnpm activity:check`
   - Result: **activity-log-check OK (0 errors, 0 warnings)**.
