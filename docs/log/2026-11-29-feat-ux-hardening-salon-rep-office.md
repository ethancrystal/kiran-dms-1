# 2026-11-29 22:12 PKT · Antigravity · pro · branch feat/salon-order-review-flow · TASK
**Task:** Progressive UX Hardening across Salon Self-Service, Field Rep PWA, and Office Back-Office Workflows.
**What / why:**
1. Salon Self-Service UX Refinements:
   - Attached Supabase Realtime subscriptions in `apps/web/app/salon/page.tsx` on `public.orders`, `public.order_requests`, and `public.product_dispute` for live order lifecycle stepper updates (`SalonOrderTimeline`).
   - Added live pulse tracking indicators and background visibility sync (25s interval).
   - Added client-side image compression (`apps/web/lib/camera-compress.ts`) with camera capture (`capture="environment"`) and image preview in `SalonProductDisputeModal` for 72-hour product claims.
2. Field Rep PWA Operations Hardening:
   - Added live online/offline connectivity indicator pill (`Online` vs `Offline / Weak Signal`).
   - Added contextual conflict resolution guidance banners for rep day state mismatches (`no_open_day` / `day_closed`).
   - Added batch retry (`Retry all`) and batch discard (`Discard all`) operations in `apps/web/app/app/outbox/page.tsx`.
   - Comprehensive unit test suite for camera compression in `apps/web/lib/camera-compress.test.ts`.
3. Office Back-Office Workflows Enhancement:
   - Created `apps/web/components/office-keyboard-shortcuts.tsx` supporting `?` (cheat sheet), `Esc` (modal dismiss), and `Alt+1`..`Alt+7` navigation jumps across Overview, Salons, Orders, Deliveries, Disputes, Reconciliation, and Statements.
   - Mounted `OfficeKeyboardShortcuts` globally inside `OfficeNav`.
   - Enhanced `apps/web/app/office/(shell)/reconciliation/page.tsx` with fast filter status pills (All, Unmatched, Matched, Deposits, Withdrawals) and live keyword search filter.
**Evidence:**
- `pnpm db:test -- supabase/tests/product-dispute-and-rep-followup.test.ts`: 23 tests passed.
- `pnpm --filter @kiran/web test`: 6 test files passed, 56 unit tests passed (including `camera-compress.test.ts`, `outbox/actions.test.ts`, `form-validation.test.ts`, `office-money-forms.test.ts`, `sheet-import.test.ts`, `invoice-pdf.test.ts`).
- `pnpm typecheck`: Clean (0 errors across `packages/shared`, `packages/import`, `apps/web`, `supabase/tests`).
- `pnpm format` and `pnpm lint`: Clean (0 errors).
- `pnpm activity:check`: Clean pass.
**Self-verification:** Verified complete by Antigravity on branch feat/salon-order-review-flow under /software-development-veteran and /verification-before-completion review.
**Next / needs:** Ready for stakeholder walkthrough and merge to main.

Security checklist:
- Financial arithmetic in integer paisa (`_paisa`): yes.
- Client-side validation and compression sanitize dimensions and MIME types: yes.
- Zero-trust server-side authentication preserved (`auth.uid()` / `AAL2`): yes.
- Deny-by-default RLS and search_path hygiene preserved: yes.
- Append-only guards and immutable ledgers intact: yes.
