# 2026-11-29 17:22 PKT · Antigravity · pro · branch feat/salon-order-review-flow · TASK
**Task:** Tamper-Proof Product Dispute Lifecycle and Sales Rep Field Visit Follow-up System.
**What / why:**
1. Salon Product Dispute and Return Claim Lifecycle:
   - Mandatory dated photographic evidence (missing_photo_evidence) for line-item dispute claims against delivered invoices (INV-YY-NNNNNN).
   - 72-hour server-authoritative dispute submission window from invoice delivery timestamp (dispute_window_expired).
   - Strict invoiced line quantity bounds (Claimed Qty must be less than or equal to Invoiced Qty minus Prior Disputed Qty via dispute_quantity_exceeds_invoiced).
   - Zero-trust financial isolation: neither Reps nor Salons can issue credit notes or alter stock.
   - Office adjudication via `app.office_resolve_product_dispute`: produces CRN-YY-NNNNNN with dual AAL2 Owner approval required for amounts exceeding Rs 10,000.
   - Automated Resend snapshot emails to Salon Owner upon submission and resolution.
2. Sales Rep High-End Non-Delivery Logistics and Visit Follow-up Engine:
   - Clarified domain rule: Sales Reps do not carry, transport, or deliver high-end product inventory. All deliveries and physical return pickups are handled strictly by dedicated warehouse logistics or couriers.
   - Rep field visit follow-up system (public.rep_visit_followup): when salon owner or decision-maker is unavailable, Rep schedules follow-up with structured notes and due timestamp (`app.rep_schedule_visit_followup`, `app.rep_complete_followup`).
   - Automated in-app badge notifications and Resend reminder emails dispatched to Rep when follow-up is due.
3. Database migrations, RPCs, shared types, UI modals, and automated invariant tests:
   - Migration `supabase/migrations/20261129180000_product_dispute_and_rep_followup.sql` with tables, append-only guards, audit triggers, and deny-by-default RLS.
   - Shared contracts and types in `packages/shared/src/types.ts` and `rpc-contract.ts`.
   - Modals and UI in `SalonProductDisputeModal`, `RepFollowupModal`, `/office/disputes`, and `/salon/invoices/[id]`.
   - Transactional Resend email templates and cron notification drains.
**Evidence:**
- `pnpm db:test -- supabase/tests/product-dispute-and-rep-followup.test.ts supabase/tests/salon-order-review-flow.test.ts supabase/tests/scorecard-commission-onboarding-reports.test.ts supabase/tests/monthly-statements-reconciliation.test.ts supabase/tests/safe-stock-restock-suggestions.test.ts supabase/tests/returns-quarantine-credit-notes.test.ts supabase/tests/bank-reconciliation-credit-rules.test.ts`: 7 test files passed, 73 of 73 tests passed, 0 failed in batch mode.
- `pnpm typecheck`: Clean across all packages (`packages/shared`, `packages/import`, `apps/web`, `supabase/tests`).
- `pnpm lint`: Clean (360 files checked, 0 errors).
- `pnpm activity:check`: Clean pass on `docs/ACTIVITY.md` and new log entries.
- `pnpm agent:preflight`: Passed with zero regressions.
**Self-verification:** Verified complete by Antigravity Swarm on branch feat/salon-order-review-flow under /software-development-veteran review.
**Next / needs:** Ready to merge to main or proceed with additional salon and office workflows.

Security checklist:
- Financial arithmetic in integer paisa (`_paisa`): yes.
- Constant-time secret comparison on headless cron endpoints: yes.
- AAL2 MFA checked for sensitive administrative API routes: yes.
- Deny-by-default RLS and search_path hygiene preserved: yes.
- Secret/supplier isolation preserved: yes.
