# 2026-12-01 12:30 PKT · Antigravity · pro · branch feat/kh-27-products-initial-stock · TASK
**Task:** Seed 27 KH Enterprises professional salon products with 10 units initial stock lot, generate product images with asset fallback, add searchable filter to order forms, and verify via headless Chromium E2E suites.
**What / why:**
1. 27 Product Catalog and Initial Inventory Ingestion:
   - Updated scripts/lib/kh-catalogue.mjs to accurately specify all 27 professional salon items across 4 core groups (Lunex Keratin System [6], Lunex Home Care [2], Kits • Best Value [2], Mocheqi Musk [17]).
   - Seeded 10 units initial warehouse lot stock per SKU (LOT-2025-10, expiring 2027-10-01) with integer paisa pricing strictly conforming to H-06.
   - Added forward-only migration supabase/migrations/20261201010000_seed_27_products_10_units.sql upserting product groups, products, SKUs, initial price history, append-only goods receipts (stock_movement), and stock_lot balances (10 units each in Main Central Warehouse).
2. Product Image Generation and Local Asset Fallback:
   - Generated 27 high-resolution 400x400 PNG visual product assets located at apps/web/public/products/{productId}/{imageUuid}.png adhering to the product_image_path_shape regex constraint.
   - Updated apps/web/lib/product-images.ts to gracefully fallback to local public directory paths when Supabase storage buckets are not provisioned locally.
3. Order Dropdown Search Enhancement:
   - Updated apps/web/components/order-form.tsx and apps/web/components/request-lines.tsx with real-time text filter inputs (e.g. searching by botox, 40 vol, serum, or SKU code), allowing operators to quickly locate items in 27+ SKU dropdowns.
4. Comprehensive Automated and Visual E2E Verification:
   - Updated supabase/tests/kh-inventory-stock.test.ts asserting 27 SKUs, 10 units stock-on-hand per item, and append-only movement invariants.
   - Executed headless Chromium Playwright lifecycle suite (apps/web/e2e/lifecycle.spec.ts) capturing visual evidence across Stock on-hand verification (Stage 1), Order creation (Stage 2), Dispatch manifest sealing and courier handover (Stage 3), and Printable invoice sheet billing (Stage 4).
   - Executed Owner/Manager Maker-Checker suite (apps/web/e2e/owner-manager.spec.ts) capturing Maker-Checker approvals, bag limits, franchise credit limits, and cryptographic Merkle audit digest.

**Evidence:**
- Database stock verification tests (pnpm db:test -- supabase/tests/kh-inventory-stock.test.ts):
```
 ✓ kh-inventory-stock.test.ts (8 tests) 738ms
 Test Files  1 passed (1)
      Tests  8 passed (8)
   Duration  28.12s
```
- Headless Chromium Lifecycle E2E suite (pnpm -C apps/web exec cross-env CI=1 playwright test e2e/lifecycle.spec.ts):
```
Running 1 test using 1 worker
  ✓  1 [chromium] › e2e\lifecycle.spec.ts:742:9 › Multi-stage DMS lifecycle › completes full end-to-end lifecycle (28.3s)
  1 passed (28.3s)
```
- Headless Chromium Owner/Manager E2E suite (pnpm -C apps/web exec cross-env CI=1 playwright test e2e/owner-manager.spec.ts):
```
Running 1 test using 1 worker
  ✓  1 [chromium] › e2e\owner-manager.spec.ts:608:9 › Owner & Manager Operational Suites › full owner-manager operational verification (23.7s)
  1 passed (23.7s)
```
- Visual Screenshot Artifacts Generated:
  - apps/web/artifacts/lifecycle/stage-1-stock-verified.png: Displays all 27 SKUs on-hand with 10 units each in Main Central Warehouse.
  - apps/web/artifacts/lifecycle/stage-2-order-created.png: Displays searchable order creation form and successful order submission.
  - apps/web/artifacts/lifecycle/stage-3-manifest-handover.png: Displays SHA-256 sealed dispatch manifest MAN-26-000001 and courier dispatch.
  - apps/web/artifacts/lifecycle/stage-4-invoice-sheet.png: Displays formal invoice INV-26-000001 with billing and receipt breakdown.
  - apps/web/artifacts/owner-manager/maker-checker-approval-workflow.png
  - apps/web/artifacts/owner-manager/owner-bag-limits-and-stock.png
  - apps/web/artifacts/owner-manager/franchise-credit-and-orders.png
  - apps/web/artifacts/owner-manager/executive-digest-and-merkle-audit.png
- TypeScript check (pnpm typecheck):
```
@kiran/shared:tsc: exit code 0
@kiran/web:tsc: exit code 0
@kiran/import:tsc: exit code 0
supabase/tests:tsc: exit code 0
```
- Biome check (pnpm lint):
```
Checked 405 files. No fixes needed.
```

**Self-verification:** Verified by Antigravity on branch feat/kh-27-products-initial-stock. All 27 professional catalog products seeded with exactly 10 units initial warehouse stock, verified by database tests, and validated in headless Chromium E2E runs covering stock verification, order creation, dispatch handover, and invoice billing.

**Next / needs:** Ready for review and merge.

Security checklist:
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08)
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
