# Orders area — minimal-scope (no-delivery) gap analysis

Scope authority: MJ's Phase-1 descope — Draft → Confirmed → Invoiced → Paid / Partially paid, NO delivery
states; invoice generated at confirmation; inventory deducts at confirmation; payments recorded and
reversible (Rs 10,000 rule). All paths below are repo-relative. Read-only analysis; nothing was executed
(no builds/tests/db per brief).

## Exists (verified)

### 1. Status machine
- Enum `public.order_status` = `('draft','confirmed','partially_delivered','delivered','closed','cancelled')`
  — supabase/migrations/20261028090000_orders.sql:20. **No `invoiced`, no `paid`/`partially_paid` values.**
- Order-level transition guard trigger — 20261028090000_orders.sql:157-169 (re-created identically in
  20261104090000_office_orders_cards.sql:119-131): allowed pairs are
  draft→confirmed, draft→cancelled, confirmed→cancelled, confirmed→partially_delivered,
  confirmed→delivered, partially_delivered→delivered, delivered→closed.
  Rows are immutable after cancelled/closed (orders.sql:157-159).
- Table CHECK constraints tie status to timestamps/holds — orders.sql:87-94 (`status='draft'` iff
  confirmed_at/cancelled_at null; confirm refused while `hold_discount` pending).
- Status movers (all `security definer` in `app`):
  - `app.evaluate_order(p_order_id)` — 20261028090000_orders.sql:332; current body
    20261104090000_office_orders_cards.sql:436. Only acts on `draft` (line 446). Computes credit hold
    (`blocked` / `plan_not_allowed` / `over_limit`, 453-455) and discount hold (457-465); when both clear,
    sets `status='confirmed', confirmed_at=now()` (office_orders_cards.sql:471-472) and moves salon stage
    (474-481). Maker/checker on discount: approval.maker_id must equal `o.created_by`
    (office_orders_cards.sql:458; header note line 28).
  - `app.build_order(...)` — internal engine, no grant (office_orders_cards.sql:485-487); current body
    20261105110000_catalogue_prices.sql:349. Creates the order as `draft` and calls evaluate_order
    (catalogue_prices.sql:437).
  - `app.office_create_order(p_client_id, p_salon_id, p_plan, p_lines, p_assigned_rep_id, p_visit_id,
    p_card_version)` — 20261105150000_requests_portal.sql:465-531 (p_card_version staleness, line 24).
    Grants to authenticated: requests_portal.sql:769.
  - `app.create_order` (old rep path) — refuses every caller since 20261104090000 (header line 26;
    re-created refusal at office_orders_cards.sql:940). Reps no longer order directly.
  - `app.cancel_order(p_order_id, p_reason)` — current body 20261105130100_delivery_approval.sql:750-775:
    office on draft/confirmed, rep only own draft; writes approval + order cancel fields.
  - `app.office_close_order(p_client_id, p_order_id, p_reason)` — 20261122020000_operational_completion.sql:390:
    refuses unless `status='delivered'` (line 426: "only a delivered order can be closed") and requires zero
    outstanding on the invoice(s) (435-442); sets `closed` (443). Writes append-only `public.order_closure`.
  - Delivery movers: `app.finalise_delivery` — 20261105130100_delivery_approval.sql:280 (guard
    `status in ('confirmed','partially_delivered')` at 301; sets delivered/partially_delivered at 369;
    invoice insert at 364); `app.rep_submit_delivery` — delivery_approval.sql:489 (rep delivery is a
    pending submission the office approves, header lines 23-25; office approval at 638-681 calls
    finalise_delivery). Older copies of the same status writes: 20261028100000_deliveries.sql:130-189,
    20261103154528_payments.sql:488-556, 20261104090000_office_orders_cards.sql:736-801,
    20261105140000_commission.sql:238-308.

### 2. Creation paths
- **Rep order card:** `app.rep_create_card` — 20261104090000_office_orders_cards.sql:497 (note-only) and
  20261105150000_requests_portal.sql:280 (with lines, versioned). Cards are NOT orders (ORD-14, D-30, D-34).
- **Salon portal:** the salon submits a *request* (`order_intake_card`, `submitter_kind='salon'`) —
  requests_portal.sql:46, salon cancel at 641; there is **no salon-side order RPC**. Conversion to an order
  happens only in the office: `office_create_order` sets `source_channel='salon_portal'` for salon-submitted
  cards (requests_portal.sql:516, 705). Storefront catalogue is read-only pricing
  (20261111010000_storefront_catalogue.sql:2 — "No price column: the public price is sku.list_price_paisa").
- **Office:** `app.office_create_order` → `app.build_order` (requests_portal.sql:531 →
  catalogue_prices.sql:349).

### 3. Pricing and discounts
- List price: `public.sku.list_price_paisa`; changes only via `app.office_set_sku_price`
  (20261105110000_catalogue_prices.sql:188; append-only `public.sku_price_change`, via-check line 60).
- Per-salon price: `app.office_set_salon_price` — catalogue_prices.sql:246 (owner or manager, approved
  salons only, at most the list price — header line 16).
- Line pricing in `app.build_order`: a line without an explicit price takes
  `coalesce(unit_price, app.salon_price(salon,sku), sku.list_price)`; a line may not exceed the list price;
  a salon price above list is refused with the SKU named — catalogue_prices.sql:363-386. Lines snapshot
  `list_price_paisa` and `unit_price_paisa` per line (insert at ~411-419).
