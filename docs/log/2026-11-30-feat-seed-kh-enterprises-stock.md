# 2026-11-30 03:06 PKT · Antigravity · pro · branch feat/salon-order-review-flow · TASK
**Task:** Seed KH Enterprises Professional Price List (Effective 1st October 2025) and Record Initial Warehouse Stock (1 Unit per SKU).

**What / why:**
Implement forward-only migration, catalogue definition module, and invariant test suite to seed the complete KH Enterprises professional price list and initialize warehouse stock:
1. Migration `supabase/migrations/20261130093000_seed_kh_enterprises_stock.sql`:
   - Product Groups (5): `Lunex Keratin System`, `Lunex Home Care`, `Kits • Best Value`, `Rica Wax`, `Mocheqi Musk` into `public.product_group`.
   - Products (7): `Lunex Keratin System`, `Lunex Keratin System (Strong Variant)`, `Lunex Keratin System (Zero Variant)`, `Lunex Home Care`, `Lunex Professional Kits`, `Rica Wax Professional`, `Mocheqi Musk Professional` into `public.product`.
   - SKUs (31): All 31 SKUs across the 5 groups seeded into `public.sku` with exact integer paisa prices (`bigint`, 1 Rs = 100 paisa), exact unit types (`ml`, `g`), numerical `size_value`, active status, and initial price change tracking in `public.sku_price_change`.
   - Default Warehouse: Resolves active warehouse in `public.stock_location` (or initializes default warehouse).
   - Stock Movements: Records 1 unit receipt per SKU into `public.stock_movement` (`qty = 1`, `kind = 'receipt'`, `source_type = 'stock_receipt'`, `to_location_id = warehouse_id`, `actor_id = v_actor_id`).
   - Stock Lots: Records 1 unit lot per SKU into `public.stock_lot` (`qty = 1`, `lot_code = 'LOT-2025-10'`, `expires_on = '2027-10-01'`).
2. Catalogue Definition Modules:
   - `scripts/lib/kh-catalogue.mjs`: Central source of truth array constants `KH_GROUPS`, `KH_PRODUCTS`, `KH_SKUS`, `KH_INITIAL_STOCK_LOT`.
   - `scripts/lib/kh-catalogue.d.mts`: Complete TypeScript definitions for groups, products, SKUs, and stock lots.
3. Test Suite:
   - `supabase/tests/kh-inventory-stock.test.ts`: Verifies group existence, product branding, all 31 SKU paisa prices, price change logs, warehouse `app.on_hand` = 1, `stock_lot` tracking, append-only integrity on stock movements and lots, and role-based catalogue visibility (office vs rep).

**Evidence:**
- Database test suite (`pnpm db:test supabase/tests/kh-inventory-stock.test.ts`):
```
 ✓ kh-inventory-stock.test.ts (8 tests) 1119ms
   ✓ has seeded all 5 product groups with active status and default cycle days
   ✓ has seeded all 7 products with correct brand labels and active status
   ✓ has seeded all 31 SKUs with exact integer paisa prices and attributes
   ✓ records initial list price history in public.sku_price_change for each SKU
   ✓ has exactly 1 unit of initial stock on hand in the warehouse for each of the 31 SKUs
   ✓ has exactly 1 lot record in public.stock_lot with lot_code 'LOT-2025-10' and expires_on '2027-10-01' for each SKU
   ✓ enforces append-only integrity on stock movements and stock lots
   ✓ office can view catalogue and prices, whereas reps see only active catalogue items

 Test Files  1 passed (1)
      Tests  8 passed (8)
```
- Workspace typecheck (`pnpm typecheck`): Passed cleanly across all packages (`packages/shared`, `packages/import`, `apps/web`).
- Biome lint and format (`pnpm biome check supabase/tests/kh-inventory-stock.test.ts scripts/lib/kh-catalogue.mjs scripts/lib/kh-catalogue.d.mts`): Passed with 0 errors.
- Activity check (`pnpm activity:check`): Passed with 0 errors.

**Self-verification:** Verified by Antigravity on branch feat/salon-order-review-flow. All 31 SKUs from the KH Enterprises price list are verified seeded with exact integer paisa prices, 1-unit warehouse stock on hand, valid stock lots, and append-only/RLS controls.

**Next / needs:** Ready for downstream workflows (e.g. rep orders, warehouse dispatch manifests, and salon replenishment).

Security checklist:
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08)
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
