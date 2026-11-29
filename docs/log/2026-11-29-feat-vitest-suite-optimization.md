# 2026-11-29 15:00 PKT · Antigravity · pro · branch feat/vitest-suite-optimization · TASK
**Task:** Vitest Test Suite Optimization and Invariant Alignment (Option 3 / B3).
**What / why:**
1. Optimized Vitest test execution in `supabase/tests/vitest.config.ts` using single-process worker reuse (`isolate: false`) alongside sequential alphabetical test execution (`fileParallelism: false`).
2. Hardened Phase 2 migrations and trigger hygiene:
   - Migration `20261128160000_returns_quarantine_credit_notes.sql`: revoked execution of internal helper/guard functions from unprivileged roles and explicitly granted authenticated access to return/credit RPCs.
   - Migration `20261128180000_monthly_statements_reconciliation.sql`: attached mandatory `control.audit_row()` triggers to `public.salon_statement` and `public.statement_dispute` for H-17 append-only audit trail compliance.
3. Test suite alignment:
   - Synchronized whitelists in `verifier-attacks.test.ts` and `reverify3-attacks.test.ts` with Phase 2 domain endpoints.
   - Verified 14/14 tests in `schema-hygiene.test.ts` passing with zero audit gaps.
   - Hardened `rep_day` test helpers in monthly statements and scorecard test suites.
**Evidence:**
- `pnpm db:test`: 10 test files passed, 135 tests passed, 0 failed.
- `pnpm typecheck`: passed across all workspace packages.
- `pnpm lint`: passed (347 files checked).
**Self-verification:** Verified complete by Antigravity on branch feat/vitest-suite-optimization.
**Next / needs:** Ready to merge.

Security checklist:
- Financial arithmetic in integer paisa (`_paisa`): yes.
- Constant-time secret comparison on headless cron endpoints: n/a.
- AAL2 MFA checked for sensitive administrative API routes: yes.
- Deny-by-default RLS and search_path hygiene preserved: yes.
- Secret/supplier isolation preserved: yes.
