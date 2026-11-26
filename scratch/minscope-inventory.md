# Inventory mapping for the minimal-scope descope (stock upload, deduct-on-confirm, warehouses-only low stock)

Written by the inventory mapper (read-only session). Evidence: current branch `fix/outbox-tried-assertion`, files read 2026-11-27. No builds/tests/DB commands were run; nothing here is executed verification — it is source reading with file:line citations.

## Exists

### 1. Stock model (migration `supabase/migrations/20261028050000_inventory.sql`)
- Enums: `stock_location_kind` ('warehouse','rep_bag','quarantine','damaged') line 29; `stock_movement_kind` ('receipt','issue_to_rep','sale','return_in','return_to_warehouse','quarantine', …) lines 30-33; `stock_issue_direction`/`stock_issue_status` lines 33-34.
- Tables: `stock_location` line 85 (one bag per rep, unique index line 99); `stock_movement` line 104 (append-only; from/to location shape checks lines 118-133); `stock_issue` line 143 (two-party rep issue); `stock_count` line 169; `reorder_rule` line 185 (manual reorder points); `demand_signal` line ~200.
- Append-only trigger + RLS (enable+force) for all eight tables, lines ~853-883; guards `control.stock_location_guard` line 240. Reps see own bag + active warehouses (policy `stock_location_select` line ~868); movements only where they touch the bag (line ~876).
- On-hand is computed, never stored: `app.on_hand(location, sku)` sums movements (lines ~795-811); `app.warehouse_availability()` lines ~770-793 (on_hand minus pending issues, warehouses only — grants line 917/919).
- Migration `20261121010000_stock_receipt_restock_suggestions.sql`: `app.office_receive_stock` (goods-in) lines 26-76 and `app.office_restock_suggestions` (INV-07 estimate) lines 78-136.
- Migration `20261122120000_stock_receipt_multiline_batch.sql`: fixes the single-use batch index to `(source_id, sku_id)` (the original `(source_id)`-only index broke every multi-line batch; see docs/log/2026-11-22-p1-45-goods-in-correction.md).
- Migration `20261122020000_operational_completion.sql`: `app.office_bulk_import_catalogue(p_client_id, p_rows jsonb, p_reason)` line 793 — upserts groups/products/SKUs/prices (1-500 rows, advisory lock + `catalogue_import_batch` idempotency lines 813-830) but does NOT receive stock (no `stock_movement` insert in the function; `stock_lot` at lines 1132+ is separate Phase 2/3 lot tracking).
- Migration `20261122030000_salon_catalogue_low_stock.sql`: `app.salon_catalogue` adds boolean `is_low_stock` (line 33: `app.on_hand(l.id,k.id) <= coalesce(r.reorder_point,5)`) — qualitative only, no quantities to salons.

### 2. RECEIVE paths today
- RPC: `app.office_receive_stock(p_client_id, p_location_id, p_lines, p_reason)` (`20261121010000` lines 26-76): office-only (`app.assert_office` line 34); reason 4-300 chars (lines 37-39); **already warehouses-only** — refuses `kind <> 'warehouse'` (lines 41-43); replay guard: exists() pre-check (lines 44-46) + partial unique index `stock_movement_one_batch_per_receipt on (source_id, sku_id) where source_type='stock_receipt'` (`20261122120000` lines 12-14) + unique_violation handler reported as replay (lines 68-71); one movement per line via `app.parse_lines` (lines 48-54).
- Screen A (goods-in): `apps/web/app/office/(shell)/stock/page.tsx` GoodsInForm — warehouse selector, SKU lines, batch id, calls the RPC at line 901; replay surfaced to the office (lines 37-59). Restock suggestions panel calls `app.office_restock_suggestions` (line 992).
- Screen B (sheet import): `apps/web/app/office/(shell)/products/upload/page.tsx` — CSV template download, browser parse, then PER ROW: `office_upsert_product` (~line 152), `office_upsert_sku` (~line 170), `office_set_sku_price` (~line 181); collected quantities go in ONE `office_receive_stock` batch (lines 190-225) targeted at the chosen warehouse.
- Pure logic: `apps/web/lib/sheet-import.ts` — column set + validators (lines 12-60), RFC-4180 `parseCsv` (line 66), `resolveSheet` matching against existing catalogue (lines ~280-360), deterministic row keys (FNV-1a `rowKey`, line ~375), batch id = sha-256 of file bytes as UUIDv8 (`batchIdOf`, end of file) so re-selecting the same file replays, not double-receives.
- API: `apps/web/app/api/import/parse/route.ts` — server-side xlsx/csv parse for owner/manager sessions (lines 73-79), returns validated rows (`BulkCatalogueRowSchema` / `BulkStockReceiptRowSchema` from `@kiran/shared`, lines 1, 125, 160); **parse only, writes nothing**.
- Bulk RPC exists and is tested but has no UI caller: `office_bulk_import_catalogue` is called only by `supabase/tests/operational-completion.test.ts` (lines 88-105) and pinned in `verifier-attacks.test.ts` line 265; `/api/import/parse` is called only by `apps/web/e2e/completion.spec.ts` line 37. The XLSX bulk screen is NOT wired.

