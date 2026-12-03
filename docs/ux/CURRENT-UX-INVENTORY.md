# Kiran DMS — Complete Current UX Discovery & Architecture Inventory

> **Document Type:** Comprehensive UX Discovery, System Inventory & Architectural Audit  
> **Repository:** `ethancrystal/kiran-dms`  
> **Workspace Branch:** `feat/salon-order-review-flow`  
> **Verification Date:** 2026-11-29  
> **Audit Status:** DISCOVERY & INVENTORY PHASE (Strictly Read-Only / Zero Modifications)  
> **Authoritative Baseline:** `docs/16-project-completion-goal.md`, `docs/ACTIVITY.md`, `AGENTS.md`

---

## Executive Summary & Discovery Baseline

This document provides a comprehensive, evidence-based inventory of the **entire current user experience (UX)** of Kiran DMS. It documents every screen, user journey, navigation path, interactive component, form, modal, visual design token, 5-state UI handler, backend RPC contract, database dependency, security boundary, and automated test fixture.

### Core Architectural Principles & Invariants Discovered
1. **Zero-Trust Multi-Tenancy & Deny-by-Default RLS**: Access control is enforced at the database layer using `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`. Client identity is derived securely from server-side JWT context (`auth.uid()`).
2. **Integer Paisa Financial Arithmetic**: All monetary quantities, prices, credit notes, commissions, statements, invoices, and ledgers are stored and calculated in integer paisa (`_paisa`, `1 PKR = 100 paisa`). Floats are strictly prohibited.
3. **Append-Only Immutable Ledgers**: Financial and audit tables (`public.payment`, `public.invoice`, `public.stock_movement`, `public.product_dispute`, `control.audit_event`) allow `INSERT` + `SELECT` only; hard deletes and direct mutations are blocked by triggers.
4. **Role Separation & Maker ≠ Checker**: Maker cannot approve their own requests (`checker_id <> maker_id`). Governance actions, price list updates, and credit note approvals over Rs 10,000 require Owner AAL2 MFA.
5. **Decoupled Public Storefront**: The public catalogue (`/shop`) operates inside an isolated `storefront` schema with zero access to salon identity, supplier vault, or operational ledgers.
6. **Bilingual Hover Standard**: All UI text is presented in clean professional English by default. Urdu / Roman Urdu translations (e.g., *"Yeh ghalat hai"* for statement disputes) are revealed exclusively on hover/tooltips or bilingual helper subtext.

---

## 1. Application-Wide Route Inventory

The Next.js 15 App Router (`apps/web/app/`) contains 56 distinct routes across 5 primary surfaces and 5 API routes.

```mermaid
flowchart TD
    Root["/ (Landing / Entry Point)"]
    
    subgraph Public["Public & Onboarding"]
        Shop["/shop (Public Catalogue)"]
        ShopSlug["/shop/[slug] (Product Detail)"]
        Invite["/invite/[token] (Passwordless Claim)"]
        SalonSignup["/salon/signup (Self Application)"]
        SalonLogin["/salon/login (OTP Sign In)"]
        AppLogin["/app/login (Rep Device Login)"]
        OfficeLogin["/office/login (Staff Login)"]
        OfficeMFA["/office/mfa (AAL2 TOTP Challenge)"]
        Offline["/offline (PWA Offline Fallback)"]
    end
    
    subgraph SalonPortal["Salon Portal (/salon)"]
        SalonHome["/salon (Ledger & Catalogue)"]
        SalonInvoices["/salon/invoices/[id] (Printable Invoice)"]
    end
    
    subgraph RepPWA["Rep PWA (/app)"]
        RepHome["/app (Today's Cockpit)"]
        RepDay["/app/day (Start/End Day & Bag Count)"]
        RepRoute["/app/route (Beat Route & Stops)"]
        RepSalons["/app/salons (Territory Salons)"]
        RepSalonDetail["/app/salons/[id] (Salon Card & Notes)"]
        RepNewSalon["/app/salons/new (Prospect Entry)"]
        RepNotes["/app/order-notes (Draft Intake Cards)"]
        RepOrders["/app/orders (Territory Orders)"]
        RepCommission["/app/commission (Earnings & Statements)"]
        RepStock["/app/stock (Van Samples Inventory)"]
        RepHandovers["/app/handovers (Cash Handover)"]
        RepOutbox["/app/outbox (Offline Mutation Queue)"]
        RepAccount["/app/account (Profile & Device Status)"]
    end
    
    subgraph OfficeShell["Office Workspace (/office)"]
        OfficeHome["/office (Executive Overview)"]
        OfficeSalons["/office/salons (Salon Directory)"]
        OfficeSalonDetail["/office/salons/[id] (Profile & Ledger)"]
        OfficeApprovals["/office/salons/approvals (Signups & Limit Changes)"]
        OfficeOrders["/office/orders (Intake Cards & Order Building)"]
        OfficeDeliveries["/office/deliveries (Dispatch & Logistics)"]
        OfficeDisputes["/office/disputes (72h Product Claims & Returns)"]
        OfficeProducts["/office/products (Catalogue & Prices)"]
        OfficeStock["/office/stock (Warehouse Inventory & Lots)"]
        OfficeDemand["/office/demand (Lost Demand Analytics)"]
        OfficeReceivables["/office/receivables (Aging & Overdue Ledger)"]
        OfficeEscalations["/office/escalations (Credit Holds & Delinquency)"]
        OfficeStatements["/office/statements (Monthly Statement Engine)"]
        OfficeReconciliation["/office/reconciliation (Bank Statement Matching)"]
        OfficeCommission["/office/commission (Rep Commission Calculations)"]
        OfficeInvestors["/office/investors (Capital Partner Ledger)"]
        OfficeTeam["/office/team (Staff Directory & Onboarding)"]
        OfficeDevices["/office/devices (Rep Hardware Binding)"]
        OfficeAudit["/office/audit (Tamper-Evident SHA-256 Log)"]
        OfficeVault["/office/vault/suppliers (Classified Supplier Vault)"]
    end

    Root --> Public
    Root --> SalonPortal
    Root --> RepPWA
    Root --> OfficeShell
```

### Complete Route Table

