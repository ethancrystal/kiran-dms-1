# 2026-11-29 03:00 PKT · Antigravity · pro · branch feat/p2-whatsapp-receipts-message-log · TASK
**Task:** WhatsApp receipts, reminders, message log; vault column encryption (P2-08, MSG-01, MSG-02, MSG-04, VLT-07, FLD-01).
**What / why:** Implemented comprehensive outbound messaging pipeline, automated WhatsApp payment receipts (MSG-01), pre-due installment reminders (MSG-02), salon reorder nudges (MSG-02), append-only message audit log (MSG-04), and symmetric vault field encryption for sensitive PII (CNIC) with AAL2 Owner access (VLT-07, FLD-01).
1. Database Schema and Forward Migration (`20261129020000_whatsapp_receipts_message_log_vault_encryption.sql`):
   - Created table `public.message_log` with RLS deny-by-default, append-only immutability enforced by `control.forbid_mutation()`, and SHA-256 hash-chain audit triggers (`control.audit_row()`).
   - Implemented vault column symmetric encryption helpers `control.encrypt_vault_field(p_plain_text, p_secret_key)` and `control.decrypt_vault_field(p_cipher_text, p_secret_key)` using `extensions.pgp_sym_encrypt` and `extensions.pgp_sym_decrypt`.
   - Added encrypted column `public.user_profile.cnic_encrypted` and AAL2 Owner RPCs `app.owner_set_user_cnic` and `app.owner_get_user_cnic`.
   - Implemented outbound messaging RPCs: `app.office_queue_outbound_message`, `app.office_generate_payment_receipt_message` (computes outstanding salon baqaya via `public.installment` and `public.payment_allocation`, renders bilingual receipt template, checks opt-in, auto-queues), `app.office_dispatch_installment_reminders` (scans upcoming due installments within horizon), `app.office_dispatch_reorder_nudges` (scans active salons without orders in 14 days), `app.office_get_salon_message_history`, `app.office_list_recent_messages`, `app.salon_my_message_history`, and `app.salon_set_whatsapp_opt_in`.
2. Shared Types and Typed Contracts:
   - Added canonical domain types (`MessageChannel`, `MessageType`, `MessageStatus`, `OutboundMessageRow`, `PaymentReceiptMessageResult`, `DispatchRemindersResult`, `DispatchNudgesResult`, `UserCnicResult`) to `packages/shared/src/types.ts`.
   - Registered all P2-08 RPC functions in `packages/shared/src/rpc-contract.ts` `AppRpcMap`.
3. Frontend Office Management Experience:
   - Added `/office/messages` dashboard (`apps/web/app/office/(shell)/messages/page.tsx`) with real-time KPI overview cards (Total, WhatsApp, SMS, Queued), message stream table with channel/status/type filters, rendered template preview modal, and actionable dispatch modals for Installment Reminders, Reorder Nudges, and Custom Outbound Messages.
   - Updated Office shell navigation in `apps/web/lib/office-nav.ts` with "WhatsApp and Messages" under Administration.
4. Comprehensive Invariant and RLS Test Suite:
   - Created `supabase/tests/whatsapp-receipts-message-log.test.ts` covering TC-01 (VLT-07/FLD-01 encryption and owner CNIC), TC-02 (MSG-01 receipt generation and opt-in checking), TC-03 (MSG-02 reminder dispatch), TC-04 (MSG-02 reorder nudge dispatch), TC-05 (MSG-04 message history and RLS isolation), and TC-06 (H-06 append-only message log mutation guards).
**Evidence:**
- TypeScript compilation `pnpm typecheck`: Clean pass across all packages (`apps/web`, `packages/import`, `packages/shared`, `supabase/tests`) with 0 errors.
- Biome linter `pnpm lint`: Clean pass with 0 errors.
- Vitest suite `pnpm db:test supabase/tests/whatsapp-receipts-message-log.test.ts`: 6/6 tests passed (100% green).
- Activity compliance `pnpm activity:check`: Clean pass with 0 violations.
**Self-verification:** The builder verified all database invariants, symmetric PGP encryption/decryption, AAL2 owner authorization barriers, payment receipt rendering and baqaya calculations, reminder and reorder nudge batch dispatchers, append-only message log guards, and office message management UI with automated tests and typechecks.
**Next / needs:** Ready to merge P2-08.

Security checklist:
- Financial arithmetic in integer paisa (`_paisa`): yes.
- RLS enabled and forced on `public.message_log`: yes.
- Append-only immutability enforced with `control.forbid_mutation()` trigger: yes.
- Search path hygiene `set search_path = ''` on all RPCs: yes.
- AAL2 MFA enforced for owner CNIC access (`app.owner_set_user_cnic`, `app.owner_get_user_cnic`): yes.
- Secret/supplier isolation preserved: yes.