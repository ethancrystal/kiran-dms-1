# 2026-11-28 Plan: Returns, Quarantine Stock & Credit Notes (P2-04)

## Implementation Steps

1. **Database Migration (`supabase/migrations/20261128160000_returns_quarantine_credit_notes.sql`):**
   - Tables: `public.stock_return`, `public.stock_return_line`, `public.credit_note`, `public.credit_note_allocation`.
   - Security & Integrity: Enable + Force RLS, append-only triggers, no delete/update, SHA-256 audit triggers.
   - Helper function / ensure quarantine location helper: `app.ensure_quarantine_location(p_warehouse_id uuid)`.
   - Update `app.installment_state(p_salon_id uuid)` and `app.office_receivables_ageing(p_group text)` to subtract credit note allocations.
   - RPC Functions:
     - `app.office_record_return`
     - `app.office_inspect_quarantine_return`
     - `app.office_issue_direct_credit_note`
     - `app.office_list_returns`
     - `app.office_list_credit_notes`
     - `app.credit_note_document`
     - `app.stock_return_document`

2. **Automated Integration Test Suite (`supabase/tests/returns-quarantine-credit-notes.test.ts`):**
   - Test 1: Full return with good condition -> moves stock to warehouse (`return_in`), creates `RET` and `CRN`, reduces invoice installments to 0.
   - Test 2: Partial return with good condition -> creates partial `CRN`, reduces oldest installments proportionally.
   - Test 3: Damaged return (`CTL-12`) -> requires photo evidence, routes stock to quarantine location (`quarantine`), leaves sellable warehouse availability unchanged.
   - Test 4: Warehouse quarantine inspection (`CTL-12`) -> manager inspects line and restocks to warehouse (`transfer`), increasing sellable warehouse stock.
   - Test 5: Warehouse quarantine inspection write-off -> manager writes off damaged item (`write_off`).
   - Test 6: Standalone commercial credit note (`app.office_issue_direct_credit_note`) -> reduces invoice balance without physical stock return.
   - Test 7: Non-office / unauthorized roles refused (42501).
   - Test 8: Over-return validation: returning more units than invoiced/delivered is rejected (22023).

3. **Frontend Office Interfaces:**
   - Navigation (`apps/web/lib/office-nav.ts`): Add "Returns & Credits" link.
   - Page `/office/(shell)/returns/page.tsx`:
     - Returns ledger: return number, salon, invoice, items, return reason, condition badge, status, total credit.
     - "Record Return" modal: Salon selector, invoice selector, item quantity / condition / reason input, photo evidence link, 1-click submit.
     - Quarantine inspection actions: "Restock to Warehouse" or "Write Off Damaged".
   - Page `/office/(shell)/credit-notes/page.tsx`:
     - Credit notes ledger: credit note number, salon, linked invoice, amount, issued by, date, reason.
     - "Issue Direct Credit Note" modal.
     - Printable document view modal.

4. **Verification & Activity Check:**
   - `pnpm db:test returns-quarantine-credit-notes.test.ts`
   - `pnpm typecheck`
   - `pnpm format && pnpm lint`
   - `node scripts/activity-log-check.mjs`