- Discount approval thresholds: config key `approval.discount.owner_above` =
  `{"pct":10,"paisa":500000}` (20261024223304_foundation.sql:788, "doc 13 §9: >10% or > Rs 5,000 per
  order"; matrix row docs/13-anti-fraud-controls.md:133). In build_order: discount>0 and not the owner's
  own → missing/malformed threshold or `disc*100 > sub*pct` or `disc > paisa` sends the approval to the
  **owner**, else the **manager**; maker is the caller (created_by) via `app.request_approval` —
  catalogue_prices.sql:394-407. Checker ≠ maker enforced in control (foundation.sql:120); the owner's own
  office-order discount is auto-approved (`discount_by_owner`, catalogue_prices.sql:369-370, MJ 2026-11-04).
  `evaluate_order` re-checks the approval (kind, subject, maker, total) before confirming —
  office_orders_cards.sql:457-465.

### 4. Invoicing and payments (today)
- Invoice rows are created **only inside delivery finalisation** — `insert into public.invoice` at
  20261028100000_deliveries.sql:184, 20261103154528_payments.sql:548,
  20261104090000_office_orders_cards.sql:796, 20261105130100_delivery_approval.sql:364,
  20261105140000_commission.sql:302. Gapless numbering + issue-time snapshot exist:
  `public.invoice` / `app.invoice_document` (20261101100000_invoice_document.sql:113) and
  `public.invoice_snapshot` with doc_hash (20261105220000_invoice_composer_signature.sql:574-583).
- `app.record_payment` — 20261103154528_payments.sql:283: idempotent on client_id (325-342), geofence/
  timing flags for reps (344-360), allocation against `app.installment_state(salon)`
  (payments.sql:264; per-installment paid/remaining/overdue, 230-247). **Refuses when the salon owes
  nothing** — payments.sql:344-346 ("this salon owes nothing; advances are not built yet"). Owed is derived
  purely from invoices → no delivery ⇒ no invoice ⇒ no payment can ever be recorded.
- Reversal: `app.office_reverse_payment` — 20261105230000_audit_fixes.sql:952 (D-48); trigger
  `control.payment_reversal_guard` — audit_fixes.sql:683-688: a manager never reverses a payment they
  recorded themselves; threshold config `approval.payment_reversal.owner_above_paisa` = 1000000 paisa =
  **Rs 10,000** (foundation.sql:789, doc 13 §9) — matches the descope rule.

## Gap (against the minimal scope)
1. **No `invoiced` / `paid` / `partially_paid` status values** in `order_status`; "paid" exists only
   per-installment inside `app.installment_state`. Needs new enum values + CHECK/trigger updates.
2. **Invoice at confirmation:** invoice creation must move from `finalise_delivery` into the confirm path
   (`evaluate_order`/build_order post-confirm) with the existing gapless numbering and snapshot; today
   nothing creates an invoice without a delivery.
3. **Inventory deduct on confirm:** today stock deducts in delivery paths from a warehouse
   (20261028100000_deliveries.sql:245-265, finalise_delivery); confirmation deducts nothing.
4. **Salon direct order:** minimal scope says a salon places an order; today the salon can only submit a
   request the office converts. Either build a salon order RPC or explicitly keep request→convert.
5. **End-of-life for `closed`:** minimal flow ends at Paid/Partially paid; `office_close_order`'s
   delivered-only gate and the delivered→closed transition must be bypassed/repurposed or left unreached.

## Will fight the descope
1. **Payments deadlock (biggest risk):** `record_payment` refuses a salon with no outstanding
   (payments.sql:344-346), and outstanding is computed only from invoices created by delivery. Until the
   invoice is generated at confirmation, the minimal flow can confirm but never get Paid.
2. **Transition trigger + CHECKs:** the guard trigger (orders.sql:167-169) has no draft→invoiced,
   confirmed→invoiced or invoiced→paid transitions; adding statuses requires a migration that recreates the
   trigger and relaxes the timestamp CHECKs (orders.sql:87-94). Anything updating status directly is refused.
3. **`office_close_order` gate** (`status <> 'delivered'` → 55000, operational_completion.sql:426) and the
   salon-stage logic counting `status in ('delivered','closed')` in `evaluate_order`
   (office_orders_cards.sql:476) — the counts will read 0 in a no-delivery world.
4. **`order_steps_projected`** (operational_completion.sql:450) and order-steps/reminder views
   (20261111020000_order_steps_reminders.sql:129-145) project delivery-based steps and `hold_discount`
   gates; UI will show steps that can never fire.
5. Office overview/labels branch on delivered/partially_delivered
   (20261105230000_audit_fixes.sql:1616-1819) — cosmetic but must be re-pointed.

Delivery states can stay in the DB unreached: the trigger *permits* draft→confirmed with no delivery
(orders.test.ts:398 "a cash order at list price is confirmed at once" proves it); nothing *forces*
delivered. The blockers are the missing invoice-at-confirm and the payment deadlock, plus the enum/trigger
work for the two new statuses.

## Tests
- supabase/tests/orders.test.ts — credit/limits, rep-path refusal (362), office confirm control (398-451).
- supabase/tests/office-orders.test.ts, office-order-access.test.ts — office_create_order, territory/RLS.
- supabase/tests/order-cards.test.ts, requests-portal.test.ts — rep_create_card, salon request→convert.
- supabase/tests/delivery-approval.test.ts — rep_submit_delivery/finalise_delivery/approval flow.
- Adjacent: payments.test.ts (record/reverse), operational-completion.test.ts (office_close_order),
  order-steps-reminders.test.ts, invoice-document.test.ts, invoice-composer-signature.test.ts.
