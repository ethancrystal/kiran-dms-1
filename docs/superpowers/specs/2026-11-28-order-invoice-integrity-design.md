# Design Spec: Commercial Order-to-Invoice Engine & Integrity Shield

**Date:** 2026-11-28  
**Topic:** Multi-Channel Order Placement, Strict Owner/Manager Invoice Issuance, Atomic Stock Movement, Dual-Control Approval, and Owner Anomaly Digest  
**Scope:** Minimal Coherent Scope (Slices M4, M7, integrating with M1, M2, M3, M5, M6)  
**Status:** Validated Design Spec (Updated with Explicit Owner/Manager Invoice Issuance Rule)  

---

## 1. Executive Summary & Objective

Kiran DMS operates on a strict **cash-only commercial model** in Phase 1 (no external online payment gateways). In accordance with business rules:

1. **Order Placement (Multi-Channel):**
   - **Office Owner & Manager:** Directly place orders for any approved salon via `app.office_create_order` (`/office/orders/new`).
   - **Client Salon:** Directly submits orders/requests via the Salon Portal (`/salon`) using `app.salon_create_request`.
   - **Field Rep:** Submits field orders on-site via the Rep PWA (`/app`) using `app.rep_create_order` / `app.rep_create_card` (scoped to assigned territory and active rep day).

2. **Invoice Issuance (STRICTLY Owner or Manager Only):**
   - **Invoices CANNOT be created or issued by Reps or Salons under any circumstances.**
   - All orders (regardless of who created them) land in the Office Review Queue.
   - **Only an Owner or Manager at AAL2** can review confirmed orders, select warehouse stock, and execute invoice issuance via `app.office_issue_order_invoice`.
   - Invoicing is a single atomic database transaction that allocates a gapless FY number (`INV-YYYY-XXXXX`), records append-only stock deduction (`public.stock_movement`, `kind = 'sale'`), freezes document line snapshots in `control.invoice_document`, and sets order status to `'invoiced'`.

---

## 2. Architecture & Surface Map

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                            FRONTEND SURFACES                                           │
│   [ Rep PWA: /app ]               [ Salon Portal: /salon ]            [ Office Console: /office ]      │
│   - Rep Field Order Intake        - Salon Self-Serve Cart Intake      - Direct Office Order Entry      │
│   - Territory Salons Only         - Statement of Account              - Intake Card Conversion Queue   │
│   - Offline Outbox Sync           - Official Receipt History          - Pre-Flight Invoicing & Stock   │
│   - Physical Cash Receipts        - Cash/Bank Deposit Instructions    - Dual-Control Approvals         │
│   - [NO INVOICING PERMISSION]     - [NO INVOICING PERMISSION]         - **EXCLUSIVELY ISSUES INVOICE** │
│                                                                       - Owner Anomaly Digest (AAL2)    │
└───────────────────┬───────────────────────────┬───────────────────────────────────┬────────────────────┘
                    │                           │                                   │
                    ▼                           ▼                                   ▼
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                       POSTGREST / APP RPC LAYER                                        │
│  • Field Rep Channel:       app.rep_create_order / app.rep_create_card (Order intake only)             │
│  • Salon Portal Channel:    app.salon_create_request / app.salon_edit_request (Order intake only)      │
│  • Office Channel (Direct): app.office_create_order(client_id, salon_id, plan, lines, ...)             │
│  • INVOICING (OWNER/MGR):   app.office_issue_order_invoice(client_id, order_id, from_location_id)       │
│  • Cash Ledger & Reversal:  app.office_record_payment, app.office_reverse_payment                      │
│  • Governance & Security:   control.decide_approval, app.owner_digest, app.reveal_phone                │
└───────────────────┬───────────────────────────┬───────────────────────────────────┬────────────────────┘
                    │                           │                                   │
                    ▼                           ▼                                   ▼
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                        DATABASE INVARIANT ENGINE                                       │
│  • public.sales_order, public.order_line (Idempotent client_id, status machine)                        │
│  • public.order_intake_card, public.order_intake_card_line (Append-only intake queue)                  │
│  • public.invoice, public.invoice_line (Gapless INV-YYYY-XXXXX, FY 1 Jul-30 Jun, Owner/Mgr ONLY)       │
│  • public.stock_movement (kind = 'sale', fail-closed stock guard)                                      │
│  • public.cash_ledger_entry, public.payment_allocation (Append-only ledger)                            │
│  • control.approval_request (Maker != Checker, single-use token)                                       │
│  • control.phone_reveal (Hard cap: 20 per rep day)                                                     │
│  • control.audit_event (SHA-256 hash-chained immutable audit log)                                      │
└────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Order Placement vs Invoice Issuance Authority

