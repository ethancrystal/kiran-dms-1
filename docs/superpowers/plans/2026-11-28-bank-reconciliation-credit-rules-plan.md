# P2-03 Implementation Plan: Bank Reconciliation, Overdue Timers & Credit Rules

## Task Breakdown

### Phase 1: Database Migration (`supabase/migrations/20261128150000_bank_reconciliation_credit_rules.sql`)
1. Create `public.bank_statement_import` and `public.bank_statement_line` with RLS, audit triggers, no-truncate guards.
2. Implement `app.office_import_bank_statement(p_bank_name text, p_account_number text, p_filename text, p_lines jsonb)`.
3. Implement `app.office_match_statement_line(p_line_id uuid, p_payment_id uuid, p_deposit_id uuid, p_notes text)`.
4. Implement `app.office_unmatch_statement_line(p_line_id uuid, p_reason text)`.
5. Implement `app.office_ignore_statement_line(p_line_id uuid, p_reason text)`.
6. Implement `app.office_list_statement_lines(...)` and `app.office_reconciliation_summary()`.
7. Implement `app.office_overdue_escalation_board()` and `app.evaluate_overdue_escalations(p_salon_id uuid)`.
8. Implement `app.evaluate_salon_credit_rule(p_salon_id uuid)`, `app.recalculate_all_credit_rules()`, and `app.office_credit_suggestions()`.
9. Grants and permissions: Deny all by default, grant to `authenticated` for AAL2 Office execution.

### Phase 2: Database Vitest Suite (`supabase/tests/bank-reconciliation-credit-rules.test.ts`)
1. Test bank statement import & auto-matching against transfer payments and bank deposits.
2. Test manual match & unmatch operations with idempotency and constraints.
3. Test overdue escalation classification (-2d, +3d, +7d, +15d, +30d, +60d).
4. Test automatic credit block trigger at >30 days overdue.
5. Test credit progression engine (3 on-time cycles -> +25% limit increase & INST4 graduation).
6. Test credit decrease engine (>7d late -> -30% limit decrease).
7. Test role permissions (Reps/Anons blocked 42501; Office AAL1 vs AAL2 gates).

### Phase 3: Frontend UI Pages
1. `/office/reconciliation/page.tsx`: Bank statement CSV upload, match summary, unmatched transfer resolution.
2. `/office/escalations/page.tsx`: 6-tier Overdue Escalation Ladder with filter and bulk evaluate button.
3. `/office/credit-rules/page.tsx`: Credit limit suggestions and rule evaluations.
4. Update `apps/web/lib/office-nav.ts` with new navigation links.

### Phase 4: Verification & Logging
1. Run `pnpm db:test -- -t "reconciliation|credit|escalation"`.
2. Run `pnpm typecheck` and `pnpm lint`.
3. Run `pnpm activity:check`.
4. Write `docs/log/2026-11-28-feat-p2-bank-reconciliation-credit-rules.md` and update `docs/ACTIVITY.md`.
5. Commit and deliver summary.
