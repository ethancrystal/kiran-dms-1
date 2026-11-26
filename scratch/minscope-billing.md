# Billing area map vs minimal scope (invoice on order confirm, no signatures)

Read-only evidence pass. Branch `fix/outbox-tried-assertion`; all paths repo-relative; line numbers from the files as read 2026-11-27.
Log entry not kept: task is read-only except this file (shared batch context wins over ACTIVITY §4 for this pass; the implementing agent must log its own entry).

## Exists (verified)

### 1. Invoice insertion points — today, invoice is born only at delivery approval
Live insertion (after the create-or-replace chain, newest wins):
- `app.finalise_delivery` — defined `supabase/migrations/20261105130100_delivery_approval.sql:280`, replaced with commission stamps in `20261105140000_commission.sql:217`. The INSERT into `public.invoice` is at `20261105140000_commission.sql:301-305` (`values (app.next_doc_number('INV'), ...)` at :304). Callers: `app.office_approve_delivery` (`20261105130100_delivery_approval.sql:645`) approving a rep's pending submission, and `app.office_deliver` (`...delivery_approval.sql:718`).
- Superseded historical inserts (each `create or replace` replaced the previous): `20261028100000_deliveries.sql:184` (`app.deliver`), `20261103154528_payments.sql:550` (`app.deliver` v2), `20261104090000_office_orders_cards.sql:798` (`app.deliver` v3). `app.deliver` was dropped in `20261105130100_delivery_approval.sql:455`.
- No function inserts an invoice at order confirmation. `create_order` / `office_create_order` (`20261104090000_office_orders_cards.sql:327,369`) stop at `confirmed`; nothing links confirmed → invoice.

### 2. Invoice document machinery
- `public.invoice` table: `20261028100000_deliveries.sql:63-76`. Append-only trigger + no_truncate (:87-88), audit (:91), RLS enabled+forced (:285-286).
- `public.invoice_draft_version` table: `20261105220000_invoice_composer_signature.sql:24` (append-only :102, RLS :121).
- `public.invoice_snapshot` table: `20261105220000_invoice_composer_signature.sql:40` (append-only :104-105, RLS :123-124).
- `control.write_invoice_snapshot()` trigger, AFTER INSERT on invoice: `20261105220000_invoice_composer_signature.sql:568-580`; backfill :583-586. Snapshot doc built by `app.invoice_document_live` (same file, ~:455 onward), hashed into `doc_hash` (:592-604). Immutability: append-only trigger + audit chain; nothing updates the snapshot.
- `app.office_save_invoice_draft`: `20261105220000_invoice_composer_signature.sql:605` (idempotent on client_id, versions count up :644-646).
- `app.office_invoice_preview`: `20261105220000_invoice_composer_signature.sql:654`; reports `covers_everything_left` from the unused signed ack of exactly the remaining lines (~:395-417).
- `app.invoice_document`: `20261101100000_invoice_document.sql:113`, replaced `20261103154528_payments.sql:399`, again `20261104090000_office_orders_cards.sql:824` (payments overlay).
- `app.receipt_document`: `20261103154528_payments.sql:716`, replaced `20261105230000_audit_fixes.sql:825-827`.
- Installments written by trigger at invoice issue from `app.plan_schedule` (`20261103154528_payments.sql:13-14, 37-51`).

### 3. Gapless numbering
- `control.doc_counter`: `20261024223304_foundation.sql:151-157` — "Gapless numbering per financial year (1 July–30 June), ADM-03 / H-11"; no-delete trigger :436; no app policies (:746).
- `app.next_doc_number(p_doc_type)`: `20261024223304_foundation.sql:461`, replaced `20261103154528_payments.sql:576-589` — `insert ... on conflict (doc_type, fy) do update set last_no = c.last_no + 1 returning last_no`; number `INV-<fy>-<6 digits>`; fy via `app.fiscal_year` on Asia/Karachi date. Not granted to anyone directly (foundation.sql:780) — reachable only inside SECURITY DEFINER functions.
- Gapless is transactional: a refused delivery rolls back the counter (`20261028100000_deliveries.sql:14`).