### 3.1 Order Placement Pathways

1. **Owner & Manager Direct Placement (`/office/orders/new`):**
   - **RPC:** `app.office_create_order(p_client_id, p_salon_id, p_plan, p_lines, p_assigned_rep_id, p_intake_card_id, p_card_version)`
   - **Permissions:** Owner or Manager at AAL2.
   - **Behavior:** Bypasses rep day and territory restrictions (office can serve any approved salon). Takes custom lines with office-typed or catalogue pricing.

2. **Client Salon Self-Serve Placement (`/salon`):**
   - **RPC:** `app.salon_create_request(p_client_id, p_lines, p_note)`
   - **Permissions:** Authenticated Salon Owner with proved email session.
   - **Behavior:** Salon chooses SKUs and quantities (prices are derived by the office pricing engine, R6). Submits to the office queue where managers review and 1-click convert into confirmed orders.

3. **Field Rep Placement (`/app/salons/[id]`):**
   - **RPC:** `app.rep_create_order` / `app.rep_create_card`
   - **Permissions:** Authenticated Rep on approved device with active rep day (`app.assert_rep_day_open`).
   - **Behavior:** Scoped strictly to salons in the rep's assigned territory (`app.rep_holds_salon`). Works seamlessly offline via the IndexedDB outbox.

---

### 3.2 Invoice Issuance Authority (Strictly Owner or Manager)

```
                       [ All Order Channels ]
          (Rep Field / Salon Portal / Direct Office)
                             │
                             ▼
                    [ public.sales_order ]
                    (status: 'confirmed')
                             │
                             ▼
      ═════════════════════════════════════════════════
      ║  INVOICE AUTHORIZATION GATE: OWNER / MGR ONLY ║
      ║  (Reps & Salons: 42501 Permission Denied)     ║
      ═════════════════════════════════════════════════
                             │
                             │ Executed via:
                             │ app.office_issue_order_invoice(client_id, order_id, loc_id)
                             ▼
              [ Single Atomic Database Transaction ]
              1. Verify order in 'confirmed' status
              2. Allocate gapless FY sequence (INV-YYYY-XXXXX)
              3. Check warehouse stock adequacy
              4. Insert append-only public.stock_movement (kind = 'sale')
              5. Freeze invoice lines in control.invoice_document
              6. Update order status to 'invoiced'
                             │
                             ▼
                   [ public.invoice Issued ]
                   (Printable A4 / PDF Generated)
```

---

## 4. Frontend Surface Specifications

### 4.1 Rep PWA (`/app`)
- **Order Entry (`/app/salons/[id]`):** Reps select catalog items, specify quantities and optional promotional discounts. Submitting enqueues a mutation in the offline outbox with visual badge (*"Saved offline"* vs *"Synced with office"*).
- **Order List & Status (`/app/orders`):** Reps view order statuses with human-readable badges (`Draft - Awaiting Office Review`, `Confirmed`, `Invoiced - En Route`, `Delivered`). Reps have no invoice generation buttons.
- **Cash Receipt View (`/app/receipts/[id]`):** Printable `ReceiptSheet` displaying rupee amounts, invoice allocations, remaining customer balance, and mandatory legal footer: *"This receipt is the only valid proof of payment."*

### 4.2 Office Console (`/office`)
- **Direct Order Entry (`/office/orders/new`):** Office managers and owners can select any active salon, add items, set cash plan, and place immediate orders.
- **Order Queue (`/office/orders`):** Lists incoming orders with filter tabs (`Pending Review`, `Ready to Invoice`, `Invoiced`, `Cancelled`).
- **Pre-Flight Invoicing Sheet (`/office/orders/[id]/invoice`):**
  - Live warehouse stock verification table with adequacy indicators.
  - Draft watermark and payment term details (`CASH`).
  - Action button: **"Issue Invoice & Deliver"** invoking `app.office_issue_order_invoice`.
  - Immediate post-issuance action bar: **"Print A4 Invoice"** (print CSS) and **"Download PDF"** (`/api/invoices/[id]`).
- **Dual-Control Approvals (`/office/approvals`):**
  - Displays hold requests with clear condition badges (`Discount Policy Hold`, `Credit Limit Hold`).
  - Self-approval disabled with tooltip: *"Maker cannot approve own request — awaiting another manager/owner"*.