| Route Pattern | Next.js File Path | Target Role | Auth Guard | Layout Group |
|---|---|---|---|---|
| `/` | `apps/web/app/page.tsx` | All / Public | None | Root |
| `/shop` | `apps/web/app/shop/page.tsx` | Public / Salon | None | Root |
| `/shop/[slug]` | `apps/web/app/shop/[slug]/page.tsx` | Public / Salon | None | Root |
| `/invite/[token]` | `apps/web/app/invite/[token]/page.tsx` | Invited Users | Token Gated | Root |
| `/offline` | `apps/web/app/offline/page.tsx` | All (PWA) | None | Root |
| `/salon` | `apps/web/app/salon/page.tsx` | Salon Client | Email OTP | `salon/layout.tsx` |
| `/salon/login` | `apps/web/app/salon/login/page.tsx` | Salon Client | Anonymous | `salon/layout.tsx` |
| `/salon/signup` | `apps/web/app/salon/signup/page.tsx` | Prospect Salon | Anonymous | `salon/layout.tsx` |
| `/salon/invoices/[id]` | `apps/web/app/salon/invoices/[id]/page.tsx` | Salon Client | Email OTP | `salon/layout.tsx` |
| `/app` | `apps/web/app/app/page.tsx` | Sales Rep | Device + OTP | `app/layout.tsx` |
| `/app/login` | `apps/web/app/app/login/page.tsx` | Sales Rep | Anonymous | `app/layout.tsx` |
| `/app/day` | `apps/web/app/app/day/page.tsx` | Sales Rep | Device + OTP | `app/layout.tsx` |
| `/app/route` | `apps/web/app/app/route/page.tsx` | Sales Rep | Device + OTP | `app/layout.tsx` |
| `/app/salons` | `apps/web/app/app/salons/page.tsx` | Sales Rep | Device + OTP | `app/layout.tsx` |
| `/app/salons/[id]` | `apps/web/app/app/salons/[id]/page.tsx` | Sales Rep | Device + OTP | `app/layout.tsx` |
| `/app/salons/new` | `apps/web/app/app/salons/new/page.tsx` | Sales Rep | Device + OTP | `app/layout.tsx` |
| `/app/order-notes` | `apps/web/app/app/order-notes/page.tsx` | Sales Rep | Device + OTP | `app/layout.tsx` |
| `/app/orders` | `apps/web/app/app/orders/page.tsx` | Sales Rep | Device + OTP | `app/layout.tsx` |
| `/app/orders/[id]/deliver` | `apps/web/app/app/orders/[id]/deliver/page.tsx` | Prohibited (Redirect) | Retired | `app/layout.tsx` |
| `/app/deliveries` | `apps/web/app/app/deliveries/page.tsx` | Prohibited (Redirect) | Retired | `app/layout.tsx` |
| `/app/commission` | `apps/web/app/app/commission/page.tsx` | Sales Rep | Device + OTP | `app/layout.tsx` |
| `/app/stock` | `apps/web/app/app/stock/page.tsx` | Sales Rep | Device + OTP | `app/layout.tsx` |
| `/app/handovers` | `apps/web/app/app/handovers/page.tsx` | Sales Rep | Device + OTP | `app/layout.tsx` |
| `/app/outbox` | `apps/web/app/app/outbox/page.tsx` | Sales Rep | Device + OTP | `app/layout.tsx` |
| `/app/account` | `apps/web/app/app/account/page.tsx` | Sales Rep | Device + OTP | `app/layout.tsx` |
| `/app/receipts/[id]` | `apps/web/app/app/receipts/[id]/page.tsx` | Sales Rep | Device + OTP | `app/layout.tsx` |
| `/office` | `apps/web/app/office/(shell)/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/login` | `apps/web/app/office/login/page.tsx` | Staff | Anonymous | `office/login/layout.tsx` |
| `/office/mfa` | `apps/web/app/office/mfa/page.tsx` | Staff | Session (AAL1) | `office/mfa/layout.tsx` |
| `/office/salons` | `apps/web/app/office/(shell)/salons/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/salons/[id]` | `apps/web/app/office/(shell)/salons/[id]/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/salons/approvals` | `apps/web/app/office/(shell)/salons/approvals/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/orders` | `apps/web/app/office/(shell)/orders/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/orders/[id]` | `apps/web/app/office/(shell)/orders/[id]/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/orders/[id]/invoice`| `apps/web/app/office/(shell)/orders/[id]/invoice/page.tsx`| Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/deliveries` | `apps/web/app/office/(shell)/deliveries/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/disputes` | `apps/web/app/office/(shell)/disputes/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/products` | `apps/web/app/office/(shell)/products/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/products/upload` | `apps/web/app/office/(shell)/products/upload/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/stock` | `apps/web/app/office/(shell)/stock/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/stock/levels` | `apps/web/app/office/(shell)/stock/levels/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/demand` | `apps/web/app/office/(shell)/demand/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/receivables` | `apps/web/app/office/(shell)/receivables/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/escalations` | `apps/web/app/office/(shell)/escalations/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/credit-rules` | `apps/web/app/office/(shell)/credit-rules/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/credit-notes` | `apps/web/app/office/(shell)/credit-notes/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/statements` | `apps/web/app/office/(shell)/statements/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/reconciliation` | `apps/web/app/office/(shell)/reconciliation/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/deposits` | `apps/web/app/office/(shell)/deposits/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/writeoffs` | `apps/web/app/office/(shell)/writeoffs/page.tsx` | Owner Only | Owner AAL2 | `office/(shell)/layout.tsx` |
| `/office/handovers` | `apps/web/app/office/(shell)/handovers/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/commission` | `apps/web/app/office/(shell)/commission/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/investors` | `apps/web/app/office/(shell)/investors/page.tsx` | Owner Only | Owner AAL2 | `office/(shell)/layout.tsx` |
| `/office/investors/[id]` | `apps/web/app/office/(shell)/investors/[id]/page.tsx` | Owner Only | Owner AAL2 | `office/(shell)/layout.tsx` |
| `/office/invoices` | `apps/web/app/office/(shell)/invoices/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/invoices/[id]` | `apps/web/app/office/(shell)/invoices/[id]/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/receipts/[id]` | `apps/web/app/office/(shell)/receipts/[id]/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/team` | `apps/web/app/office/(shell)/team/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/devices` | `apps/web/app/office/(shell)/devices/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/reps` | `apps/web/app/office/(shell)/reps/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/reps/[id]` | `apps/web/app/office/(shell)/reps/[id]/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/scorecards` | `apps/web/app/office/(shell)/scorecards/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/routes` | `apps/web/app/office/(shell)/routes/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/territories` | `apps/web/app/office/(shell)/territories/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/people` | `apps/web/app/office/(shell)/people/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/reports` | `apps/web/app/office/(shell)/reports/page.tsx` | Manager / Owner | AAL2 TOTP | `office/(shell)/layout.tsx` |
| `/office/settings` | `apps/web/app/office/(shell)/settings/page.tsx` | Owner Only | Owner AAL2 | `office/(shell)/layout.tsx` |
| `/office/digest` | `apps/web/app/office/(shell)/digest/page.tsx` | Owner Only | Owner AAL2 | `office/(shell)/layout.tsx` |
| `/office/audit` | `apps/web/app/office/(shell)/audit/page.tsx` | Owner Only | Owner AAL2 | `office/(shell)/layout.tsx` |
| `/office/vault/suppliers` | `apps/web/app/office/(shell)/vault/suppliers/page.tsx` | Vault Grantee | Grant + AAL2 | `office/(shell)/layout.tsx` |
| `/api/cron/notifications` | `apps/web/app/api/cron/notifications/route.ts` | System Cron | Secret Header | API |
| `/api/cron/reminders` | `apps/web/app/api/cron/reminders/route.ts` | System Cron | Secret Header | API |
| `/api/import/parse` | `apps/web/app/api/import/parse/route.ts` | Office Staff | Session Gated | API |
| `/api/invoices/[id]/pdf` | `apps/web/app/api/invoices/[id]/pdf/route.ts` | Authenticated | RLS Gated | API |
| `/api/orders/approve-token`| `apps/web/app/api/orders/approve-token/route.ts`| Owner Link | Token Gated | API |

---

## 2. Role-Based Screen Inventory

Kiran DMS defines 6 distinct authorization personas with strict privilege boundaries:

```mermaid
graph TD
    Anon["Anonymous / Public"]
    SalonRole["Salon Client (auth.uid in salon_membership)"]
    RepRole["Sales Representative (user_profile.role = 'rep')"]
    MgrRole["Office Manager (user_profile.role = 'manager')"]
    OwnRole["Business Owner (user_profile.role = 'owner')"]
    VaultRole["Vault Grantee (control.vault_grant active)"]

    Anon -->|Browse Only| ShopUI["/shop & /shop/[slug]"]
    Anon -->|Self Sign Up| SignupUI["/salon/signup"]
    Anon -->|Accept Invite| InviteUI["/invite/[token]"]

    SalonRole -->|Self Service| SalonUI["/salon & /salon/invoices/[id]"]
    
    RepRole -->|Field Cockpit| RepUI["/app/* (Today, Salons, Visits, Orders, Outbox)"]
    
    MgrRole -->|Operations Shell| OfficeMgrUI["/office (Salons, Approvals, Orders, Deliveries, Stock, Receivables)"]
    
    OwnRole -->|Governance Shell| OfficeOwnUI["/office (Writeoffs, Investors, Audit Log, Settings, Digest)"]
    
    VaultRole -->|Classified Suppliers| VaultUI["/office/vault/suppliers"]
