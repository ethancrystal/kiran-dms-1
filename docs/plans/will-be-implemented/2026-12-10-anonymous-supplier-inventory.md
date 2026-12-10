# Anonymous supplier inventory: future implementation scope

**Status:** Future scope. No implementation, no migration, no test run. Documentation and governance only as of 2026-12-10. This plan does not build receipts, aliases, reports or permissions.

**Decision:** D-64 (Owner, 2026-12-10). Inventory sources use persistent anonymous aliases Supplier 1, Supplier 2, and so on. An alias is an operational label, not a real supplier identity. The same alias is retained across goods-in receipts and inventory history. The initial workflow collects no real or legal supplier identity, contact, phone or WhatsApp number, email, address, identity document, invoice, contract, commercial term, credit or payment detail, or purchase order, and stores no mapping from an alias to a real identity. Owner and Manager see exact quantities, goods-in records and anonymous source labels; Sales Reps and Salon Clients see only Available or Not Available. This is separate from Supplier Vault. B-63 remains a Vault encryption decision: basic pgcrypto AES-256, migration 20261210002000; the 2026-12-10 decision to keep basic pgcrypto is preserved. This plan does not complete P1-05, P1-43 or B-63.

**Future workflow (not built):**

1. Goods-in receipt. The office selects an existing anonymous alias from a controlled list, enters SKU, explicit received quantity and unit. No unsafe default quantity. A receipt batch is replay-safe; each movement stores the alias; audit records the actor and time. No supplier identity, contacts, terms, costs, invoices, contracts or purchase orders are entered.
2. Alias persistence. Aliases are controlled and stable; the same source keeps its alias across receipts and history. There is no hidden mapping to a real identity. Adding a real supplier identity is out of scope for this initial workflow.
3. Stock movement and delivery reconciliation. Receipt increases warehouse stock; issue to a rep decreases warehouse and increases bag; sale/delivery decreases from the bag or warehouse; returns and adjustments increase stock. Movements are append-only. Requests and order cards do not deduct stock; reservations are explicit and separate from delivered sales. The receiving, issue, sale, return and adjustment paths must reconcile.
4. Permissions. Owner/Manager: exact quantities, goods-in records, anonymous aliases. Sales Reps and Salon Clients: only Available or Not Available. Enforce in SECURITY DEFINER functions and RLS, not UI. The current build still returns quantities to reps through app.rep_catalogue_availability and app.warehouse_availability; those functions must be audited and changed as part of the future fix.
5. Shared product search. Search by name, brand, group/category, SKU, variant, size and unit. No supplier, cost, margin or restricted batch fields.
6. Stockout attempts and Owner notification. Capture when a rep or salon tries to order or receive an unavailable SKU; notify the Owner; distinguish request, confirmed order, reservation and delivered sale. A cart or request never creates a sale or deducts stock.
7. Reporting. Receipts by alias; sales by channel (rep visit, office, salon portal); returns and adjustments; closing stock; the Owner/Manager views only. Reps and Salons never see quantities or aliases.

**Out of scope now:** application code, database schemas, migrations, API contracts, UI, tests, Supplier Vault changes, production systems, real supplier records, unrelated branches or worktrees. Do not mark P1-05, P1-43, B-63 or any other blocker complete by this plan.

**Acceptance criteria for a future slice:**

- A receipt records the alias, SKU, explicit quantity/unit, batch, date, actor and audit row; replay with the same key writes once.
- The same alias is accepted across receipts; a new receipt cannot silently change an alias.
- Stock movements reconcile: opening plus receipts minus issues/sales/deliveries plus returns/adjustments equals closing stock per SKU and location.
- Owner/Manager reads return exact quantities, goods-in records and aliases; Rep and Salon reads return only Available/Not Available.
- Database/API tests prove an anonymous rep or Salon token cannot read exact stock, aliases, goods-in records or supplier identity; UI hiding is not sufficient.
- Product search covers name, brand, group/category, SKU, variant, size and unit and returns no restricted fields.
- A stockout attempt is recorded and notifies the Owner without creating a sale or deducting stock.
- Requests, confirmed orders, reservations and delivered sales are distinct; only delivered sales/deliveries affect final stock after approval.
- No alias-to-real mapping exists or is accepted; if a real supplier is added later, it is a separate, owner-approved scope.

**Dependencies:** P1-04/P1-05; B-63 (Vault encryption, preserved); no real supplier data; future migration/API/UI/test work. The current code's rep quantity functions are the first audit target.