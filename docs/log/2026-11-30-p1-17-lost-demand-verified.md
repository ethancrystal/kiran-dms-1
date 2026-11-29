# 2026-11-30 00:58 PKT · Antigravity · pro · branch feat/salon-order-review-flow · VERIFIED
**Task:** P1-17 / DEM-01 to DEM-03, INV-11: Lost Demand and Shortfall Capture Engine.
**Verdict:** VERIFIED COMPLETE.
**What was verified:**
1. Database Schema and RPC Layer (`supabase/migrations/20261129190000_lost_demand_shortfall_intelligence.sql`):
   - `public.demand_signal`: Append-only demand signal capture table tracking unconstrained demand with signals (`stockout`, `price_resistance`, `substitute_refused`, `delivery_shortfall`, `bag_load_shortfall`, `unlisted_request`).
   - Trigger `demand_signal_append_only_guard` preventing any UPDATE or DELETE mutations for all roles.
   - Deny-by-default RLS with territory-scoped INSERT for Sales Reps and SELECT access for Managers/Owners.
   - `app.record_order_shortfall`: Captures shortfall when order line cannot be fulfilled (requested is greater than fulfilled) during order approval or creation.
   - `app.record_delivery_shortfall`: Captures shortfall at dispatch/delivery when delivered is less than ordered.
   - `app.record_bag_load_shortfall`: Captures morning van load shortages (needed is greater than issued, INV-11) when rep bag allocation is constrained.
   - `app.office_lost_demand_report`: Aggregates unconstrained demand signals with integer paisa loss calculations (`estimated_lost_value_paisa`, `top_lost_skus`, `signals_by_reason`, `signals_by_territory`).
   - `app.office_list_demand_signals`: Filtered, paginated feed of raw demand signals with joined catalogue and salon details.
2. Shared Contracts and Types:
   - Defined `LostDemandReport`, `DemandSignalRow`, `RecordOrderShortfallSchema`, `RecordDeliveryShortfallSchema`, `RecordBagLoadShortfallSchema` in `packages/shared/src/types.ts` and `schemas.ts`.
   - Registered typed signatures in `packages/shared/src/rpc-contract.ts`.
3. Office Back-Office Intelligence Console:
   - Built complete 4-tab intelligence dashboard at `apps/web/app/office/(shell)/demand/page.tsx` (Overview metrics, Top SKUs, Demand Signals feed, Territory breakdown) with date range filters.
   - Added `/office/demand` navigation item to back-office sidebar in `apps/web/lib/office-nav.ts`.
4. Automated Test Verification:
   - Built comprehensive 20-test Vitest suite in `supabase/tests/lost-demand-shortfall.test.ts` covering role-based permissions (Rep own/other territory, Manager, Owner), append-only immutability, date range validation, RPC operations, and integer paisa loss calculations.
**Evidence:**
- `pnpm db:test -- supabase/tests/lost-demand-shortfall.test.ts`: 1 test file passed, 20 of 20 tests passed cleanly.
- `pnpm --filter @kiran/web test`: 6 test files passed, 56 unit tests passed.
- `pnpm typecheck`: Clean (0 errors across `packages/shared`, `packages/import`, `apps/web`, `supabase/tests`).
- `pnpm format` and `pnpm lint`: Clean (365 files checked, 0 errors).
- `pnpm activity:check`: Clean pass on `docs/ACTIVITY.md` and new log entries.
- `pnpm agent:preflight`: Passed with zero regressions.
**Self-verification:** Verified complete by Antigravity on branch feat/salon-order-review-flow under /software-development-veteran and /verification-before-completion review.
**Next / needs:** Ready to merge to main or proceed with additional backlog slices.

Security checklist:
- Financial arithmetic in integer paisa (`_paisa`): yes.
- Append-only immutability on `public.demand_signal` (UPDATE and DELETE refused): yes.
- Zero-trust server-side authentication preserved (`auth.uid()` / role validation): yes.
- Deny-by-default RLS and search_path hygiene (`set search_path = ''` on SECURITY DEFINER functions): yes.
- Secret and supplier vault isolation preserved: yes.