- **Owner Anomaly Digest (`/office/digest`):**
  - Accessible strictly to Owner role at AAL2.
  - Displays real-time anomaly metrics: Rep Phone Reveals near/at cap (20/day), Cash Reversals by tier, Aged Overdue Receivables, and Audit Hash-Chain Verification status.

### 4.3 Salon Portal (`/salon`)
- **Cart & Order Intake:** Salon owners create order requests directly from the published product catalog. No invoicing actions.
- **Statement of Account:** Clear summary cards (Total Invoiced, Total Paid, Overdue Balance, Next Due Date).
- **Payment History & Receipts:** Table of sequential receipts (`RCT-YYYY-XXXXX`) with 1-click printable receipt modals and clear bank deposit instructions.

---

## 5. Security & Permission Matrix

| Operation / RPC | Rep Role | Manager Role | Owner Role | Salon Role | AAL Requirement | Hard Rules |
|---|---|---|---|---|---|---|
| `app.office_create_order` (Direct/Convert) | ❌ | ✅ | ✅ | ❌ | AAL2 | H-08, H-09, H-12 |
| `app.salon_create_request` | ❌ | ❌ | ❌ | ✅ (Own Salon) | Proved Email | H-08, H-09 |
| `app.rep_create_order` | ✅ (Territory & Open Day) | ❌ | ❌ | ❌ | AAL1 | H-08, H-09, H-12 |
| `app.office_issue_order_invoice` | **❌ DENIED** | **✅ AUTHORIZED** | **✅ AUTHORIZED** | **❌ DENIED** | **AAL2** | **H-06, H-08, H-11, H-16** |
| `app.office_record_payment` | ❌ | ✅ | ✅ | ❌ | AAL2 | H-06, H-08, H-10, H-11 |
| `app.office_reverse_payment` ($\le$ Rs 10k) | ❌ | ✅ (Not self-recorded) | ✅ | ❌ | AAL2 | H-06, H-08, H-15 |
| `app.office_reverse_payment` ($>$ Rs 10k) | ❌ | ❌ | ✅ | ❌ | AAL2 | H-06, H-08, H-15 |
| `control.decide_approval` | ❌ | ✅ (Not maker) | ✅ (Not maker) | ❌ | AAL2 | H-12, H-15 |
| `app.reveal_phone` | ✅ ($\le$ 20/day) | ✅ (Uncapped) | ✅ (Uncapped) | ❌ | AAL1 (Rep) / AAL2 (Office) | H-14 |
| `app.owner_digest` | ❌ | ❌ | ✅ | ❌ | AAL2 | H-15, H-17 |

---

## 6. Testing & Verification Strategy

1. **Database Test Suite (Vitest + Postgres):**
   - `order-intake.test.ts`: Tests `app.office_create_order` (direct office order), `app.salon_create_request` (salon portal), and `app.rep_create_order` (rep field visit), verifying idempotency replays and role boundaries.
   - `order-issuance.test.ts`: Tests `app.office_issue_order_invoice` authorization (verifying Rep and Salon callers receive 42501 refusal; Owner/Manager succeed at AAL2), atomic invoice creation, sequential FY numbering, stock movement insertion, and negative stock fail-closed rollback.
   - `dual-control-approvals.test.ts`: Tests Maker ≠ Checker refusal, single-use token invalidation, and approval state release.
   - `payment-reversal-tiers.test.ts`: Tests $\le$ Rs 10k manager approval, $>$ Rs 10k manager refusal, Owner-only override, and self-reversal block.
   - `owner-digest.test.ts`: Tests Owner-only AAL2 authorization, reveal cap anomaly aggregation, and audit hash-chain integrity verification.
2. **Typecheck & Linter Integrity:**
   - Full workspace typecheck: `tsc -p supabase/tests/tsconfig.json --noEmit && pnpm -r --if-present typecheck`.
   - Biome formatting and linting: `pnpm lint`.
3. **End-to-End Build & Deployment Verification:**
   - Docker image build verification (Next.js 16 standalone).
   - Railway deployment smoke verification on `https://www.khentrprises.com` across `/`, `/office/login`, `/app/login`, and `/salon`.

---

## 7. Delivery Slices & Plan

- **Slice M4 (Multi-Channel Order Intake):** Build `app.rep_create_order`, verify `app.office_create_order` direct entry screen `/office/orders/new`, and Salon Cart submission.
- **Slice M7 (Owner Digest & Governance Hub):** Build `app.owner_digest` migration, Maker ≠ Checker UI guards on `/office/approvals`, and `/office/digest` screen.
- **Slice Polish & E2E Verification:** Run full test suite against local embedded Postgres and verify live Railway production deployment.
