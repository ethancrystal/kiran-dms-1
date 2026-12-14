# 2026-12-07 23:20 PKT · CodingEngine · gemini · salon-order-history-and-search · TASK
**Task:** P1-23 (SAL-12, ORD-01; add Order History tab with search and date-range filtering plus catalogue product search bar on /salon)

**What / why:**
1. Added pure client-side filtering and Asia/Karachi date-key helpers in apps/web/lib/salon/portal-filters.ts (`karachiDateKey`, `filterCatalogueItems`, `filterOrderHistory`, `orderHistorySummary`) and 9 unit tests in apps/web/lib/salon/portal-filters.test.ts covering UTC-to-PKT midnight boundaries, inclusive date ranges, inverted date ranges, case-insensitive SKU code and multi-word product name search, and integer paisa totals.
2. Updated apps/web/app/salon/page.tsx and apps/web/app/globals.css:
   - Added Overview and Order History tabs (`role="tablist"` / `role="tab"`, `hidden` panels preserving in-progress inputs) at the top of the ready salon portal plus a quick jump button in My orders.
   - Built the dedicated Order History view (`OrderHistory`) supporting search by order ID, SKU code, product name, status, or plan alongside inclusive Karachi From/To date filters, validation when From date follows To date, tabular-numeral totals, expandable 4-stage `SalonOrderTimeline`, and empty/reset states.
   - Added a search bar (`data-testid="catalogue-search"`) with Clear/reset affordances to the Products section in `Shop` so salon users can filter items by code or name alongside the existing low-stock filter without altering INV-12 availability rules or breaking default portal flows.

**Evidence:**
- `npm --workspace=@kiran/web run test`: passed (21 test files, 149 tests passed, including `lib/salon/portal-filters.test.ts` 9/9).
- `npm run typecheck`: passed (exit 0).
- `npm run lint`: passed (`biome ci` checked 430 files, 0 errors; 97 pre-existing warnings, 0 in changed files).
- `npm run build`: passed (Next.js 16.5.0 webpack + Serwist `/sw.js`, `/salon` static route compiled).
- `node scripts/service-role-scan.mjs --bundle apps/web/.next/static`: passed (444 files scanned, 0 leaks).
- `node scripts/coverage/check.mjs`: passed (120 rows, 179 doc 03 ids, 77 routes covered, 0 uncovered).
- Not run in container: Playwright browser E2E (`e2e/salon-portal.spec.ts` / `e2e-stack/office.spec.ts`; Chromium and live Supabase not present in sandbox) and `activity:check` (`.git` absent in snapshot).

**Next / needs:** Run Playwright E2E and `pnpm activity:check` in a full Git checkout with Chromium and local Supabase running.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13) (n/a, client UI filtering over existing `salon_my_orders` and `salon_catalogue` RPC data only)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) (n/a)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) (preserved; no mutation RPCs changed)
[x] Audit trigger present; hash chain verifies (H-17) (n/a)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) (INV-12 availability-only display preserved)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15) (n/a)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
[x] Docs match code; deviations logged (H-25)
[x] Tests actually run; real results recorded (H-23, H-24)