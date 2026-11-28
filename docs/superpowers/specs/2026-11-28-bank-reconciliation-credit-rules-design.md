# P2-03 Design Spec: Bank Reconciliation, Overdue Escalation Ladder, and Dynamic Credit Limit Rules

## 1. Overview
This specification delivers the financial integrity and credit intelligence systems required for Phase 2:
- **PAY-06: Bank Reconciliation Engine:** Import bank statement CSV records, auto-match transfer payments and cash deposits by amount, date window, and reference, flag unmatched entries, and provide manual matching/unmatching dual-control capabilities.
- **PAY-08: Overdue Escalation Ladder & Timers:** 6-tier collection escalation engine spanning -2d reminders to +60d write-off review candidates, with automated risk tagging and credit block enforcement (>30 days overdue).
- **PAY-09: Dynamic Credit Limit Rules & Progression Engine:** Automatic credit limit increases (+25% per 3 on-time cycles), automatic decreases (-30% on late payments >7d), graduation to `INST4` plans, and automatic blocking on overdue debt.

---

## 2. Architecture & Data Model

### 2.1 Database Schema (`public.bank_statement_import` and `public.bank_statement_line`)
```sql
create table public.bank_statement_import (
  id             uuid primary key default gen_random_uuid(),
  bank_name      text not null,
  account_number text,
  filename       text not null,
  line_count     integer not null check (line_count >= 0),
  imported_by    uuid not null references public.user_profile (id),
  created_at     timestamptz not null default now()
);

create table public.bank_statement_line (
  id                  uuid primary key default gen_random_uuid(),
  import_id           uuid not null references public.bank_statement_import (id),
  line_no             integer not null check (line_no >= 1),
  txn_date            date not null,
  description         text not null,
  reference           text,
  amount_paisa        bigint not null, -- positive: bank credit/inflow (transfer/deposit), negative: debit
  balance_paisa       bigint,
  status              text not null default 'unmatched' check (status in ('unmatched', 'matched', 'ignored', 'manual_match')),
  matched_payment_id  uuid references public.payment (id),
  matched_deposit_id  uuid references public.bank_deposit (id),
  match_method        text check (match_method in ('auto_exact', 'auto_fuzzy', 'manual', 'ignored')),
  matched_by          uuid references public.user_profile (id),
  matched_at          timestamptz,
  notes               text,
  created_at          timestamptz not null default now()
);
```

### 2.2 Security Definer RPC Operations

1. **`app.office_import_bank_statement`**:
   - Parses statement line items in JSONB format.
   - Inserts import header & lines.
   - Executes matching heuristics:
     - Exact match on bank transfer payments (`payment.method = 'bank_transfer'`) matching amount & date within ±3 days.
     - Exact match on bank deposits (`bank_deposit`) matching amount & date within ±3 days.
   - Returns summary counts (total, matched, unmatched).

2. **`app.office_match_statement_line` & `app.office_unmatch_statement_line`**:
   - Explicit manual override by Manager/Owner (AAL2).
   - Validates target payment or deposit is valid and not already matched.
   - Logs audit trail.

3. **`app.office_overdue_escalation_board`**:
   - Classifies outstanding unpaid/partial installments into 6 tiers:
     - `reminders_due` (-2 to 0 days)
     - `rep_red_flags` (+1 to +6 days)
     - `manager_calls` (+7 to +14 days)
     - `installment_blocked` (+15 to +29 days)
     - `hard_blocked` (+30 to +59 days)
     - `write_off_candidates` (+60+ days)

4. **`app.evaluate_overdue_escalations`**:
   - Evaluates all active salons.
   - Automatically blocks credit for salons with $>30$ days overdue installments (`kind = 'block'`).

5. **`app.evaluate_salon_credit_rule` & `app.recalculate_all_credit_rules`**:
   - Computes completed payment cycles and on-time performance.
   - Auto-increases credit limits by +25% after 3 on-time cycles up to salon type ceilings.
   - Auto-graduates from `CASH` / `INST2` to `INST4`.
   - Auto-decreases credit limits by -30% on late installments (>7 days overdue).

---

## 3. UI Design & Bilingual Plain Terminology
- **Bank Reconciliation (`/office/reconciliation`)**:
  - Simple CSV upload area with preview.
  - Reconciliation stats (Matched vs Unmatched).
  - Unmatched transfers queue with 1-click suggested match linking.
- **Overdue Escalation Ladder (`/office/escalations`)**:
  - Color-coded multi-tier escalation cards.
  - Urdu-English actionable labels (`📞 Call Salon Owner (Salon Se Rabta Karein)`, `🛑 Credit Blocked (Udhaar Band)`).
- **Credit Rules & Suggestions (`/office/credit-rules`)**:
  - Salon Credit Health breakdown.
  - Pending auto-promotion and auto-demotion recommendations.
