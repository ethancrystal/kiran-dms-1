# Kiran Distribution Management System (Kiran DMS)

*   **Author:** MJ (ethancrystal)
*   **Status:** Draft
*   **Date:** 2026-12-01

--------------------------------------------------------------------------------

## Overview

Kiran Distribution Management System (Kiran DMS) is a specialized B2B sales, inventory custody, and cash collection platform built for Kiran Company / KH Enterprises. The system coordinates wholesale distribution of salon cosmetics and professional hair care supplies across 500+ commercial salons in Karachi, Pakistan. 

The software connects three operational groups:
1. **Field Sales Representatives**: Salaried motorbike agents operating door-to-door with physical stock and cash collections under intermittent cellular connectivity.
2. **Office Operations (Manager & Owner)**: Back-office management handling warehouse inventory, pricing tiers, credit approvals, daily cash handovers, and executive governance.
3. **B2B Salon Customers & Independent Agents**: Salons managing repeat supply requests and statements, and cash-and-carry agents purchasing stock without territorial exclusivity.

The architecture enforces strict data isolation, zero-trust financial boundaries, and tamper-evident audit logs via Supabase PostgreSQL, Next.js Server-Side Rendering (SSR), and an offline-first Progressive Web App (PWA).

--------------------------------------------------------------------------------

## The Problem

Wholesale cosmetics distribution in Karachi operates under extreme physical and operational friction:
* **Hostile Connectivity**: Mobile cellular data in dense Karachi commercial markets experiences frequent blackouts and high packet loss. Field reps cannot rely on continuous network access to check catalog prices, record visits, or book salon orders.
* **Cash Handover Discrepancies**: High-volume cash collections on motorbike routes frequently result in end-of-day reconciliation disputes between sales agents and warehouse cashiers.
* **Supplier Confidentiality Risks**: Exposure of source vendor identities, vendor import pricing, or margin structures directly threatens commercial viability. Reps and salon owners frequently attempt to identify direct importers to bypass distributors.
* **Unauthorized Credit & Discount Leakage**: Frontline sales staff face customer pressure to grant informal credit or arbitrary price reductions, degrading gross margins and creating bad debts.
* **Audit Trail Deficits**: Paper ledgers ("khata") and informal messaging orders lack non-repudiation, making it impossible to detect inventory shrinkage or reconstruct past balances after data disputes.

Kiran DMS solves these challenges through an offline-capable field PWA, server-authoritative integer paisa calculations, air-gapped supplier vault schemas, cryptographic audit logging, and mandatory maker-checker dual custody on financial and inventory adjustments.

--------------------------------------------------------------------------------

## Goals

* **Offline Field Reliability**: Enable field reps to record salon visits, submit order request cards, and issue payment receipts in under 60 seconds with zero network signal, synchronizing idempotently within 60 seconds of network restoration.
* **Zero Unexplained Handover Variance**: Require two-party physical count verification (Rep acknowledgment and Manager receipt) for all cash and stock handovers at the conclusion of each rep day.
* **Enforced Dual-Custody Governance**: Prohibit unilateral stock adjustments, bad-debt write-offs, and credit limit overrides through database-enforced maker-checker workflows (Manager submits, Owner approves).
* **Air-Gapped Supplier Privacy**: Isolate classified supplier identities, purchase invoices, and acquisition figures inside an unexposed PostgreSQL schema (`supplier_vault`) accessible only to the Owner via TOTP MFA (AAL2).
* **Integer Paisa Currency Precision**: Eliminate floating-point rounding errors across all invoices, commissions, installment schedules, and ledgers by executing all monetary math in integer paisa (`bigint`).
* **Cryptographic Tamper-Evidence**: Record every state-changing operational event into an append-only audit table (`control.audit_event`) anchored by SHA-256 hash chains.

--------------------------------------------------------------------------------

## Non-Goals

* **Statutory General Ledger / Tax ERP**: Kiran DMS manages customer khata, sales orders, inventory custody, and collections. It does not replace corporate accounting packages for balance sheets, depreciation, or corporate tax filings.
* **Automated Payroll Engine**: The system calculates sales commissions and records commission payouts; it does not process base salaried payroll, income tax deductions, or employee benefits.
* **B2C Consumer Retail E-Commerce**: The application serves registered B2B salons and authorized commercial agents. Direct consumer sales, shopping carts, and public self-checkout are excluded.
* **Multi-City / Multi-Warehouse Logistics**: Phase 1 targets the Karachi metropolitan area with a single central warehouse. Inter-city freight routing and cross-depot transfers are deferred.
* **Client-Side Pricing & Calculations**: Mobile and web clients never calculate order subtotals, tax rates, or discount eligibility. All monetary amounts and balances are derived strictly on the server.

--------------------------------------------------------------------------------

## Open Questions

* **Question 1 (Independent Agent Minimum Order)**: What is the formal minimum order value (MOV) in rupees required before an independent cash-and-carry agent qualifies for wholesale tier pricing?
* **Question 2 (Offline Outbox Retention Expiry)**: Should mutations queued offline in IndexedDB for longer than 72 hours automatically expire and require manual office re-authorization upon reconnect?

--------------------------------------------------------------------------------

## Critical User Journeys (CUJs)

### CUJ 1: Salaried Rep Offline Salon Visit and Order Intake
* **Given**: A salaried sales rep has completed morning check-in (`app.open_rep_day`), loaded assigned route stops, and entered a salon in a commercial basement with zero cellular reception.
* **When**: The rep searches for the salon, views masked contact details, logs the GPS visit check-in, selects SKU line items with quantities, and saves the order request card.
* **Then**: The visit and order card are serialized into the client-side Dexie IndexedDB outbox (`kiran-outbox`), a persistent offline banner displays pending sync count, and upon network reconnection, the outbox drains via idempotent `app.rep_create_card` RPC with zero duplicate records.

### CUJ 2: Manager Stock Adjustment with Maker-Checker Dual Custody
* **Given**: An office manager discovers 10 damaged units during warehouse inspection.
* **When**: The manager navigates to `/office/stock`, initiates a warehouse stock adjustment request with reason and batch details, and submits.
* **Then**: The database records a pending approval request in `control.approval_request`. On `/office/approvals`, the manager's interface displays a maker notice and suppresses approval buttons. When the owner signs in with MFA, the approval action is available; upon owner approval (`app.decide_approval`), the adjustment is posted to `public.stock_ledger` via `app.office_post_adjustment` with an immutable audit hash chain record.

### CUJ 3: Owner Daily Morning Governance Review
* **Given**: The business owner accesses `/office/digest` from a mobile browser.
* **When**: The dashboard loads in under 10 seconds.
* **Then**: The owner reviews total receivables across all salons, uncollected cash balances from previous day handovers, a complete ledger of manager price overrides, telephone number unmasking audit logs, and verified cryptographic hash integrity of the audit log.

--------------------------------------------------------------------------------

<!-- Provenance: Initial structural drafting via EGM. -->
*Drafted with EGM*
