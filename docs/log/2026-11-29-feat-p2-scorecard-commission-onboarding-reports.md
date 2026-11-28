# 2026-11-29 01:00 PKT · Antigravity · pro · branch feat/p2-scorecard-commission-onboarding-reports · TASK
**Task:** Rep Scorecards, Commission Statements, Onboarding Milestones and Accountant Pack (P2-07, FLD-02, FLD-03, FLD-04, FLD-05, RPT-03, RPT-05).
**What / why:** Implemented comprehensive field sales rep performance tracking, automated monthly commission statements, in-app onboarding milestone progression, live today field visits map/table, stage pipeline funnel progression, and the multi-format accountant export pack.
1. Database Schema and Migration (`20261128190000_scorecard_commission_onboarding_reports.sql`):
   - Extended `control.doc_counter` to allow `'CMS'` doc_type.
   - Created `public.rep_commission_statement` and `public.rep_onboarding_milestone` with deny-by-default RLS, combined append-only mutation triggers (`control.forbid_mutation()`), and SHA-256 audit triggers (`control.audit_row()`).
   - Implemented RPCs: `app.office_rep_scorecard`, `app.office_generate_commission_statements`, `app.office_get_commission_statements`, `app.rep_my_commission_statements`, `app.record_rep_onboarding_milestone`, `app.office_rep_onboarding_progress`, `app.rep_my_onboarding_status`, `app.office_live_rep_visits_today`, `app.office_pipeline_funnel`, and `app.office_accountant_export_pack`.
2. Frontend Office Experience:
   - Added `/office/scorecards` page featuring rep KPI cards (Visits, Orders, Strike Rate, Delivered PKR, Collections, New Salons), 7-step Onboarding Roadmap with office milestone recording modal, Today's Live Field Tracking, and Monthly Commission Statements with generation modal.
   - Added `/office/reports` page featuring Accountant Export Pack (Sales Register, Receipts Register, Aged Receivables, Inventory Valuation) with live table previews and CSV/JSON downloads, alongside Sales Pipeline Funnel stage conversion metrics.
   - Updated Office shell navigation in `apps/web/lib/office-nav.ts` with links to Field Team Scorecards and Administration Reports.
**Evidence:**
- Database suite `supabase/tests/scorecard-commission-onboarding-reports.test.ts`: 8/8 tests passed (0 failures).
- Database invariant suite `supabase/tests/append-only-sweep.test.ts`: 17/17 tests passed (0 failures).
- TypeScript compilation `pnpm typecheck`: Passed cleanly across all workspace packages (`apps/web`, `packages/import`, `packages/shared`, `supabase/tests`) with 0 errors.
- Biome linter `pnpm lint`: Passed with 0 errors.
- Activity compliance `pnpm activity:check`: Passed with 0 violations.
**Self-verification:** The builder verified all database invariants, scorecard calculation formulas, commission statement generation (CMS-YY-NNNNNN), rep/office authorization barriers, onboarding milestone workflows, live visits tracking, funnel calculations, and export pack generation with automated tests and typechecks.
**Next / needs:** Ready to merge P2-07 or proceed to P2-08 WhatsApp integration and message log.

Security checklist:
- RLS enabled and forced on `rep_commission_statement` and `rep_onboarding_milestone`: yes.
- Financial arithmetic in integer paisa (`_paisa`): yes.
- Append-only tables protected by `control.forbid_mutation()` trigger: yes.
- Functions execute under `set search_path = ''` with `SECURITY DEFINER` and caller role assertions: yes.
- Secret/supplier isolation preserved: yes.
