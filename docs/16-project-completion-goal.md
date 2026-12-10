# Kiran DMS: project completion goal

**This file is the authoritative business specification.** Where it conflicts with an older document or decision, this file wins and the older one is amended. Existing architecture and naming stay the implementation source of truth wherever they do not conflict. Design and rulings: `docs/superpowers/specs/2026-11-05-reps-salons-catalogue-investors-design.md`.

Recorded from MJ on 2026-11-04 and 2026-11-05. The goal is verbatim, with MJ's spelling; the requirements below are the master task's business sections.

## MJ's goal

goal is to complete this system where I can have some basic features where I dont have to calculate progfit from each investor and all of their investments and how much money they will get on it will be decided by manager/owner. Then Sales Rep should signup and have their own dashboard area where they could see just how much they have earned in commission, only guarded account info will be available to them to which they cannot change or edit abythign, they can only take notes and send it to manager for approval and manager will create an order from 1 click changing the notepad to an order or she could just choose the products or (Manager) can only add products too deciding price and name and pictures of it so it will be listed when creating new orders. Cient Salon will be able to create new orders too and could only see the upodated list of products to make order from that manager maintains. Manager/Owner should have their area where they can invite Rep to signup for their account and also to Client Salon for getting signed up and place orders.

## Master task: business requirements

### Manager and Owner
The Office workspace provides: Rep and Salon account invitations and management; product catalogue management; product images and descriptions; product pricing; official order creation and approval; a central order-request review workflow; payments and outstanding balances; Rep commission management; investor-related financial decisions, including a promised recurring percentage return that the system calculates from the invested amount and the percentage (amended 2026-11-20, decision 2026-11-20-mj-rep-scope-stock-investors; this supersedes the earlier no-automated-calculation rule).

The Manager performs the specified account, product and pricing operations. Permissions go no further: for example, a Manager cannot promote a user to Owner.

### Anonymous supplier aliases (Owner decision, 2026-12-10)

Inventory sources use persistent anonymous aliases: Supplier 1, Supplier 2, Supplier 3, and so on. The same source keeps its alias across goods-in receipts and inventory history. Aliases are operational labels, not real supplier identities.

The initial inventory workflow does not collect or require real or legal supplier names, contacts, phone or WhatsApp numbers, email addresses, physical addresses, identity documents, invoices, contracts, commercial terms, credit or payment details, or purchase orders. No mapping between aliases and real identities is created or stored.

Owner and Manager can see exact stock quantities, goods-in records and anonymous source labels. Sales Reps and Salon Clients never see exact quantities or source labels; they see only Available or Not Available. The database and API enforce this, not only the UI.

This anonymous inventory-source workflow is separate from Supplier Vault. The December 10, 2026 decision to keep basic pgcrypto encryption for Supplier Vault is preserved. B-63 is not repurposed for this decision, and this decision does not complete P1-05 or P1-43.

Future implementation must support: anonymous aliases on receipts with consistent reuse; explicit received quantities and units, with no unsafe default; accurate stock movements and delivery reconciliation; Owner/Manager-only exact visibility; availability-only Rep/Salon visibility; shared product search by name, brand, group/category, SKU, variant, size and unit; stockout-attempt capture and Owner notification; and a clear separation of requests, confirmed orders, reservations and delivered sales. A cart or order request does not itself create a sale or deduct stock.

### Sales Representatives
Reps access only their assigned Salons; view permitted Salon information in read-only mode; add Salon notes; check in and out, plan a route, record visits and follow-ups, and keep a dedicated Order Notes area where they write down what a client wants — including a potential (not yet approved) salon, since a prospect is a potential client. The office makes the order from a note once the salon is approved. Reps may browse the shared catalogue with product, brand, group, SKU, variant, size and unit search, see permitted price and boolean availability only, and submit New Order Details and order requests; they cannot read exact inventory quantities, receipt/source metadata, movements, reservations or stock-count records. They may view their requests and relevant official orders; deliver and collect according to the approved workflow; view their own commission information and payment history. Reps must not create, approve or modify official orders. SAL-09 is reconciled with this read-only requirement. (MJ's 2026-11-20 decision further narrows the rep area to check-in/out, route, notes and Order Notes with no bag, rep delivery or money handling; that rep-area cleanup is a separate slice, recorded in `docs/log/2026-11-20-mj-rep-scope-stock-investors.md`.)

### Salon Customers
The Salon Portal uses the existing membership and authorization architecture. Salons log in through an invitation; view their own Salon account; browse the shared active product catalogue; see their own approved prices and boolean live availability only; submit order requests; view and track their orders; view permitted payment and account information. It must not expose exact inventory quantities, receipt/source metadata, movements, reservations or stock-count records. Strict Salon-to-Salon data isolation. Salon Customers are not an internal `user_profile.role`.

### Unified order workflow
One coherent Office review experience for Rep and Salon submissions. A Rep submission is an order request, not an official order. A Salon submission is also subject to Office approval. The Office can convert a Rep submission into an official order, create official orders directly, and approve or reject customer submissions. The canonical `sales_order` and `sales_order_line` model is reused, with no second order ledger. Requested order statuses are reconciled with the existing data model, keeping the business meaning without duplicate order systems or blindly added enum values.

### Delivery approval
The Manager-controlled delivery approval workflow (D-32). A Rep submission must not finalize stock movements, invoicing or order completion before the required Office approval.

### Commission and investor finances
Commission visibility, management and payment history as above, superseding the earned-only part of D-31. Investor finances stay separate from Rep commissions. Each investment may carry a promised recurring percentage return (monthly by default, or yearly) that the system calculates from the invested amount and the percentage; the office records payouts against it. There is no batch profit-sharing or distribution engine (amended 2026-11-20, decision 2026-11-20-mj-rep-scope-stock-investors; this supersedes the no-calculation rule of D-40 and D-43).

### Safeguards

Forward-only migrations; reuse of canonical entities; no duplicate tables, RPCs, dashboards, order engines, product catalogues, payment ledgers or CRM systems; permissions enforced in RLS and server-side RPCs, not only by hiding UI; historical records and audit trails preserved; idempotency and maker-checker preserved; integer paisa for money; supplier, cost and margin data never exposed to unauthorized users; no hard deletes of business records; offline Rep functionality preserved; branch and pull-request workflow; no direct push to `main` and no production data changes without authorization.

### Inventory workflow status

The anonymous inventory continuation extends the existing ledger and order engine only. It supports anonymous warehouse receipt attribution; quantity-blind catalogue availability; live availability validation for Rep, Salon and Office order paths; idempotent unavailable-demand capture with Owner-only in-app alerts; reservations derived from confirmed `sales_order` lines; cancellation release; actual-delivery reconciliation; and Owner/Manager AAL2 sales and stock reports. Requests do not reserve or deduct stock, and no catalog preview seeds inventory. Reps and Salons never receive exact quantities, source aliases, receipt history, movements, reservations or stock-count records. This implementation is PARTIALLY IMPLEMENTED — NOT VERIFIED end-to-end until the complete local real-backend and role-based browser journey passes. P1-05, B-63, supplier identity, supplier Vault access and production migration application remain incomplete or unverified.
