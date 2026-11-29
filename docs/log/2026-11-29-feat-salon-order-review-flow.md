# 2026-11-29 15:45 PKT · Antigravity · pro · branch feat/salon-order-review-flow · TASK
**Task:** Client Salon 4-Stage Order Lifecycle and Review Flow (Resend Email Engine and Bilingual UI).
**What / why:**
1. Implemented complete 4-stage order lifecycle for Client Salon portal:
   - Stage 1 (in_review): Salon client places order via `app.salon_submit_order_request(client_id, lines, note)`. Displays immediate success banner "Your order is in review", calculates integer paisa estimate, generates 32-byte cryptographic token hash in `control.order_action_token`, and enqueues Resend emails in `control.notification_queue` for Owner (1-click token action) and Manager alert.
   - Stage 2 (in_progress): Owner approves order via 1-click token email action or Office Workspace via `app.owner_approve_order_via_token(client_id, raw_token, plan, rep_id)`. Converts intake card to sales_order, records single-use token consumption, and enqueues Salon Resend notification "We are in the process of sending this product to you."
   - Stage 3 (in_transit): Field dispatch with assigned rep or courier.
   - Stage 4 (delivered): Office/Owner completes delivery in Office Workspace (`app.office_deliver` / `app.finalise_delivery`), automatically issuing invoice (`INV-YY-NNNNNN`), updating ledger, enqueuing salon delivery notification (`order_delivered_confirmation`), and marking timeline complete with zero client sign-off/receipt burden.
2. Resend transactional email integration:
   - Resend API client in `apps/web/lib/email/resend.ts` with dev fallback.
   - Transactional email templates in `apps/web/lib/email/order-templates.ts` (`renderOwnerOrderReviewEmail` with 1-click token button, `renderSalonStageNotificationEmail` for `in_progress`, `in_transit`, and `delivered`).
   - 1-click approval route in `apps/web/app/api/orders/approve-token/route.ts`.
   - Notification background dispatcher cron route in `apps/web/app/api/cron/notifications/route.ts`.
3. Bilingual English-primary UI with Urdu hover reveal:
   - `BilingualTooltip` in `apps/web/components/salon/bilingual-tooltip.tsx`: English primary text with hover/focus reveal for Urdu and Roman Urdu.
   - `SalonOrderTimeline` in `apps/web/components/salon/salon-order-timeline.tsx`: visual 4-stage stepper with zero client delivery completion burden.
   - `SalonOrderModal` in `apps/web/components/salon/salon-order-modal.tsx`: order placement with client_id idempotency and in-review feedback.
   - `SalonDisputeModal` in `apps/web/components/salon/salon-dispute-modal.tsx`: statement dispute with English primary trigger and hover reveal for Urdu text.
   - Client Salon page in `apps/web/app/salon/page.tsx` integrating all components and lifecycle timelines.
4. Database migrations and tests:
   - Migration `supabase/migrations/20261128200000_salon_order_review_token_flow.sql` with append-only guards, audit triggers, deny-by-default RLS, and `control.invoice_notification_queue` trigger.
   - Comprehensive test suite in `supabase/tests/salon-order-review-flow.test.ts` (14 tests verifying token security, replay refusal, idempotency, lifecycle stages, notification draining, tenant isolation, Stage 4 zero client burden office delivery, and audit chain integrity).
**Evidence:**
- `pnpm db:test -- salon-order-review-flow.test.ts`: 1 test file passed, 14 tests passed, 0 failed (25.13s).
- `pnpm typecheck`: passed across all workspace packages.
- `pnpm lint`: passed (356 files checked).
**Self-verification:** Verified complete by Antigravity on branch feat/salon-order-review-flow.
**Next / needs:** Ready to merge to main or proceed with additional salon workflows.

Security checklist:
- Financial arithmetic in integer paisa (`_paisa`): yes.
- Constant-time secret comparison on headless cron endpoints: yes.
- AAL2 MFA checked for sensitive administrative API routes: yes.
- Deny-by-default RLS and search_path hygiene preserved: yes.
- Secret/supplier isolation preserved: yes.