### 4. Signature gate
- `control.invoice_signature_gate()`: `20261105220000_invoice_composer_signature.sql:423-451`; trigger AFTER INSERT on `public.invoice` :452-453.
- Logic: if `auth.uid() is null` → return (migration/fixture bypass only). Otherwise it hashes the delivered lines (`app.delivery_lines_hash`), finds the order's one undecided submission, and requires an unused `public.delivery_signature` with `outcome='signed'` and a matching `lines_hash`; if none, raises `55000` — refusing the invoice and the whole transaction. On success writes one `delivery_signature_use` row (one ack finalizes one delivery, once).
- Supporting tables, all append-only + RLS-forced (composer migration :46-147): `delivery_signature`, `delivery_signature_image`, `delivery_signature_access`, `delivery_signature_use`.
- `app.office_invoice_preview` reports signature coverage to the UI; the composer screen is `apps/web/app/office/orders/[id]/invoice/page` (route confirmed in `apps/web/.next/app-path-routes-manifest.json:48`; read-only build artifact evidence).
- Ack statement text: `app.delivery_ack_statement` (composer migration, ~:157).

### 5. Tax
- None. Grep for `tax|gst|vat|withhold` over `supabase/migrations` returns zero real matches (only words like "inactive"/"private"). No tax field, rate, or column exists anywhere.

### 6. Order status machine (today)
- `create type public.order_status as enum ('draft','confirmed','partially_delivered','delivered','closed','cancelled')` — `20261028090000_orders.sql:20`. Transition rows draft→confirmed / draft→cancelled :167 (also `20261104090000_office_orders_cards.sql:129`).
- Delivery paths set `delivered` / `partially_delivered` (`20261105140000_commission.sql:307`). No `invoiced`, `paid`, `partially paid` values.

## Gap (vs minimal scope)
1. No "invoice on order confirm": no function connects confirm → invoice; the only insertion point is delivery approval. Needs a new confirm-time issuance function (new migration).
2. No status path Confirmed → Invoiced → Paid/Partially paid: enum values and transition rows missing; `payments.sql` derives paid/outstanding from allocations but nothing stamps order status.
3. No tax anywhere — minimal scope doesn't demand one either; record as explicitly absent.
4. Delivery-less invoice impossible: `invoice.delivery_id uuid not null unique` (`20261028100000_deliveries.sql:66`) plus checks `invoice_delivered_by_set` (asserted in `supabase/tests/delivery-approval.test.ts:382-396`) and `invoice_rate_stamped` (`supabase/tests/commission.test.ts:276-305`) require a delivery, a `delivered_by` and a commission rate. A confirm-time invoice needs these nullable/made conditional (MJ-approved migration).

## Will fight (current build vs descope)
1. `control.invoice_signature_gate` — hard blocker. Every authenticated invoice INSERT without an unused signed ack of exactly those goods raises 55000. "No signatures" cannot ship with it in place. H-16 forbids silently disabling a control: the deferral needs an explicit MJ-approved DEVIATION — a forward migration dropping the trigger (recorded, rebuildable later from the composer migration), not a config switch; none exists today.
2. `invoice.delivery_id not null unique` and the delivered_by/rate checks — schema change required for delivery-less invoices.
3. Status enum lacks Invoiced/Paid; delivery functions also write `delivered` — but delivery flow is deferred, so those paths simply go dark.
4. Snapshot machinery survives as-is: `write_invoice_snapshot` fires on any invoice insert and snapshots from `invoice_document_live`, which reads `delivery` (`select * into d from public.delivery ...` — composer migration, `invoice_document_live` body) — a delivery-less invoice makes `d` null and the delivery keys of the document must be made conditional or the snapshot build breaks.
5. Rep-side `rep_deliver` / submission / ack screens and `office_attach_signature` flow become dead UI if nothing signs; tests covering them must be adjusted, not deleted (no weakening: mark deferred).

## Tests
- `supabase/tests/invoice-document.test.ts` — document shape/snapshot reads.
- `supabase/tests/invoice-composer-signature.test.ts` — draft/preview/ack coverage, append-only drafts, signature privacy and use-once (describes at :260, :419).
- `supabase/tests/delivery-approval.test.ts` — approval → invoice → installments → status; `invoice_delivered_by_set` (:382-396).
- Gapless: `supabase/tests/crm-attacks.test.ts:930` (consecutive numbers), `:958` (failed delivery consumes no number), `supabase/tests/deliveries.test.ts:240-256`; append-only: `append-only-sweep.test.ts:129,166,213`.
- These four files will need edits for invoice-on-confirm and the dropped gate; the gapless and append-only assertions should carry over unchanged.
