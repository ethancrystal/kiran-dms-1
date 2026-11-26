# Payments — minimal-scope map (recording, allocation, reversal, Partially paid)

Area: payments. Evidence: migrations read on branch `fix/outbox-tried-assertion`, 2026-11-27.
Read-only pass; no builds/tests/DB commands run. All paths relative to repo root.

## Exists (verified, file:line)

### Recording
- Single internal write path `app.record_payment` — `supabase/migrations/20261103154528_payments.sql:285`.
  - Idempotency on `client_id` with advisory lock + replay compare (`:303-330`); refuses payment > owed / salon owes nothing (`:356-363`, advances not built).
  - CTL-02 flags (distance_unknown, far_from_salon, no_visit, late_after_arrival, mock_location) via `app.config_number('payment.geofence_m')` and `'payment.max_minutes_after_arrival'` (`:345-349`, flags `:373-395`).
  - Allocation insert oldest-due-first window function over `installment_state` (`:404-414`).
  - Receipt `app.next_doc_number('R')` gapless per FY via `control.doc_counter` (`:416-421`; counter fn `:576-590`).
  - Cash ledger: rep 'in' (`:423-427` in payments.sql); office pool variant in the rewritten core — `supabase/migrations/20261103210000_office_cash.sql:129-140`.
- Wrappers: `app.rep_record_payment` (open day, territory, GPS; replay short-circuits before day/territory checks) `20261103154528_payments.sql:591-620`; `app.office_record_payment` bank-transfer-only `:624-634`; `app.office_record_cash` (owner/manager, cash into office pool) `20261103210000_office_cash.sql:142-156`.
- Rep intraday cash cap (CTL-17) in `rep_record_payment` wrapper + read `app.office_cash_cap_reps()` — `supabase/migrations/20261105230000_audit_fixes.sql:~1110-1147`.
- Tables: `payment`, `payment_allocation`, `receipt`, `cash_ledger_entry`, `installment` — all append-only (control.forbid_mutation + audit_row triggers) `20261103154528_payments.sql:57-140`.
- `control.allocation_guard` trigger on `payment_allocation` — never exceeds installment due, payment amount, or cross-salon; takes salon lock; updated by reversal to exclude reversed payments (`20261103154528_payments.sql:157-175`; reversal-aware at `20261105230000_audit_fixes.sql:726-737`).

### Invoice-level paid figure today — YES
- `app.installment_state(salon)` derives per-installment paid/remaining/status (`paid|overdue|partial|pending`) from allocation sums — `20261103154528_payments.sql:263-283`.
- Invoice-level: `app.invoice_document` computes `paid_paisa` and `remaining_paisa` per invoice from allocations (`20261103154528_payments.sql:434-437` area; reversal-aware copy `20261105230000_audit_fixes.sql:897-907`; again `20261105220000_invoice_composer_signature.sql:555-562`, `20261122020000_operational_completion.sql:241-249`).
- Salon-level: `app.salon_balance` (invoiced/paid/balance/overdue) `20261103154528_payments.sql:672+`; `app.salon_exposure` `20261105230000_audit_fixes.sql:~1030+`; ageing `20261103183000_receivables_ageing.sql:43`.
- Issue-time totals: `public.invoice_snapshot` (document + doc_hash, written once on insert) `20261105220000_invoice_composer_signature.sql:40-47,568-580`.

### Reversal (D-48, fully built)
- `public.payment_reversal` append-only, guard trigger, RLS select office-only — `20261105230000_audit_fixes.sql:669-706`.
- `app.office_reverse_payment(p_client_id, p_payment_id, p_reason)` — `20261105230000_audit_fixes.sql:952-1043`:
  - who: `app.assert_office()` (`:957`); manager cannot reverse own payment (`:982-984`); `may_reverse` also in read fn `office_salon_payments` (`:1042`).
  - moves: reversal row + one `cash_ledger_entry` 'out' from rep ledger (if rep still holds it) or office pool (`:1023-1043`); allocations stop counting everywhere via `not exists (…payment_reversal…)` filters (installment_state `:757-759`, allocation_guard `:730-736`, ageing `:782-783`, receipt/invoice docs `:865-906`, salon portal `:1789`).
  - refuses while rep has open/disputed handover (`:994-1002`); idempotent on client_id (`:960-970`).
