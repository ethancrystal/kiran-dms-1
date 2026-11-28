# 2026-11-28 Design: Returns, Quarantine Stock & Credit Notes (P2-04, ORD-06, CTL-12)

## 1. Objective and Scope
Implement Phase 2 Requirements:
- **`ORD-06` (Stock Returns & Credit Notes):** Full or partial return of delivered goods from salon with structured reasons, stock movements, and automatic credit note issuance adjusting remaining installments and balances.
- **`CTL-12` (Quarantine Location & Warehouse Acceptance):** Damaged, expired, or defective returns route to quarantine inventory locations requiring warehouse manager inspection/acceptance (photo evidence mandatory for damage) before re-entering sellable inventory or being written off.
- **Financial Integrity:** Full AAL2 checks for Office/Manager, integer paisa arithmetic (`_paisa`), gapless document numbering (`RET-YY-NNNNNN` and `CRN-YY-NNNNNN`), append-only tables with SHA-256 audit triggers.

---

## 2. Schema and Invariants

### 2.1 Schema Tables
- **`public.stock_return`:**
  - `id uuid primary key default gen_random_uuid()`
  - `number text not null unique check (number ~ '^RET-[0-9]{2}-[0-9]{6}$')`
  - `client_id uuid not null unique`
  - `salon_id uuid not null references public.salon(id)`
  - `invoice_id uuid references public.invoice(id)`
  - `order_id uuid references public.sales_order(id)`
  - `warehouse_id uuid not null references public.stock_location(id)`
  - `quarantine_location_id uuid references public.stock_location(id)`
  - `status text not null check (status in ('received', 'inspected', 'approved', 'rejected'))`
  - `reason text not null check (reason in ('damaged_on_delivery', 'expired_stock', 'wrong_item_sent', 'salon_rejected', 'quality_defect', 'overstock_return', 'other'))`
  - `notes text check (length(notes) <= 500)`
  - `photo_url text check (photo_url is null or length(photo_url) <= 1000)`
  - `total_credit_paisa bigint not null default 0 check (total_credit_paisa >= 0)`
  - `credit_note_id uuid`
  - `recorded_by uuid not null references public.user_profile(id)`
  - `recorded_at timestamptz not null default now()`
  - `inspected_by uuid references public.user_profile(id)`
  - `inspected_at timestamptz`

- **`public.stock_return_line`:**
  - `id uuid primary key default gen_random_uuid()`
  - `return_id uuid not null references public.stock_return(id)`
  - `line_no integer not null check (line_no > 0)`
  - `sku_id uuid not null references public.sku(id)`
  - `qty integer not null check (qty > 0)`
  - `unit_price_paisa bigint not null check (unit_price_paisa >= 0)`
  - `line_total_paisa bigint not null check (line_total_paisa = qty * unit_price_paisa)`
  - `condition text not null check (condition in ('good_condition', 'damaged', 'expired', 'wrong_item'))`
  - `resolution text not null default 'pending' check (resolution in ('pending', 'restocked_warehouse', 'quarantined', 'written_off', 'rejected'))`
  - `movement_id uuid references public.stock_movement(id)`
  - `notes text check (length(notes) <= 300)`

- **`public.credit_note`:**
  - `id uuid primary key default gen_random_uuid()`
  - `number text not null unique check (number ~ '^CRN-[0-9]{2}-[0-9]{6}$')`
  - `client_id uuid not null unique`
  - `salon_id uuid not null references public.salon(id)`
  - `invoice_id uuid references public.invoice(id)`
  - `return_id uuid references public.stock_return(id)`
  - `amount_paisa bigint not null check (amount_paisa > 0)`
  - `reason text not null check (length(btrim(reason)) between 3 and 300)`
  - `approval_id uuid references control.approval_request(id)`
  - `issued_by uuid not null references public.user_profile(id)`
  - `issued_at timestamptz not null default now()`

- **`public.credit_note_allocation`:**
  - `id uuid primary key default gen_random_uuid()`
  - `credit_note_id uuid not null references public.credit_note(id)`
  - `installment_id uuid not null references public.installment(id)`
  - `amount_paisa bigint not null check (amount_paisa > 0)`
  - `created_at timestamptz not null default now()`

---

## 3. Financial & Receivables Integration
- Update `app.installment_state(p_salon_id)` to deduct credit note allocations:
  ```sql
  greatest(0, i.amount_due_paisa - coalesce(a.paid, 0) - coalesce(wo.written_off, 0) - coalesce(cn.credited, 0))::bigint
  ```
- This automatically updates `app.salon_balance`, `app.salon_installments`, `app.office_receivables_ageing`, and overdue timers!

---

## 4. RPC Functions (Security Definer with search_path = '')
- `app.office_record_return`: Process full/partial return, move stock (`return_in` for good condition, `quarantine` for damaged), generate `RET-YY-NNNNNN` and `CRN-YY-NNNNNN`, and allocate credit across open installments.
- `app.office_inspect_quarantine_return`: Warehouse manager inspects quarantine line, resolves to `restocked_warehouse` (moving stock from quarantine to warehouse via `transfer`) or `written_off` (via `write_off`).
- `app.office_issue_direct_credit_note`: Standalone credit note against invoice for billing corrections.
- `app.office_list_returns`: Filterable list of all stock returns.
- `app.office_list_credit_notes`: Filterable list of all issued credit notes.
- `app.credit_note_document`: Printable document model for credit note.