### 3. DEDUCT path today (deduct on DELIVERY, not on confirm)
- The sale movement is written by `app.finalise_delivery` (`20261105140000_commission.sql` lines 295-297: `insert into public.stock_movement … 'sale', 'delivery', d.id` from the delivery location). The invoice is created in the same transaction (lines 298-302, `insert into public.invoice (number, delivery_id, …)`).
- Callers of `finalise_delivery` (all in `20261105130100_delivery_approval.sql`):
  - `app.office_deliver` lines 432 and 718-743 (office, from an active warehouse, line 734 check);
  - `app.office_approve_delivery` line 645 → calls at 679 (approves a rep's `delivery_submission`, D-32);
  - `app.rep_deliver` line 1064 keeps its signature but is refused/revoked (line 1074).
- Order confirm is separate and deducts nothing: `app.create_order` auto-confirms when credit/discount holds clear (`20261028090000_orders.sql` line 368) and `app.office_confirm_order` (`20261104090000_office_orders_cards.sql` line 472) — neither touches `stock_movement`.
- Status machine: `order_status` enum = `'draft','confirmed','partially_delivered','delivered','closed','cancelled'` (`20261028090000_orders.sql` line 20); `delivery_mode` ('bag_now','warehouse') line 21. Invoice is born WITH the delivery (`invoice.delivery_id` in `20261028100000_deliveries.sql` line 63), not at confirm.

### 4. LOW STOCK today (bags counted together with warehouses — B-31 f)
- `app.office_set_reorder_point` (`20261028050000_inventory.sql` line 735) writes `reorder_rule` (manual, INV-06).
- `app.low_stock()` lines 823-837: sums `app.on_hand` over `l.kind in ('warehouse','rep_bag')` (lines 829-831 and 835-837) and compares to `reorder_point`. Rep bags inflate the number.
- Office surface: `apps/web/app/office/(shell)/stock/levels/page.tsx` lines 62-63 reads `warehouse_availability` + `low_stock`.
- Salon-facing `app.salon_catalogue.is_low_stock` (`20261122030000` line 33) is per-location `on_hand <= coalesce(reorder_point,5)`; `catalogue-availability.test.ts` line 179 pins that stock held outside an active warehouse does NOT make a SKU available (quarantine/bag differs from warehouse availability — a nuance the descope must not break).

### 5. Tests covering this area (`supabase/tests/`)
- `inventory.test.ts`: catalogue/prices INV-01 (line 69), approval-gated adjustments (101), two-party bag issue CTL-05 (153), counts INV-05 (286), lost demand (319), reads + reorder points INV-04/06 (358), append-only integrity "no movement may leave a location below zero" (390, runs last).
- `stock-receipt-restock.test.ts` (7): receive into warehouse + audit chain (86), replay changes nothing (110), rep/anon/AAL1 refused (128), warehouse-only + bad input (144), estimate arithmetic (247), estimate wording (266), bounds + refusals (272).
- `stock-receipt-multiline.test.ts` (4): two-SKU batch lands (47), replay (66), overlapping SKU in a new batch (83), rep refused (98).
- `sheet-import-rpcs.test.ts` (3): product+SKU+price+receive and file-replay (65), role refusals (100), DB-side quantity refusal (116).
- `catalogue-availability.test.ts` (5): row shape/no quantities (128), receipt flips availability (155), non-warehouse stock ≠ available (179), outward empties it (193), role refusals (209).
- `operational-completion.test.ts` lines 88-105: bulk import idempotency/role.
- `delivery-approval.test.ts` line 354+ / `commission.test.ts` line 5: finalise_delivery is the single commission/invoice stamping point.
- `crm-attacks.test.ts` line 566: reorder-point refusal checks.

## Gap (against the descope)
1. **Deduct on confirm does not exist.** Every `sale` movement comes from `finalise_delivery` (commission.sql:295). Need: a deduct step in the confirm path (`app.create_order` orders.sql:368 / `app.office_confirm_order` office_orders_cards.sql:472) or a new confirm-time movement, source_type e.g. 'order', while `finalise_delivery` must stop deducting (or become a no-op on stock) so stock is not deducted twice.
2. **No 'invoiced' state and invoice is delivery-born.** `order_status` (orders.sql:20) has no `invoiced`/`partially_paid` values; `public.invoice` requires `delivery_id` (deliveries.sql:63) and is created only in `finalise_delivery` (also payments.sql:548, office_orders_cards.sql:796). Gapless numbering + issue-time snapshot totals + invoiced-at-confirm need a new invoice path; `invoice_snapshot`/`invoice_draft_version` (20261105220000) assume the delivery flow.
3. **Low stock counts bags.** `app.low_stock()` filters `kind in ('warehouse','rep_bag')` (inventory.sql:829,835). Warehouses-only = change both filters to `kind = 'warehouse'`; `stock/levels/page.tsx` needs no change (it just renders the function), but rep bag visibility on `/app/stock` (INV-04) stays as-is — separate read.
4. **Bulk/XLSX upload screen is unwired.** `/api/import/parse` (owner/manager, xlsx+csv, `stock_receipt` mode) and `app.office_bulk_import_catalogue` exist and are tested, but no page calls either (only e2e). The CSV per-row path (upload page) is the only wired upload today. The descope's "CSV or manual entry into warehouses only" is met by the CSV path; the parse API's `stock_receipt` rows still need a caller (likely per-SKU `office_receive_stock` or a bulk receipt RPC).
5. **Bulk import does not receive stock.** `office_bulk_import_catalogue` upserts catalogue only — opening-stock rows in a bulk file would need either the existing `office_receive_stock` batch (per file, as the CSV page does) or extending the bulk function.

## Will fight (current build that resists the descope)
- **Delivery-coupled stock + invoice:** `finalise_delivery` is simultaneously the sale-movement writer, invoice creator, commission stamp (D-31/D-38) and delivery-approval transaction; splitting deduction out without removing its insert double-deducts. Its callers (`office_deliver` ×2, `office_approve_delivery`, `office_approve_delivery`'s submission flow) all assume deduct-at-delivery.
- **Status machine:** `order_status` transitions are enforced forward-only with checks tying `confirmed_at`/`cancelled_at` to status (orders.sql:87-94) and deliveries set `partially_delivered`/`delivered`; adding `invoiced`/`partially_paid` touches the enum, its checks, and every reader (order cards, receivables ageing, dashboards).
- **Invoice schema:** `invoice.delivery_id` not null + `invoice_snapshot` hash-chain documents (20261105220000) assume an invoice exists only after a delivery; confirm-time invoicing needs a nullable delivery or a new table.
- **Restock suggestions read delivery-era history:** `office_restock_suggestions` counts outward `sale`/`issue_to_rep` movements (20261121010000 lines ~90-96) and open demand in statuses `'confirmed','partially_delivered'` — if confirmation starts consuming stock, "open confirmed demand" double-counts against on-hand.
- **Tests that pin delivery-time deduction:** `delivery-approval.test.ts`, `commission.test.ts` (rate stamped at delivery approval), `inventory.test.ts` integrity test (on-hand from movements), `catalogue-availability.test.ts` line 193 (outward movement empties availability) — moving deduction to confirm changes the movement's source_type/location and these assertions.
- **Bag model stays:** `stock_issue` two-party flow, bag limits (CTL-05), daily closes are all live; the descope only defers bags — nothing may delete the bag tables, but `low_stock` leaving them will make bag-only SKUs (a rep holding all units) report low from the warehouse view.

## Tests (what exists / what the descope needs)
- Existing coverage named above; `pnpm db:test -- -t "<name>"` runs a single file (SPEC.md §6 order).
- Needed for the descope: (a) confirm-time deduction test — order confirmed creates `sale` movements from a warehouse exactly once, replay-safe via client_id; (b) finalise_delivery no longer deducts (or an explicit double-deduction negative test); (c) `low_stock` warehouses-only: a full rep bag + empty warehouse reports low; (d) bulk/stock-receipt parse API + `office_bulk_import_catalogue` UI wiring tests; (e) invoice-at-confirm: gapless numbers, snapshot totals, no delivery row.
