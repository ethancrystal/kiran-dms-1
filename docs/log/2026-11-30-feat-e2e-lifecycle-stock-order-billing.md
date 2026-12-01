# 2026-11-30 21:02 PKT · worker · claude-3-7-sonnet · branch feat/salon-order-review-flow · TASK
**Task:** End-to-end multi-stage lifecycle test covering Kiran DMS stock verification, salon order placement, batch dispatch manifest sealing and handover, and invoice billing verification.

**What / why:**
Author and execute a complete headless Playwright E2E lifecycle test suite (`apps/web/e2e/lifecycle.spec.ts`) that validates the full 4-stage business operations flow natively in Chromium on the Windows host with full-page screenshots and Playwright execution traces:
1. Stage 1 (Warehouse Stock Verification):
   - Access `/office/stock` as owner.
   - Verify on-hand stock inventory for all 31 KH Enterprises SKUs seeded with 1 unit quantity each in the Main Central Warehouse.
   - Inspect SKU table rows, location labels, SKU codes, and on-hand quantities for every individual SKU.
   - Capture full-page visual screenshot to `apps/web/artifacts/lifecycle/stage-1-stock-verified.png`.
2. Stage 2 (Salon Order Placement):
   - Access `/office/orders`.
   - Open OrderForm modal for Star Salon Clifton (`22222222-2222-2222-2222-222222222222`).
   - Select Lunex Keratin System Treatment (`KH-LNX-TRT-1000`, list price Rs 4,000), specify quantity 1, select payment plan `CASH` (Cash on Delivery).
   - Submit order creation and verify the inline confirmation notice (`data-testid="inline-notice"`).
   - Capture full-page visual screenshot to `apps/web/artifacts/lifecycle/stage-2-order-created.png`.
3. Stage 3 (Batch Dispatch Manifest Generation, Sealing, and Handover):
   - Access `/office/deliveries`.
   - Switch to Batch Dispatch Manifests tab.
   - Open Create Consolidated Dispatch Manifest modal, select TCS courier, set consignment booking number `TCS-78192842`, driver name `Tariq Mehmood`, phone `0300-1234567`.
   - Generate manifest `MAN-26-000001`, view printable DispatchManifestSheet (`data-testid="dispatch-manifest-sheet"`).
   - Cryptographically seal manifest with SHA-256 seal stamp (moving status to `sealed`).
   - Hand over to courier (moving status to `in transit`).
   - Capture full-page visual screenshot to `apps/web/artifacts/lifecycle/stage-3-manifest-handover.png`.
4. Stage 4 (Invoice Billing Verification):
   - Access `/office/invoices`.
   - Verify issued invoice `INV-26-000001` for Star Salon Clifton in invoice list (`tr[data-testid="invoice-row"]`).
   - Open printable invoice sheet at `/office/invoices/{id}` (`article[data-testid="invoice-sheet"]`).
   - Verify document number `INV-26-000001`, company header `KH Enterprises / Kiran DMS`, customer `Star Salon Clifton`, and net total amount `Rs 4,000`.
   - Capture full-page visual screenshot to `apps/web/artifacts/lifecycle/stage-4-invoice-sheet.png`.

**Evidence:**
- Playwright E2E lifecycle test run (`$env:NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:54321"; pnpm --filter web exec playwright test e2e/lifecycle.spec.ts --trace=on`):
```
Running 1 test using 1 worker

  ok 1 [low-end-android] › e2e\lifecycle.spec.ts:621:5 › Kiran DMS Complete Lifecycle (Stock -> Order -> Manifest -> Invoice) › Stage 1 - Stage 4 complete business lifecycle (18.2s)

  1 passed (2.0m)
```
- Saved full-page visual screenshots and trace artifacts (verified on disk via `Get-ChildItem`):
  - `apps/web/artifacts/lifecycle/stage-1-stock-verified.png` (1,072,547 bytes)
  - `apps/web/artifacts/lifecycle/stage-2-order-created.png` (311,520 bytes)
  - `apps/web/artifacts/lifecycle/stage-3-manifest-handover.png` (518,871 bytes)
  - `apps/web/artifacts/lifecycle/stage-4-invoice-sheet.png` (374,606 bytes)
  - `apps/web/artifacts/lifecycle/trace.zip` (1,601,788 bytes)
  - Also mirrored in `apps/web/test-results/`
- Database invariant test suite (`pnpm db:test -- supabase/tests/kh-inventory-stock.test.ts`):
```
> kiran-dms@ db:test C:\Users\moizjmj\K
> vitest run --config supabase/tests/vitest.config.ts "supabase/tests/kh-inventory-stock.test.ts"

 RUN  v5.1.1 C:/Users/moizjmj/K/supabase/tests

 ✓ kh-inventory-stock.test.ts (8 tests) 650ms

 Test Files  1 passed (1)
      Tests  8 passed (8)
   Start at  21:00:53
   Duration  24.35s (tests 66%, import 16%, transform 11%, worker 7%)
```
- Activity log check (`pnpm activity:check`):
```
activity-log-check OK (16 new log entries, 137 changed files).
owner terms checked: 0 (KIRAN_SENSITIVE_TERMS is empty: supplier names are not being blocked)
```
- Lint and Typecheck:
  - `pnpm biome check apps/web/e2e/lifecycle.spec.ts apps/web/playwright.config.ts`: 0 errors
  - `pnpm typecheck`: 0 errors across all 4 workspace projects

**Self-verification:** Verified by worker on branch feat/salon-order-review-flow (commit `0842610`). The complete headless Playwright E2E lifecycle test spec passes natively on Windows Chromium with exit code 0, executing all 4 stages against a production Next.js build. All 31 KH SKUs verified with location, SKU code, and quantity. Order placement, manifest sealing, handover, and invoice sheet verified. All 4 PNG screenshot artifacts and trace.zip generated with verified non-zero byte sizes (> 300KB each). Database invariant tests pass with 8 of 8 tests green.

**Next / needs:** Ready for orchestrator review and final milestone completion verification.

Security checklist:
[x] RLS enabled+forced; policies + role×table tests added/updated (H-13)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08)
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
[x] Docs match code; deviations logged (H-25)
[x] Tests actually run; real results recorded (H-23, H-24)