- Rs 10,000 check: NOT built. Key `approval.payment_reversal.owner_above_paisa` = '1000000' seeded `20261024223304_foundation.sql:789`; no function reads it (confirmed by grep + `docs/decisions/2026-11-27-mj-decision-sheet.md:141`).
- Threshold-read pattern to copy: `app.config_number` (`20261028090000_orders.sql:218-223`), used fail-closed in `app.record_payment` (`20261103154528_payments.sql:345-349`) and `assert_manager_override_allowed` (`20261028090000_orders.sql:227+`). Where it goes: in `office_reverse_payment` after the role/own-payment check, before the cash handling — `v_limit := app.config_number('approval.payment_reversal.owner_above_paisa')`; manager + `p.amount_paisa > v_limit` → raise_denied (8a=b) or request_approval (8a=c). One-line insertion point: `20261105230000_audit_fixes.sql:984/985`.
- B-48 b (office cash below zero): NO guard. Reversal writes the office 'out' row unconditionally (`:1035-1043`); no office-pool floor check anywhere (office_cash.sql has none; investor ledger has its own floor, `20261105120000_investor_ledger.sql:646`). Decision sheet default: allow as built (`docs/decisions/2026-11-27-mj-decision-sheet.md:153`).

### Partially paid — derivable today, no new writes
- `order_status` enum is `draft, confirmed, partially_delivered, delivered, closed, cancelled` — NO paid states (`20261028090000_orders.sql:20`). Status transitions on orders are delivery-driven (5 duplicated `update public.sales_order set status = … 'partially_delivered'` blocks: `20261103154528_payments.sql:552`, `20261104090000_office_orders_cards.sql:800`, `202611028100000_deliveries.sql:188`, `20261105130100_delivery_approval.sql:369`, `20261105140000_commission.sql:307`).
- Derivation path: per order → invoice (`public.invoice.order_id` exists in the invoice trigger path; invoice has plan 'CASH' vs installment) → sum allocations joined via installment per invoice → compare with invoice snapshot total / order total. Same SQL shape as `invoice_document`'s paid_paisa. Nothing needs to be written; a read function (or view) suffices.

## Gap (vs minimal scope)
1. Rs 10,000 manager cap in `office_reverse_payment` — one `config_number` check; key already seeded (B-48 a).
2. Owner-above routing: minimal scope says "manager up to Rs 10k, owner above" — cheapest is refuse (8a=b) or route to `control.approval` (`app.request_approval` exists, foundation `:770`); decision sheet 8a open, default "keep uncapped".
3. Office-cash-negative policy on reversal (B-48 b): either leave (default) or one floor check + "who carries the shortfall" decision.
4. 'Paid' / 'Partially paid' order states: add a DERIVED read (no enum value, no write) mapping order→invoice→allocations vs total; surface in order cards (`office_orders_cards.sql:688-913` read fns) and salon order reads.
5. No salon-portal/office single "invoice paid status" read combining snapshot total + paid (it exists inside invoice_document JSON; a thin RPC may be cleaner for the UI).

## Will fight (descope friction)
- `order_status` enum + 5 delivery-driven status writers (see above): with NO delivery states, `partially_delivered` becomes unreachable; the descope's Paid/Partially paid must be derived, not added to the enum, or the 5 writers and every status filter (`office_orders(p_status)`, `my_territory_orders`, order-steps/reminders `20261111020000_order_steps_reminders.sql:220-241`, overviews `20261105180000_overviews.sql:137`, `operational_completion.sql:595-616`) keep implying deliveries.
- `record_payment` refuses when salon owes nothing and caps at owed (`payments.sql:356-363`) — fine for invoice-based billing; if minimal scope ever allows overpay/advance, this fights.
- Delivery-approval chain (`20261105130100_delivery_approval.sql`, invoice-on-delivery variants `payments.sql:540-560`) assumes invoice can come from delivery events — minimal scope says invoice at confirmation only; these writers must be inert or removed for new orders.
- Handover interlock in reversal (`audit_fixes.sql:994-1002`) blocks reversing a rep cash payment whenever any handover is open/disputed — safe to keep, but it will surface as "cannot reverse" in tests/demo flows.
- Manager-own-payment rule + `may_reverse` in `office_salon_payments` are DB-enforced; any UI change must respect them (components/salon-payments.tsx:45).

## Tests
- `supabase/tests/payments.test.ts` (74 KB): append-only/audit, allocation guard, geofence flags, idempotency, cap.
- `supabase/tests/audit-fixes.test.ts` (~:665, :1212, :1298, :1348): D-48 reversal — manager-not-own, cash holder choice, handover interlock, verifier list.
- `supabase/tests/office-cash.test.ts`: office pool, `office_record_cash`, cap reps.
- `supabase/tests/receivables-ageing.test.ts`: ageing buckets vs allocations (reversal-aware).
- `supabase/tests/delivery-approval.test.ts`: delivery→invoice/status writers (will need descope rework).
- Also `verifier-attacks.test.ts:274,354` (office_reverse_payment gate), `rls-matrix.test.ts`.