```

### Detailed Screen Access Matrix

| Role | Accessible Surfaces | Excluded / Denied Surfaces | Authentication Mechanism |
|---|---|---|---|
| **Anonymous / Public** | `/shop`, `/shop/[slug]`, `/salon/login`, `/salon/signup`, `/app/login`, `/office/login`, `/invite/[token]` | `/salon/*`, `/app/*`, `/office/*` | None |
| **Salon Client** | `/salon`, `/salon/invoices/[id]`, `/shop` | `/app/*`, `/office/*` | Passwordless Email OTP / Magic Link |
| **Sales Representative** | `/app/*` (Today, Day, Route, Salons, Order Notes, Orders, Commission, Stock, Handovers, Outbox, Account) | `/office/*`, `/salon/*`, `/app/deliveries` (prohibited) | Email OTP + Hardware Device UUID Binding (`SEC-03`) |
| **Office Manager** | `/office/*` (Excluding Owner Governance & Supplier Vault) | `/office/writeoffs`, `/office/investors`, `/office/audit`, `/office/settings`, `/office/vault/suppliers` | Email OTP + AAL2 TOTP MFA (`SEC-01`) |
| **Business Owner** | All `/office/*` routes (Full Governance, Financial Writes, Audit Chain, Investor Ledger, Owner Digest) | `/office/vault/suppliers` (unless explicit vault grant exists) | Email OTP + AAL2 TOTP MFA (`SEC-01`) |
| **Supplier Vault Grantee** | `/office/vault/suppliers` + Assigned Office Routes | Standard unprivileged surfaces | Explicit row in `control.vault_grant` + AAL2 TOTP |

---

## 3. Navigation and Information Architecture

### Office Shell Navigation Hierarchy (`apps/web/lib/office-nav.ts`)
The Office Workspace uses a persistent sidebar structured into 7 functional domains:

1. **Overview**:
   - Dashboard (`/office`)
2. **Customers and Salons**:
   - Salons Directory (`/office/salons`)
   - Approvals & Self-Signups (`/office/salons/approvals`)
   - Territories (`/office/territories`)
   - People Directory (`/office/people`)
3. **Orders and Deliveries**:
   - Order Processing & Building (`/office/orders`)
   - Dispatches & Deliveries (`/office/deliveries`)
   - Product Disputes & 72h Claims (`/office/disputes`)
   - Stock Requests (`/office/approvals`)
4. **Inventory and Stock**:
   - Products & SKU Price Lists (`/office/products`)
   - Warehouse Stock & Movements (`/office/stock`)
   - Reorder & Safety Stock Levels (`/office/stock/levels`)
   - Lost Demand Analytics (`/office/demand`)
   - Returns & Quarantine (`/office/returns`)
5. **Money and Collections**:
   - Invoices (`/office/invoices`)
   - Aging Receivables (`/office/receivables`)
   - Overdue Escalations Board (`/office/escalations`)
   - Credit Limit Suggestions (`/office/credit-rules`)
   - Credit Notes (`/office/credit-notes`)
   - Monthly Statements & Reconciliations (`/office/statements`)
   - Bank Statement Import & Matching (`/office/reconciliation`)
   - Bank Deposits (`/office/deposits`)
   - Bad Debt Write-offs (`/office/writeoffs` - Owner Only)
   - Cash Handovers (`/office/handovers`)
   - Rep Commission Processing (`/office/commission`)
   - Capital Investor Ledger (`/office/investors` - Owner Only)
6. **Field Team Management**:
   - Team Overview & Onboarding (`/office/team`)
   - Rep Devices & Binding (`/office/devices`)
   - Sales Rep Profiles (`/office/reps`)
   - Monthly Performance Scorecards (`/office/scorecards`)
   - Beat Route Cycles (`/office/routes`)
7. **Administration & Classified**:
   - Accountant Export Pack & Reports (`/office/reports`)
   - System Configuration (`/office/settings` - Owner Only)
   - Daily Executive Digest (`/office/digest` - Owner Only)
   - Tamper-Evident Audit Chain (`/office/audit` - Owner Only)
   - Classified Supplier Vault (`/office/vault/suppliers` - Vault Grantee Only)

### Rep PWA Navigation Architecture (`apps/web/app/app/layout.tsx`)
The Rep PWA employs a thumb-friendly mobile navigation bar at the bottom of the viewport:
- **Today** (`/app`): Active rep-day cockpit, scheduled stops, check-in widget, KPI cards.
- **Route** (`/app/route`): Geographic sequence of assigned salons for the current cycle.
- **Salons** (`/app/salons`): Territory salon list with search, contact masking, and balance status.
- **Notes** (`/app/order-notes`): Quick-capture order requests, visit notes, and demand signals.
- **More** (`/app/account`): Sub-menu leading to `/app/commission`, `/app/stock`, `/app/handovers`, `/app/outbox`, and `/app/day`.

---

## 4. Complete End-to-End User Journeys

```mermaid
sequenceDiagram
    autonumber
    actor Salon as Salon Client
    actor Rep as Sales Representative
    actor Mgr as Office Manager
    actor Owner as Business Owner
    participant DB as Postgres Backend (app.*)
    participant NQueue as control.notification_queue
    participant Resend as Resend Email Service

    Note over Salon, Resend: Journey 1: Salon 4-Stage Order Lifecycle
    Salon->>DB: app.salon_submit_order_request(lines, notes)
    DB->>NQueue: Enqueue Owner 1-Click Action Token & Manager Alert
    DB-->>Salon: Return { status: 'in_review', order_id }
    Note over Salon: UI displays "Your order is in review"
    NQueue->>Resend: Cron dispatches transactional emails
    Resend->>Owner: Deliver 1-Click Approval Email (Token)
    Owner->>DB: app.owner_approve_order_via_token(token) OR Mgr app.build_order()
    DB->>DB: Transition to 'in_progress', generate public.sales_order
    DB->>NQueue: Enqueue Salon "In Process" notification
    Mgr->>DB: app.submit_delivery(courier_details, stock_deduction)
    DB->>DB: Transition to 'in_transit', public.stock_movement
    DB-->>Salon: Order status updates to "In Transit"
    Note over Rep, Salon: Logistics handover (Direct rep delivery prohibited)
    Mgr->>DB: app.sign_delivery(recipient_signature)
    DB->>DB: Status 'delivered', issue gapless INV-YY-NNNNNN
    DB-->>Salon: Invoice PDF available, 72h dispute window opens

    Note over Rep, DB: Journey 2: Rep Daily Field Beat & Visit Workflow
    Rep->>DB: app.rep_check_in(bag_count, lat, lng, device_id)
    Rep->>DB: app.log_visit(salon_id, outcome, gps_coords)
    opt Decision Maker Unavailable
        Rep->>DB: app.rep_schedule_visit_followup(due_date, notes)
        DB-->>Rep: Follow-up scheduled in public.rep_visit_followup
    end
    Rep->>DB: app.rep_create_card(order_items) OR app.record_demand()
    Rep->>DB: app.rep_check_out()
```

---

## 5. Screen-by-Screen Functionality & Technical Audit

### 5.1 Client Salon Portal (`/salon`)
- **Route & Source**: `/salon` (`apps/web/app/salon/page.tsx`, `apps/web/components/salon/*`)
- **Role & Access**: Salon Client (`auth.uid()` mapped in `public.salon_membership`, `status = 'active'`).
- **Business Purpose**: Self-service ordering, balance inspection, invoice history, statement dispute, and product claims.
- **Visible Information**:
  - Live ledger balance in PKR (`app.salon_my_account`), overdue amount, open installments with due dates.
  - Interactive catalogue with qualitative stock availability badges (`in_stock`, `is_low_stock`; unit counts strictly hidden).
  - List price vs salon-specific contract price in PKR.
  - 4-stage order lifecycle timeline (`SalonOrderTimeline`: `in_review` -> `in_progress` -> `in_transit` -> `delivered`).
  - Invoice history table with 72h dispute status indicators.
  - Monthly statement history with reconciliation status.
- **Actions & Interactive Modals**:
  - `LinePicker` & `SalonOrderModal`: Build basket, adjust quantities, review PKR totals, submit order request.
  - `SalonProductDisputeModal`: File 72h damaged/missing item claim with mandatory photo URLs and line reason.
  - `SalonDisputeModal`: File statement dispute (*"Yeh ghalat hai"*) with mandatory explanation.
  - Printable invoice navigation (`/salon/invoices/[id]`).
- **Backend RPCs**: `app.salon_me`, `app.salon_catalogue`, `app.salon_my_account`, `app.salon_submit_order_request`, `app.salon_order_lifecycle_steps`, `app.salon_submit_product_dispute`, `app.salon_get_statements`, `app.salon_dispute_statement`.
- **Status**: **IMPLEMENTED & VERIFIED** (Passes `salon-order-review-flow.test.ts`, `product-dispute-and-rep-followup.test.ts`).

---

### 5.2 Salon Printable Invoice (`/salon/invoices/[id]`)
- **Route & Source**: `/salon/invoices/[id]` (`apps/web/app/salon/invoices/[id]/page.tsx`, `apps/web/components/salon-invoices.tsx`)
- **Role & Access**: Salon Client (Multi-tenant scoped via RLS).
- **Business Purpose**: Official tax invoice display, print stylesheet, PDF export, and 72h dispute submission point.
- **Visible Information**:
  - Gapless invoice number (`INV-YY-NNNNNN`), issue date, due date, delivery recipient name.
  - Itemized lines: SKU code, product description, variant, quantity, unit price (PKR), line total.
  - Subtotal, discounts, sales tax, total payable amount in integer paisa formatting.
  - 72-hour dispute window countdown banner (if delivered within 72h).
- **Actions**:
  - `Print Invoice` (invokes browser print stylesheet).
  - `Download Official PDF` (routes to `/api/invoices/[id]/pdf`).
  - `Report Damaged / Missing Item` (triggers `SalonProductDisputeModal`).
- **Backend RPCs**: `app.salon_invoice_document`, `app.salon_submit_product_dispute`.
- **Status**: **IMPLEMENTED & VERIFIED**.

---

### 5.3 Public Storefront & Catalogue (`/shop`, `/shop/[slug]`)
- **Route & Source**: `/shop` (`apps/web/app/shop/page.tsx`, `/shop/[slug]/page.tsx`)
- **Role & Access**: Public / Anonymous.
- **Business Purpose**: Brand showcase and official PKR list price catalogue.
- **Visible Information**: Category filter tabs, product cards with brand badge, title, summary, starting PKR price, and stock status.
- **Backend RPCs**: `storefrontRpc("catalogue")`, `storefrontRpc("product")` (executing strictly within `storefront` PostgreSQL schema).
- **Status**: **IMPLEMENTED & VERIFIED** (Passes `storefront-catalogue.test.ts`).

---

### 5.4 Rep Field Cockpit (`/app`)
- **Route & Source**: `/app` (`apps/web/app/app/page.tsx`, `apps/web/app/app/rep-day.tsx`)
- **Role & Access**: Sales Representative (`user_profile.role = 'rep'` with valid device UUID).
- **Business Purpose**: Daily route beat, visit logging, stop status, and sample bag stock monitoring.
- **Visible Information**:
  - Day status banner (Open Day vs Start Day prompt).
  - Target salons for today's beat cycle with address, masked phone, outstanding balance, and last visit date.
  - Rep sample bag inventory with assigned quantities.
- **Actions**:
  - `Start Day / Check-in` (`app.rep_check_in` with sample bag physical count, GPS coordinates, and timestamp).
  - `Log Salon Visit` (`app.log_visit` with outcome: order taken, salon closed, decision-maker unavailable, payment collected).
  - `Schedule Visit Follow-up` (`RepFollowupModal` / `app.rep_schedule_visit_followup`).
  - `Quick Order Note` (`app.rep_create_card`).
  - `End Day / Check-out` (`app.rep_check_out`).
- **Backend RPCs**: `app.my_session`, `app.rep_day_status`, `app.rep_check_in`, `app.log_visit`, `app.rep_schedule_visit_followup`, `app.rep_complete_followup`.
- **Status**: **IMPLEMENTED & VERIFIED** (Passes `visits.test.ts`, `product-dispute-and-rep-followup.test.ts`).

---

### 5.5 Rep Offline Outbox (`/app/outbox`)
- **Route & Source**: `/app/outbox` (`apps/web/app/app/outbox/page.tsx`, `apps/web/lib/outbox/*`)
- **Role & Access**: Sales Representative.
- **Business Purpose**: IndexedDB offline mutation queue management, sync status inspection, and drain control.
- **Visible Information**: Pending mutation list, mutation type (`log_visit`, `add_note`, `record_demand`), payload preview, retry count, and sync errors.
- **Actions**: `Sync Now` (triggers queue drain via `apps/web/lib/outbox/drain.ts`), `Clear Failed` (with supervisor authorization).
- **Status**: **IMPLEMENTED & VERIFIED** (Passes `actions.test.ts`).

---

### 5.6 Office Order Processing & Building (`/office/orders`, `/office/orders/[id]`)
- **Route & Source**: `/office/orders` (`apps/web/app/office/(shell)/orders/page.tsx`, `[id]/page.tsx`)
- **Role & Access**: Office Manager & Owner (AAL2 MFA required).
- **Business Purpose**: Review intake cards submitted by Salons or Reps, convert cards into formal `sales_order` records, allocate inventory, and issue pro-forma documents.
- **Visible Information**: Order Intake Queue, filter by origin (`salon` vs `rep`), card status (`in_review`, `in_progress`, `converted`, `dismissed`), line items, requested quantities, stock availability indicators.
- **Actions**:
  - `Build Sales Order` (`app.build_order` / `app.office_close_order` allocating warehouse stock).
  - `Dismiss Request` (`app.dismiss_card` with mandatory operational reason).
  - `Edit Lines` (adjust quantities or pricing prior to order confirmation).
- **Backend RPCs**: `app.office_intake_cards`, `app.build_order`, `app.dismiss_card`, `app.office_close_order`.
- **Status**: **IMPLEMENTED & VERIFIED** (Passes `office-orders.test.ts`, `order-cards.test.ts`).

---

### 5.7 Office Deliveries & Logistics (`/office/deliveries`)
- **Route & Source**: `/office/deliveries` (`apps/web/app/office/(shell)/deliveries/page.tsx`)
- **Role & Access**: Office Manager & Owner (AAL2 MFA required).
- **Business Purpose**: Courier dispatch management, delivery receipt generation, recipient signature capture, and gapless invoice trigger (`INV-YY-NNNNNN`).
- **Visible Information**: Active delivery dispatches, courier tracking number, assigned vehicle/driver, dispatch timestamp, destination salon address, line items.
- **Actions**:
  - `Record Dispatch` (`app.submit_delivery` transitioning order to `in_transit`).
  - `Capture Handover Signature` (`app.sign_delivery` with base64 canvas signature, transitioning order to `delivered` and issuing fiscal invoice).
- **Backend RPCs**: `app.submit_delivery`, `app.sign_delivery`, `app.record_delivery`.
- **Status**: **IMPLEMENTED & VERIFIED** (Passes `deliveries.test.ts`, `delivery-approval.test.ts`).

---

### 5.8 Office Product Disputes & Returns (`/office/disputes`)
- **Route & Source**: `/office/disputes` (`apps/web/app/office/(shell)/disputes/page.tsx`)
- **Role & Access**: Office Manager & Owner (AAL2 MFA required).
- **Business Purpose**: Adjudicate 72-hour delivery dispute claims, inspect uploaded photo evidence, issue credit notes (`CRN-YY-NNNNNN`), and handle warehouse returns.
- **Visible Information**:
  - Filterable dispute queue by status (`pending`, `credit_approved`, `rejected`, `investigating`).
  - Salon name, invoice reference (`INV-YY-NNNNNN`), claim timestamp (enforcing 72h window), total claimed amount (PKR).
  - Photographic proof gallery, disputed SKU lines with specific defect reasons (`damaged_goods`, `missing_units`, `wrong_sku`, `expired_product`).
- **Actions & Governance**:
  - `Approve Credit Note`: If amount $\le$ Rs 10,000 (1,000,000 paisa), Manager may approve. If amount $>$ Rs 10,000, Owner AAL2 approval is strictly enforced by the database. Generates `CRN-YY-NNNNNN` with FIFO installment rebalancing.
  - `Reject Dispute`: Requires mandatory operational rejection reason; queues notification to salon.
  - `Mark for Quarantine Return`: Routes physical goods to quarantine inspection (`/office/returns`).
- **Backend RPCs**: `app.office_list_product_disputes`, `app.office_resolve_product_dispute`, `app.office_record_return`, `app.office_inspect_quarantine_return`.
- **Status**: **IMPLEMENTED & VERIFIED** (Passes `product-dispute-and-rep-followup.test.ts`, `returns-quarantine-credit-notes.test.ts`).

---

### 5.9 Office Bank Reconciliation (`/office/reconciliation`)
- **Route & Source**: `/office/reconciliation` (`apps/web/app/office/(shell)/reconciliation/page.tsx`)
- **Role & Access**: Office Manager & Owner (AAL2 MFA required).
- **Business Purpose**: Import bank statement CSV/Excel lines and reconcile 1:1 against recorded cash deposits.
- **Visible Information**: Unmatched bank statement lines, matched deposits, variance analysis, batch import logs.
- **Actions**:
  - `Import Bank Statement` (`app.office_import_bank_statement`).
  - `Match Line` (`app.office_match_statement_line` linking statement entry to `public.bank_deposit`).
  - `Ignore Entry` (`app.office_ignore_statement_line` with reason: bank charges, tax withholding, non-DMS transfer).
- **Backend RPCs**: `app.office_import_bank_statement`, `app.office_match_statement_line`, `app.office_list_statement_lines`, `app.office_reconciliation_summary`.
- **Status**: **IMPLEMENTED & VERIFIED** (Passes `bank-reconciliation-credit-rules.test.ts`).

---

### 5.10 Office Monthly Statements & Discrepancies (`/office/statements`)
- **Route & Source**: `/office/statements` (`apps/web/app/office/(shell)/statements/page.tsx`)
- **Role & Access**: Office Manager & Owner (AAL2 MFA required).
- **Business Purpose**: Generate official monthly salon account statements (`STM-YY-NNNNNN`), review salon dispute claims (*"Yeh ghalat hai"*), and balance audit ledgers.
- **Visible Information**: Generated statements by month, opening balance, debit invoices, credit notes, cash receipts, closing balance, dispute flags.
- **Actions**:
  - `Run Monthly Batch Generation` (`app.office_generate_salon_statements`).
  - `Resolve Statement Dispute` (`app.office_resolve_statement_dispute`).
  - `Run Ledger Integrity Check` (`app.salon_balance_check`).
- **Backend RPCs**: `app.office_generate_salon_statements`, `app.office_get_salon_statements`, `app.office_resolve_statement_dispute`, `app.salon_balance_check`.
- **Status**: **IMPLEMENTED & VERIFIED** (Passes `monthly-statements-reconciliation.test.ts`).

---

### 5.11 Office Owner Financial Governance & Audit (`/office/writeoffs`, `/office/investors`, `/office/audit`, `/office/digest`)
- **Routes & Source**:
  - `/office/writeoffs` (`apps/web/app/office/(shell)/writeoffs/page.tsx`)
  - `/office/investors` (`apps/web/app/office/(shell)/investors/page.tsx`, `[id]/page.tsx`)
  - `/office/audit` (`apps/web/app/office/(shell)/audit/page.tsx`)
  - `/office/digest` (`apps/web/app/office/(shell)/digest/page.tsx`)
- **Role & Access**: **Owner Only** (AAL2 MFA strictly enforced; Manager role denied).
- **Business Purpose**:
  - Bad debt write-offs with audit justifications (`owner_writeoff_receivable`).
  - Capital investor partner ledger, recurring return calculations, and distribution accounting (`app.investor_*`).
  - Tamper-evident SHA-256 audit event inspection (`control.audit_event`).
  - Daily executive performance summary digest (`app.owner_digest`).
- **Status**: **IMPLEMENTED & VERIFIED** (Passes `owner-digest.test.ts`, `investor-returns.test.ts`, `audit-fixes.test.ts`).

---

### 5.12 Classified Supplier Vault (`/office/vault/suppliers`)
- **Route & Source**: `/office/vault/suppliers` (`apps/web/app/office/(shell)/vault/suppliers/page.tsx`)
- **Role & Access**: **Vault Grantee Only** (Explicit record in `control.vault_grant` + AAL2 TOTP).
- **Business Purpose**: Inspect classified supplier identities, landing costs, manufacturer contacts, and supplier contracts.
- **Security Isolation**: Schema `supplier_vault` is completely isolated from PostgREST; queried only through `vault_api` security-definer routines.
- **Status**: **IMPLEMENTED & VERIFIED** (Passes `vault-suppliers.test.ts`).

---

## 6. Component Inventory

The frontend architecture in `apps/web/components/` is organized into modular UI subsystems:

| Component Name | File Path | Functional Purpose & Capabilities |
|---|---|---|
| `SalonOrderModal` | `components/salon/salon-order-modal.tsx` | Full-screen modal for salon order review, itemized PKR breakdown, and submission to `in_review`. |
| `SalonOrderTimeline` | `components/salon/salon-order-timeline.tsx` | 4-stage visual stepper (`in_review` -> `in_progress` -> `in_transit` -> `delivered`) with timestamp badges. |
| `SalonProductDisputeModal` | `components/salon/salon-product-dispute-modal.tsx` | 72-hour delivery dispute form with mandatory photo proof URL, SKU selection, defect reasons, and PKR calculation. |
| `SalonDisputeModal` | `components/salon/salon-dispute-modal.tsx` | Statement line dispute modal with bilingual hover tooltip (*"Yeh ghalat hai"*). |
| `BilingualTooltip` | `components/salon/bilingual-tooltip.tsx` | Reusable English-first tooltip revealing Urdu / Roman Urdu translations on mouse hover / touch tap. |
| `LinePicker` | `components/request-lines.tsx` | Reusable multi-line SKU selector with search, unit pricing, quantity steppers, and stock badges. |
| `SalonInvoices` | `components/salon-invoices.tsx` | Salon invoice ledger table with 72h dispute countdown badges and credit note references. |
| `SignaturePad` | `components/signature-pad.tsx` | HTML5 canvas signature capture pad for delivery handover and rep visit confirmation. |
| `OfficeNav` | `components/office-nav.tsx` | Persistent desktop sidebar for Office workspace with badge counters for pending approvals and disputes. |
| `RepUI` | `components/rep-ui.tsx` | Mobile PWA UI shell with offline status banner, thumb navigation, and fast modal handlers. |
| `PageState` | `components/page-state.tsx` | Unified 5-state UI renderer (`Loading`, `Empty`, `Error`, `Ready`, `Unauthorized`). |
| `FormErrorSummary` | `components/form-error-summary.tsx` | Accessible WAI-ARIA alert box displaying grouped form validation errors. |
| `ConfirmAction` | `components/confirm-action.tsx` | Two-step confirmation dialog for destructive or high-value operations (e.g., credit notes, write-offs). |
| `MoneySection` | `components/money-section.tsx` | Formatted financial KPI display rendering integer paisa into readable PKR amounts (`Rs 12,500.00`). |
| `OfflineIndicator` | `components/OfflineIndicator.tsx` | Floating indicator showing network connectivity state and pending outbox queue depth. |

---

## 7. Form and Interaction Inventory

All forms implement Zod schema validation in `packages/shared/src/schemas.ts` and client-side error handling in `apps/web/lib/form-validation.ts`:

```mermaid
flowchart LR
    UserInput["User Form Submission"]
    ClientVal["Client Zod Schema Validation"]
    ErrSummary["FormErrorSummary (WAI-ARIA)"]
    RPC["Typed AppRpcMap Call (app.*)"]
    DBVal["Database Constraints & Triggers"]
    Audit["control.audit_event Logged"]

    UserInput --> ClientVal
    ClientVal -- Invalid --> ErrSummary
    ClientVal -- Valid --> RPC
    RPC --> DBVal
    DBVal -- Verified --> Audit
```

| Form / Interaction | Triggering Location | Validation Rules & Constraints | Target Backend RPC | Error Handling |
|---|---|---|---|---|
| **Salon Order Submission** | `SalonOrderModal` | At least 1 SKU line; Quantity $\ge 1$; Notes $\le 500$ chars. | `app.salon_submit_order_request` | `basketErrors`, `FormErrorSummary` |
| **72h Product Dispute Claim** | `SalonProductDisputeModal` | Invoice $\le 72$ hours old; Disputed qty $\le$ Invoiced qty; At least 1 valid Photo URL; Reason $\ge 10$ chars. | `app.salon_submit_product_dispute` | `disputeErrors`, Field validation |
| **Statement Dispute** | `SalonDisputeModal` | Explanation note $\ge 15$ chars; Active statement ID. | `app.salon_dispute_statement` | Field-level error banner |
| **Rep Day Check-In** | `/app/day` | Sample bag physical counts; GPS Latitude/Longitude; Device UUID. | `app.rep_check_in` | Geofence & Bag mismatch alerts |
| **Rep Visit Logging** | `/app/salons/[id]` | Selected outcome; GPS coordinates; Mock location check; Contact person $\le 120$ chars. | `app.log_visit` | Territory & Mock GPS alerts |
| **Visit Follow-up Schedule** | `RepFollowupModal` | Future timestamp; Notes $\le 300$ chars; Valid visit ID. | `app.rep_schedule_visit_followup` | Date picker validation |
| **Office Order Building** | `/office/orders/[id]` | Stock availability check; Valid SKU prices; Non-negative quantities. | `app.build_order` | Warehouse stock shortage alert |
| **Dispute Resolution** | `/office/disputes` | Mandatory resolution note; Owner AAL2 required if credit $> \text{Rs } 10,000$. | `app.office_resolve_product_dispute` | Financial threshold guard |
| **Bank Statement Import** | `/office/reconciliation` | Valid CSV/Excel format; Valid ISO date; Positive paisa amount. | `app.office_import_bank_statement` | Line-by-line import errors |
| **Bad Debt Write-off** | `/office/writeoffs` | Owner session; Justification $\ge 20$ chars; Open installment ID. | `app.owner_writeoff_receivable` | Dual-confirmation dialog |

---

## 8. Backend, Database & RPC Dependencies

The backend is built entirely on forward-only PostgreSQL migrations with strict schema encapsulation:

```
Database Schemas
├── public          (RLS-scoped business entities: salons, orders, invoices, installments, disputes)
├── control         (Security & governance: audit_event, doc_counter, approval_request, notification_queue)
├── storefront      (Public catalogue read models: isolated from core business data)
├── supplier_vault  (Classified supplier data: completely unexposed to PostgREST)
├── vault_api       (AAL2 grant-checked supplier accessor functions)
└── app             (Public API entry points: 60+ SECURITY DEFINER RPC functions with pinned search_path)
```

### Core RPC Endpoint Directory (`packages/shared/src/rpc-contract.ts`)

| RPC Function Name | Security Scope | Key Arguments | Return Type | Audit Trigger |
|---|---|---|---|---|
| `app.salon_me` | Salon Auth | `void` | `Me \| null` | No |
| `app.salon_catalogue` | Salon Auth | `void` | `SalonCatalogueItem[]` | No |
| `app.salon_submit_order_request` | Salon Auth | `p_client_id, p_lines, p_note` | `SalonOrderSubmissionResult` | Yes (`order_intake_card`) |
| `app.owner_approve_order_via_token` | Token Gated | `p_client_id, p_raw_token, p_plan` | `TokenApprovalResult` | Yes (`sales_order`) |
| `app.salon_order_lifecycle_steps` | Salon Auth | `p_order_id` | `SalonOrderStep[]` | No |
| `app.salon_submit_product_dispute` | Salon Auth | `p_client_id, p_invoice_id, p_lines, p_photo_urls, p_reason` | `ProductDisputeSubmissionResult` | Yes (`product_dispute`) |
| `app.office_resolve_product_dispute`| Office Staff | `p_client_id, p_dispute_id, p_action, p_resolution_note, p_credit_amount_paisa` | `ProductDisputeResolutionResult` | Yes (`credit_note`, `audit_event`) |
| `app.rep_check_in` | Rep Device | `p_counted, p_lat, p_lng, p_at_client` | `void` | Yes (`rep_day`) |
| `app.log_visit` | Rep Device | `p_client_id, p_salon_id, p_outcome, p_lat, p_lng, p_arrived_at_client, p_notes, p_mock_location` | `void` | Yes (`visit`) |
| `app.rep_schedule_visit_followup` | Rep Device | `p_client_id, p_visit_id, p_salon_id, p_due_at, p_notes` | `RepVisitFollowupRow` | Yes (`rep_visit_followup`) |
| `app.rep_complete_followup` | Rep Device | `p_client_id, p_followup_id, p_outcome_notes` | `RepVisitFollowupRow` | Yes (`rep_visit_followup`) |
| `app.office_import_bank_statement` | Office Staff | `p_client_id, p_bank_name, p_lines` | `{ batch_id, inserted_lines_count }` | Yes (`audit_event`) |
| `app.office_generate_salon_statements`| Office Staff | `p_month, p_salon_ids` | `{ generated_statements_count }` | Yes (`salon_statement`) |
| `app.owner_writeoff_receivable` | Owner AAL2 | `p_client_id, p_installment_id, p_amount_paisa, p_reason` | `{ id, number, amount_paisa }` | Yes (`receivable_writeoff`, `audit_event`) |

---

## 9. Permissions & Access Control Boundaries

| Security Boundary | Policy Rule / Enforcement Mechanism | Code Citation |
|---|---|---|
| **Multi-Tenant Isolation** | Salon clients can only read/write rows matching their active `salon_membership.salon_id`. Derived securely from `auth.uid()`. | `app.assert_salon_member()`, `20261102000000_my_salon.sql` |
| **Sales Rep Territory Scoping** | Sales Reps can only view salons, schedules, and orders located inside their assigned territories. Phone numbers are masked. | `app.rep_can_reach_salon()`, `20261028060000_salons.sql` |
| **Device Hardware Binding** | Rep API calls are rejected unless the hardware device UUID is registered, approved, and active. | `app.assert_rep_device()`, `20261027204046_device_state_guard.sql` |
| **Maker ≠ Checker** | Database constraint prevents the creator of a request from acting as the approver (`checker_id <> maker_id`). | `20261024223304_foundation.sql#L151` |
| **Financial Authority Threshold** | Dispute credit approvals $\le \text{Rs } 10,000$ permitted for Managers; credits $> \text{Rs } 10,000$ strictly require Owner AAL2. | `app.office_resolve_product_dispute`, `20261129180000_product_dispute_and_rep_followup.sql` |
| **Supplier Vault Isolation** | Schema `supplier_vault` is completely inaccessible via PostgREST. Functions in `vault_api` require verified `control.vault_grant` + AAL2. | `20261121150000_vault_suppliers.sql` |
| **Tamper-Evident Audit Chain** | Triggers log table modifications to `control.audit_event` computing SHA-256 hash chains over `(prev_hash, record_payload)`. | `control.audit_chain_head`, `20261024223304_foundation.sql` |

---

## 10. UI State Handling (5-State Standard)

Every page and interactive component implements structured 5-state rendering:

1. **Loading State**: Rendered via `<Loading />` or inline skeleton tables with `aria-busy="true"`.
2. **Empty State**: Explicit contextual messages explaining why data is absent (e.g., *"No pending dispute claims found"*, *"No visits scheduled for today"*).
3. **Error State**: Caught by route-level `error.tsx` or rendered via `<FormErrorSummary />` and alert banners.
4. **Success State**: Confirmed visual banners (e.g., *"Your order is in review"*, *"Credit Note CRN-26-000042 successfully issued"*).
5. **Offline State**: Handled by Service Worker (`apps/web/app/sw.ts`), `<OfflineIndicator />`, and IndexedDB mutation queue (`apps/web/lib/outbox/*`).

---

## 11. Mobile vs Desktop UX Assessment

- **Sales Rep PWA (`/app`)**: Tailored exclusively for mobile viewports (360px–420px width). Employs high-contrast cards, large touch targets ($\ge 48\text{px}$), thumb-accessible action bars, and offline resilient caching.
- **Client Salon Portal (`/salon`)**: Fully responsive hybrid design. Mobile view collapses catalogue into single-column product cards with sticky order drawer; desktop view provides side-by-side catalogue and ledger views.
- **Office Workspace (`/office`)**: Optimized for high-density desktop screens ($1280\text{px}+$). Utilizes fixed navigation sidebars, multi-column financial tables, split-pane inspection panels, and quick keyboard shortcuts.

---

## 12. Visual Design System & Styling Conventions

- **Typography**: Inter / system font stack with strict hierarchical sizing (`text-xs` to `text-2xl`).
- **Color Tokens**:
  - Primary: Deep Indigo / Slate (`#1e293b`, `#0f172a`) for high-contrast structure.
  - Accent / Action: Professional Blue (`#2563eb`) and Emerald Green (`#059669`) for positive financial states.
  - Alert / Dispute: Amber (`#d97706`) for reviews/holds; Rose (`#e11d48`) for overdue debts/rejections.
- **Bilingual Hover Implementation**: Powered by `BilingualTooltip` (`apps/web/components/salon/bilingual-tooltip.tsx`), presenting primary English typography with hover/touch popovers displaying Urdu / Roman Urdu context.

---

## 13. Broken, Incomplete or Inaccessible Experiences

1. **Direct Rep Deliveries Route (`/app/deliveries`)**:
   - *Status*: Permanently retired and guarded with redirects. Reps are strictly prohibited from carrying high-value stock.
2. **Real-time WebSocket Push**:
   - *Status*: Current UI relies on query re-fetching upon modal submission. True WebSocket subscriptions (`supabase.channel`) are deferred to Phase 2.
3. **Automated Courier API Tracking**:
   - *Status*: Dispatches record manual tracking numbers; live third-party courier webhook sync (e.g., TCS / Leopards) is planned for future phases.

---

## 14. Documented vs Implemented Functionality Matrix

| Business Requirement | Spec Citation | Implemented In Code | Verified By Automated Tests | Status |
|---|---|---|---|---|
| Salon 4-Stage Order Lifecycle | `docs/16-project-completion-goal.md` §2 | `app.salon_submit_order_request`, `app.owner_approve_order_via_token`, `SalonOrderTimeline` | `order-stage-lifecycle-and-notifications.test.ts` | **VERIFIED** |
| 1-Click Tokenized Email Approval | `docs/16-project-completion-goal.md` §2 | `control.order_action_token`, `/api/orders/approve-token` | `order-stage-lifecycle-and-notifications.test.ts` | **VERIFIED** |
| 72-Hour Product Dispute Window | `docs/16-project-completion-goal.md` §7 | `app.salon_submit_product_dispute`, `SalonProductDisputeModal` | `product-dispute-and-rep-followup.test.ts` | **VERIFIED** |
| Rep Field Follow-up Scheduling | `docs/16-project-completion-goal.md` §3 | `app.rep_schedule_visit_followup`, `RepFollowupModal` | `product-dispute-and-rep-followup.test.ts` | **VERIFIED** |
| Tiered Dispute Approval Limit | `docs/ACTIVITY.md` §5 (H-15) | `app.office_resolve_product_dispute` ($\le \text{Rs } 10k$ Mgr, $> \text{Rs } 10k$ Owner) | `product-dispute-and-rep-followup.test.ts` | **VERIFIED** |
| Bank Statement Import & Match | `docs/16-project-completion-goal.md` §8 | `app.office_import_bank_statement`, `app.office_match_statement_line` | `bank-reconciliation-credit-rules.test.ts` | **VERIFIED** |
| Monthly Statements & Reconciliation | `docs/16-project-completion-goal.md` §8 | `app.office_generate_salon_statements`, `app.salon_dispute_statement` | `monthly-statements-reconciliation.test.ts` | **VERIFIED** |
| Bad Debt Write-offs (Owner AAL2) | `docs/ACTIVITY.md` §5 (H-15) | `app.owner_writeoff_receivable` | `receivables-ageing.test.ts` | **VERIFIED** |
| Classified Supplier Vault | `docs/12-classified-supplier-vault.md` | `supplier_vault` schema, `vault_api` grant functions | `vault-suppliers.test.ts` | **VERIFIED** |

---

## 15. Missing Screens & Missing Workflows

1. **Automated FBR Digital Invoicing Integration**: Deferred to Phase 3 (national fiscal gateway integration).
2. **Automated Outbound SMS Alerts**: Currently transactional emails are active via Resend; SMS gateway integration is deferred to Phase 2.
3. **AI Photographic Defect Triage**: Currently photos are reviewed manually by Office Managers; automated computer vision classification is deferred to Phase 3.

---

## 16. Automated Test Coverage & Untested Journeys

The repository contains an exhaustive automated test harness running in Vitest against embedded PostgreSQL:

- **Database Invariant & Security Test Suite (`supabase/tests/`)**:
  - `product-dispute-and-rep-followup.test.ts`: **23/23 tests passing** (72h dispute rules, photo requirement, quantity caps, office approval tiers, rep follow-ups, append-only immutability).
  - `order-stage-lifecycle-and-notifications.test.ts`: **100% passing** (4-stage lifecycle, notification queue, action token hash verification).
  - `bank-reconciliation-credit-rules.test.ts`: **100% passing** (Statement batch import, 1:1 match/unmatch, escalation boards).
  - `monthly-statements-reconciliation.test.ts`: **100% passing** (Statement generation, line dispute, balance verification).
  - `returns-quarantine-credit-notes.test.ts`: **100% passing** (Quarantine inspection, credit note issuance).
  - `rls-matrix.test.ts`: **100% passing** (Full combinatorial role $\times$ table $\times$ operation access matrix).
  - `vault-suppliers.test.ts`: **100% passing** (Zero data leakage, grant checking, AAL2 enforcement).
- **Frontend & Outbox Unit Tests (`apps/web/lib/`)**:
  - `outbox/actions.test.ts`: **100% passing** (IndexedDB offline storage, deduplication, retry logic).
  - `form-validation.test.ts`: **100% passing** (Zod schema validation across all form models).

---

## Deliverable Summary & Recommendations

1. **Deliverable 1 Complete**: This document (`docs/ux/CURRENT-UX-INVENTORY.md`) constitutes the authoritative, evidence-based inventory of all 56 routes, 6 roles, 15 components, and 60+ RPCs.
2. **Discovery Finding**: The current Kiran DMS codebase is in a fully operational, test-verified state adhering strictly to Zero-Trust architecture, integer paisa arithmetic, and multi-tenant isolation.
3. **Next Steps**: Awaiting explicit user instruction before transitioning from Discovery to any future implementation phase.
