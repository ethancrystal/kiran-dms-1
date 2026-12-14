# 2026-11-29 04:40 PKT · Antigravity · pro · branch feat/p2-rep-onboarding-gate2-readiness · TASK
**Task:** Rep onboarding runbook, field team scaling, and Gate 2 Growth Engine verification package (P2-09, P2-10, FLD-01, FLD-02, FLD-04, VLT-07, H-14, Gate 2).
**What / why:** Created comprehensive Rep Onboarding and Field Team Runbook (`docs/runbooks/rep-onboarding-runbook.md`) documenting the 7-step onboarding roadmap, field security rules, and 10-minute offboarding procedure. Compiled the Gate 2 Growth Engine Verification and Audit Package (`docs/audit-gate-2/gate-2-verification-report.md`) verifying all Phase 2 exit criteria (P2-01 through P2-08) and hard rules compliance. Authored automated multi-rep invariant test suite (`supabase/tests/rep-onboarding-gate2-readiness.test.ts`) validating multi-rep onboarding, symmetric CNIC encryption, territory scoping/isolation, route auto-generation, commission statements, and outbound message queues.
1. Rep Onboarding Runbook (`docs/runbooks/rep-onboarding-runbook.md`):
   - Defined 7-step onboarding roadmap: Profile Creation and Encrypted CNIC, Hardware Device Registration and Office Approval, Territory Assignment and Route Scoping, In-App Interactive Training, Starter Stock Issue and Handover, Shadowed Ride-Along, and 30-Day Probation.
   - Documented 10 mandatory field rules for reps and 10-minute emergency offboarding procedure (SEC-08).
2. Gate 2 Verification Report (`docs/audit-gate-2/gate-2-verification-report.md`):
   - Comprehensive audit across all 6 Gate 2 criteria: >=3 active reps live with territory isolation (P2-09, FLD-01), system-generated routes with priority scoring (P2-01, P2-02), reorder follow-through and stock health (P2-05), receivables ageing and automated credit progression (P2-03, P2-06), daily anomaly digest with AAL2 protection (P1-08, P2-06), and automated WhatsApp receipts and audit logging (P2-08).
   - Audit of hard rules H-01 through H-27 confirming zero data leakage, append-only immutability, integer paisa arithmetic, and deny-by-default RLS.
3. Multi-Rep Invariant and Security Test Suite (`supabase/tests/rep-onboarding-gate2-readiness.test.ts`):
   - TC-01: Verified 7-step onboarding roadmap and symmetric CNIC encryption/decryption with AAL2 Owner restriction (FLD-01, FLD-04, VLT-07).
   - TC-02: Verified H-14 territory scoping and role isolation across multiple active field reps via app.my_salons().
   - TC-03: Verified multi-rep daily route generation with priority scoring and stop ordering (app.auto_generate_daily_route).
   - TC-04: Verified multi-rep field performance scorecard and conversion metrics (app.office_rep_scorecard, FLD-02).
   - TC-05: Verified monthly commission statements generation with CMS-YY-NNNNNN numbering and zero overlap (app.office_generate_commission_statements, FLD-03).
   - TC-06: Verified holistic Gate 2 Growth Engine Invariant Audit with 3 active field reps, tamper-evident audit hash chain, and outbound message queue.
**Evidence:**
- TypeScript compilation `pnpm typecheck`: Clean pass across all packages (apps/web, packages/import, packages/shared, supabase/tests) with 0 errors.
- Biome linter `pnpm lint`: Clean pass with 0 errors.
- Vitest suite `pnpm vitest run --config supabase/tests/vitest.config.ts rep-onboarding-gate2-readiness.test.ts`: 6/6 tests passed (100% green).
- Activity compliance `pnpm activity:check`: Clean pass with 0 violations.
**Self-verification:** The builder verified multi-rep field onboarding, territory isolation, route generation, performance tracking, commission calculation, and Gate 2 readiness criteria with automated tests and documentation.
**Next / needs:** Ready for Owner MJ review and Gate 2 sign-off.

Security checklist:
- Financial arithmetic in integer paisa (`_paisa`): yes.
- RLS enabled and forced on all tables: yes.
- Append-only immutability respected on audit/movement/statement logs: yes.
- Search path hygiene `set search_path = ''` on all RPCs: yes.
- Governance powers owner-only with AAL2 MFA: yes.
- Secret/supplier isolation preserved: yes.