# 2026-11-30 03:06 PKT · Antigravity · pro · branch feat/salon-order-review-flow · TASK
**Task:** Slice 2.4: Consolidated Batch Dispatch Manifests (`MAN-YY-NNNNNN`) and KH Enterprises Professional Catalog and Warehouse Stock Seeder.
**What / why:**
1. Consolidated Batch Dispatch Manifests (`MAN-YY-NNNNNN`, Slice 2.4):
   - Database Migration (`supabase/migrations/20261130090000_consolidated_dispatch_manifests.sql`):
     - `public.dispatch_manifest`: Append-only manifest tracking `manifest_number` (`MAN-YY-NNNNNN` gapless sequence), status (`draft`, `dispatched`, `completed`, `cancelled`), vehicle type (`motorbike`, `van`, `courier_third_party`), courier details, departure/arrival timestamps, integer paisa sums (`total_declared_value_paisa`, `total_cod_amount_paisa`), total weight grams, and cryptographic SHA-256 seal.
     - `public.dispatch_manifest_order`: Joining orders into manifests with sequence number, verified weight, and COD amount. Partial unique index `uq_manifest_active_order` prevents assigning active orders to multiple concurrent manifests.
     - 6 security definer RPCs with search path pinned: `app.create_dispatch_manifest`, `app.add_order_to_manifest`, `app.remove_order_from_manifest`, `app.dispatch_manifest`, `app.complete_manifest`, and `app.cancel_dispatch_manifest`.
     - Strict RLS: Deny-by-default, Office manager/owner full operational controls, Salon users limited to reading manifests for their own orders via `salon_membership`.
   - Domain Math and Verification (`apps/web/lib/dispatch-manifest.ts`):
     - Pure functions: `formatManifestNumber`, `calculateManifestTotals`, `estimateOrderWeightKg`, `isMotorbikeOverweight`, with `MOTORBIKE_MAX_WEIGHT_KG = 15`.
     - Unit tests (`apps/web/lib/dispatch-manifest.test.ts`): 4 of 4 tests passed.
   - UI Components:
     - `apps/web/components/dispatch-manifest-modal.tsx`: Dispatch wizard with courier/vehicle selection, live motorbike overweight warnings (over 15 kg), and order multi-select.
     - `apps/web/components/dispatch-manifest-sheet.tsx`: Dual-format printable manifest (A4 landscape and 80mm ESC/POS thermal), custody handover signature lines, and QR verification seal.
     - `apps/web/app/office/(shell)/deliveries/page.tsx`: Back-office manifest manager tab.
2. KH Enterprises Professional Catalog and Warehouse Stock Seeder:
   - Migration (`supabase/migrations/20261130093000_seed_kh_enterprises_stock.sql`) and Catalog spec (`scripts/lib/kh-catalogue.mjs`, `scripts/lib/kh-catalogue.d.mts`):
     - All 31 SKUs across 5 product groups from KH Enterprises Professional Price List (Effective 1st October 2025): Lunex Keratin System (Shampoo, Botox, Strong, Zero variants), Lunex Home Care (Sulphate-Free, Serums, Masks), Kits (Botox, Strong, Zero, Coca Nut, Nano Plastia, Straight Smooth Silk), Rica Wax (800ml Flavours, Face Wax Double Tray), and Mocheqi Musk (Tubes, Developers, Blonder, Shampoos, Conditioners, Repair Masks, Serums, Rebonding Kits).
     - Exact prices in integer paisa (e.g. Lunex Botox 1000ml = 14,000 PKR = 1,400,000 paisa; Rica Face Wax = 3,300 PKR = 330,000 paisa; Mocheqi Colour Tube = 850 PKR = 85,000 paisa).
     - Initial stock lot and warehouse inventory movement of exactly 1 quantity for each SKU in the central warehouse, establishing non-zero inventory for order, billing, and stock allocation tests.
   - Database Invariant Test (`supabase/tests/kh-inventory-stock.test.ts`):
     - Verified all 31 SKUs exist with exact integer paisa prices, exact stock of 1 unit in warehouse, and append-only trigger enforcement on `public.stock_movement` and `public.stock_lot`.
     - 8 of 8 tests passed.

**Evidence:**
- `pnpm db:test supabase/tests/kh-inventory-stock.test.ts`:
```
Test Files  1 passed (1)
     Tests  8 passed (8)
  Duration  42.99s
```
- `pnpm --filter @kiran/web test lib/dispatch-manifest.test.ts`:
```
Test Files  1 passed (1)
     Tests  4 passed (4)
```
- `pnpm agent:preflight`: Passed (exit code 0).
- `pnpm activity:check`: Passed (exit code 0).
- `pnpm typecheck`: Clean across `packages/shared`, `packages/import`, and `apps/web`.

**Self-verification:** Verified by Antigravity on branch feat/salon-order-review-flow. Both Slice 2.4 and KH Enterprises Catalog and Stock seed migration are applied, tested, and verified green.

**Next / needs:** Implement Slice 3.1: Bank Reconciliation Automated Rule Engine and Web Worker Statement Parser with Maker not equal to Checker hardening.

Security checklist:
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08)
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
