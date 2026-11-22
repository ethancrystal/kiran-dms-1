# Phase 1 requirement coverage matrix (P1-44)

Generated: 2026-11-22. Data: docs/coverage/matrix.yaml, filled from docs/coverage/population-source.md (row universe and cells); docs/03-requirements.md (requirement text); docs/16-project-completion-goal.md (roles); docs/ACTIVITY.md sections 7, 12, 14 (status words, board rows, blockers)

Counts by domain:

| Domain | Rows | No frontend | No evidence |
|---|---|---|---|
| Auth and devices | 4 | 0 | 0 |
| Admin, config and approvals | 4 | 1 | 1 |
| Territories and salons | 12 | 0 | 0 |
| Visits and routes | 10 | 2 | 1 |
| Inventory and stock | 13 | 3 | 3 |
| Orders and deliveries | 10 | 0 | 0 |
| Payments, cash and handovers | 14 | 2 | 1 |
| Commission | 4 | 0 | 0 |
| Investors | 3 | 0 | 0 |
| Invitations and salon membership | 9 | 0 | 0 |
| Control layer | 11 | 6 | 2 |
| Vault | 6 | 6 | 3 |
| Overview and reports | 3 | 0 | 0 |
| Offline and NFR | 12 | 10 | 5 |
| Independent agents | 5 | 5 | 5 |
| Total | 120 | 35 | 21 |

## Auth and devices

| ID | Requirement | Status | Frontend | Evidence |
|---|---|---|---|---|
| SEC-01 | Roles owner/manager/rep; permission matrix in RLS + server checks; manager never creates or promotes an owner/manager | IN PROGRESS | apps/web/app/office/(shell)/team/page.tsx; apps/web/lib/office-nav.ts | supabase/tests/rls-matrix.test.ts \| role × table × op matrix, with coverage guard; supabase/tests/schema-hygiene.test.ts \| RLS enabled and forced; supabase/tests/function-gates.test.ts \| role gates |
| SEC-02 | Office login: email + password + mandatory TOTP | IN PROGRESS | apps/web/app/office/login/page.tsx; apps/web/app/office/mfa/page.tsx; apps/web/proxy.ts | supabase/tests/foundation.test.ts \| owner at AAL1 cannot create users; supabase/tests/function-gates.test.ts \| TOTP enforced for office |
| SEC-03 | Rep login by email one-time code; device binding; new device needs office approval | IN PROGRESS | apps/web/app/page.tsx; apps/web/app/app/login/page.tsx; apps/web/app/app/page.tsx; apps/web/app/app/account/page.tsx; apps/web/app/office/(shell)/devices/page.tsx | supabase/tests/foundation.test.ts \| device binding; supabase/tests/device-guard.test.ts \| device guard; supabase/tests/verify-slices-1-3.test.ts \| nobody approves own device |
| SEC-04 | Sessions: rep 14 days with re-auth on sensitive actions; O/Mg 12 h; immediate revoke | IN PROGRESS | apps/web/app/office/(shell)/team/page.tsx; apps/web/app/office/(shell)/devices/page.tsx | supabase/tests/foundation.test.ts \| suspended rep cannot act, devices revoked |

## Admin, config and approvals

| ID | Requirement | Status | Frontend | Evidence |
|---|---|---|---|---|
| ADM-01 | Configure installment templates, credit rules, product groups/cycles, outcome codes, territories, commission plans | IN PROGRESS | apps/web/app/office/(shell)/settings/page.tsx; apps/web/app/office/(shell)/territories/page.tsx; apps/web/app/office/(shell)/products/page.tsx | supabase/tests/foundation.test.ts \| config defaults; owner-only config; supabase/tests/inventory.test.ts \| manager structures catalogue |
| ADM-02 | Company profile for documents (name, logo, address, phone) | IN PROGRESS | apps/web/app/office/(shell)/settings/page.tsx | none |
| ADM-03 | Gapless invoice/receipt numbering per financial year from 1 July | IN PROGRESS | none | supabase/tests/foundation.test.ts \| FY rolls over 1 July, sequential, rolled-back issue leaves no gap; supabase/tests/crm-attacks.test.ts \| failed delivery consumes no number |
| SEC-11 | Maker-checker: initiator never approves; approver, time, reason recorded | IN PROGRESS | apps/web/app/office/(shell)/approvals/page.tsx; apps/web/app/office/(shell)/deliveries/page.tsx; apps/web/app/office/(shell)/stock/page.tsx | supabase/tests/foundation.test.ts \| CHECK maker ≠ checker and direct postgres write refused; supabase/tests/office-approvals.test.ts \| approvals; supabase/tests/orders.test.ts \| discount approval consumed |

## Territories and salons

| ID | Requirement | Status | Frontend | Evidence |
|---|---|---|---|---|
| SAL-01 | Create a salon (any Karachi hair-care business) with name, type, address, area, pin, phones, contact, size, photo, notes, source | IN PROGRESS | apps/web/app/app/salons/new/page.tsx; apps/web/app/office/(shell)/salons/page.tsx; apps/web/app/office/(shell)/salons/[id]/page.tsx | supabase/tests/salons.test.ts \| a rep adds a salon only in its own territory, from field sources only — a replay returns the same row; supabase/tests/create-salon-blanks.test.ts \| salon blanks |
| SAL-02 | Exactly one territory per salon; derived from area or set manually by Mg | IN PROGRESS | apps/web/app/office/(shell)/territories/page.tsx; apps/web/app/office/(shell)/salons/[id]/page.tsx | supabase/tests/salons.test.ts \| a rep moves a salon only between areas of its own territories; supabase/tests/crm-attacks.test.ts \| territory scoping |
| SAL-03 | System-maintained pipeline stage; Mg/O override with mandatory reason | IN PROGRESS | apps/web/app/office/(shell)/salons/[id]/page.tsx; apps/web/app/app/salons/[id]/page.tsx | supabase/tests/salons.test.ts \| the stage cannot change without a stage_event, for any role — the office overrides with a mandatory reason and the history shows every move |
| SAL-04 | Credit profile: plan eligibility (cash/2/4), limit PKR, current exposure, overdue status | IN PROGRESS | apps/web/app/app/salons/[id]/page.tsx; apps/web/app/office/(shell)/salons/[id]/page.tsx; apps/web/components/salon-credit.tsx | supabase/tests/orders.test.ts \| only the owner sets plan and limit, with a reason — each change is a credit event; supabase/tests/audit-fixes.test.ts \| H4 exposure falls as salon pays |
| SAL-05 | One salon timeline (visits, orders, deliveries, payments, messages, notes, stages); office sees who did what from control.audit_event (D-39) | IN PROGRESS | apps/web/app/office/(shell)/salons/[id]/page.tsx; apps/web/components/timeline.tsx | supabase/tests/audit-fixes.test.ts \| timelines; supabase/tests/salons.test.ts \| history shows every move |
| SAL-09 | Rep sees only reachable salons, read-only; may add notes and propose (SAL-13); cannot edit, delete or export (D-35) | IN PROGRESS | apps/web/app/app/salons/page.tsx; apps/web/app/app/salons/[id]/page.tsx | supabase/tests/rep-readonly-timelines.test.ts \| R3 and D-35; supabase/tests/salons.test.ts \| reps read only through capped functions |
| SAL-10 | Bulk Excel import with field mapping and dry-run preview | IN PROGRESS | apps/web/app/office/(shell)/products/upload/page.tsx | packages/import/tests/dry-run.test.ts \| a clean file passes — an explicit mapping wins; apps/web/e2e-stack/sheet-upload.spec.ts \| the office uploads the template: preview, apply, and the products, prices and stock land in the database |
| SAL-13 | Rep proposes a salon (offline like PIP-07); pending until office approves/rejects append-only; office may add approved | IN PROGRESS | apps/web/app/app/salons/new/page.tsx; apps/web/app/office/(shell)/salons/approvals/page.tsx | supabase/tests/salon-approval.test.ts \| salon approval; supabase/tests/salon-self-signup.test.ts \| salon self signup |
| SAL-14 | Assignment and reachability (D-36): direct assignment beats territory; office-only; append-only history | IN PROGRESS | apps/web/app/office/(shell)/salons/[id]/page.tsx | supabase/tests/salon-approval.test.ts \| direct assignment limits rep (R4) and later assignment; supabase/tests/verify-slices-1-3.test.ts \| ending assignment takes salon away on every path |
| PIP-01 | Territories as named sets of areas; assign one or more to a rep | IN PROGRESS | apps/web/app/office/(shell)/territories/page.tsx; apps/web/app/app/page.tsx | supabase/tests/salons.test.ts \| only the office defines territories and assigns them, only to active reps — an assignment changes once, by being ended; supabase/tests/b33-decisions.test.ts \| B-33 decisions |
| CTL-09 | New-salon verification (OTP + manager call); unverified cash-only; interim: owner sets plan/limit by hand | IN PROGRESS | apps/web/app/office/(shell)/salons/[id]/page.tsx | supabase/tests/salons.test.ts \| verification guard asserted |
| CTL-18 | Salon phone change needs OTP on the new number + notice to the old; digest; duplicate-phone flag | IN PROGRESS | apps/web/app/office/(shell)/salons/[id]/page.tsx; apps/web/components/salon-contact.tsx; apps/web/components/duplicate-phones.tsx | supabase/tests/salons.test.ts \| only the office changes a primary phone, with a reason and the old contact stays as history — the same phone on two salons is flagged |

## Visits and routes

| ID | Requirement | Status | Frontend | Evidence |
|---|---|---|---|---|
| PIP-02 | Log a visit: salon, rep, arrival time, GPS, outcome, optional notes/photo; append-only | IN PROGRESS | apps/web/app/app/salons/[id]/page.tsx | supabase/tests/visits.test.ts \| a visit at the pin records server time, GPS and a zero distance, and moves a prospect to visited — UPDATE and DELETE refused |
| PIP-03 | Daily route: ordered stops with reason (manual build P1; auto-generation P2) | IN PROGRESS | apps/web/app/office/(shell)/routes/page.tsx; apps/web/app/app/route/page.tsx; apps/web/app/app/day/page.tsx | supabase/tests/routes.test.ts \| the office sets a rep's stops for today in order and reps cannot — reorder must name every stop once |
| PIP-05 | Cycle estimation per salon × product group; default cycles configurable (P1 thin: default cycle + last purchase, D-19) | IN PROGRESS | apps/web/components/opening-purchase.tsx | supabase/tests/routes.test.ts \| a second entry replaces the date of the same salon and group — a new default cycle for the product group applies at once |
| PIP-06 | Due-for-reorder tasks at due − 3 days; at-risk at due + 50% cycle (P1 thin due-list) | IN PROGRESS | apps/web/app/app/route/page.tsx; apps/web/app/app/day/page.tsx; apps/web/app/office/(shell)/routes/page.tsx | supabase/tests/routes.test.ts \| lists due, overdue and at-risk salons, most urgent first — edges at exactly 3 days and half cycle |
| PIP-07 | Prospect quick-add from the field in ≤60 s, works offline; proposal pending until office approves | IN PROGRESS | apps/web/app/app/salons/new/page.tsx | supabase/tests/salons.test.ts \| replay returns the same row |
| PIP-09 | Check-in/out gating; earlier open day blocks check-in until office force-close; unreconciled handover blocks next day (joins P1-07) | IN PROGRESS | apps/web/app/app/day/page.tsx; apps/web/app/office/(shell)/page.tsx; apps/web/components/open-rep-days.tsx | supabase/tests/visits.test.ts \| a visit before check-in is refused — an earlier day still open blocks check-in until the office closes it with a reason; supabase/tests/orders.test.ts \| needs an open day |
| MAP-01 | Rep territory map: all assigned salons as stage-coloured pins, live position, tap for card (stage, last order, balance, next cycle) | NOT STARTED | none | none |
| MAP-02 | Drop a pin by long-press in ≤60 s, name optional, type, photo, phone, chit; offline; geocoded to area on sync | IN PROGRESS | apps/web/app/app/salons/new/page.tsx | supabase/tests/salons.test.ts \| replay returns the same row |
| MAP-03 | Pin notes: dated, append-only, appear on the salon timeline | IN PROGRESS | apps/web/app/app/salons/[id]/page.tsx; apps/web/app/office/(shell)/salons/[id]/page.tsx | supabase/tests/salons.test.ts \| a rep adds a note to its own territory's salon and a replay returns the same row — notes refuse UPDATE and DELETE |
| MAP-12 | Map data obeys salon RLS and masking; other territories' pins as counts only; no pin-set export | IN PROGRESS | none | supabase/tests/salons.test.ts \| capped function and masking; supabase/tests/reverify3-attacks.test.ts \| §7.4 list-dump H-14; supabase/tests/crm-attacks.test.ts \| attacks |

## Inventory and stock

| ID | Requirement | Status | Frontend | Evidence |
|---|---|---|---|---|
| INV-01 | SKU master: line, product, variant, unit, barcode, selling price, active; cost lives in vault | IN PROGRESS | apps/web/app/office/(shell)/products/page.tsx | supabase/tests/inventory.test.ts \| the manager structures the catalogue and only the owner sets prices; supabase/tests/catalogue-prices.test.ts \| catalogue prices |
| INV-02 | Stock locations: warehouse(s) and one virtual bag per rep | IN PROGRESS | apps/web/app/office/(shell)/stock/page.tsx | supabase/tests/inventory.test.ts \| a rep bag must belong to an active rep and carry a value limit — only the owner creates bags |
| INV-03 | Append-only stock movements: receipt, issue, sale, return, return-to-warehouse, write-off, adjustment (reason) | IN PROGRESS | apps/web/app/office/(shell)/stock/page.tsx; apps/web/app/office/(shell)/stock/levels/page.tsx; apps/web/app/office/(shell)/deliveries/page.tsx; apps/web/app/app/stock/page.tsx | supabase/tests/inventory.test.ts \| no movement may leave a location below zero — movements, counts and demand append-only; supabase/tests/stock-receipt-restock.test.ts \| receipt single-use and audit chain |
| INV-04 | Live stock by location and SKU; rep sees own bag and warehouse availability (quantities only) | IN PROGRESS | apps/web/app/app/stock/page.tsx; apps/web/app/office/(shell)/stock/levels/page.tsx; apps/web/app/office/(shell)/stock/page.tsx | supabase/tests/inventory.test.ts \| a rep sees its own bag's movements only — office stock views exist and reps cannot call them |
| INV-05 | Daily stock close per rep (expected vs counted) with variance logged | IN PROGRESS | apps/web/app/app/day/page.tsx; apps/web/app/office/(shell)/stock/levels/page.tsx | supabase/tests/inventory.test.ts \| the rep's daily close records the variance and never changes stock |
| INV-06 | Reorder point per SKU (manual P1; computed P2) and low-stock alerts | IN PROGRESS | apps/web/app/office/(shell)/stock/levels/page.tsx | supabase/tests/inventory.test.ts \| office stock views and low stock against manual reorder points — reps cannot call them |
| INV-11 | Route-linked bag load: suggest per SKU for the next route day (demand − bag stock, capped), issue via two-party flow; shortages recorded as demand | NOT STARTED | none | none |
| INV-12 | Authorized business users see safe aggregate availability per sellable SKU; never locations, custody, cost or margin | DONE (self-reported) | apps/web/app/salon/page.tsx | supabase/tests/catalogue-availability.test.ts \| availability flag from active warehouses |
| INV-13 | Product pictures and descriptions; product-images bucket; office writes; signed-in staff and salon members read | IN PROGRESS | apps/web/app/office/(shell)/products/page.tsx; apps/web/app/salon/page.tsx | supabase/tests/catalogue-prices.test.ts \| picture path and bucket policies |
| CTL-05 | Stock issued to a rep capped by bag value limit; daily close; weekly random spot check recorded in-app | IN PROGRESS | apps/web/app/office/(shell)/stock/page.tsx; apps/web/app/office/(shell)/stock/levels/page.tsx; apps/web/app/app/stock/page.tsx | supabase/tests/inventory.test.ts \| the bag value limit and warehouse availability cap every issue; supabase/tests/rep-blind-stock-issues.test.ts \| blind issues |
| DEM-01 | Quick asked-for-could-not-sell capture: SKU or product group, qty, reason, salon; offline; append-only; idempotent | IN PROGRESS | apps/web/app/app/salons/[id]/page.tsx; apps/web/components/lost-demand.tsx | supabase/tests/inventory.test.ts \| a rep records demand it could not serve — a replay returns the same row and different content is refused; supabase/tests/salons.test.ts \| reach check |
| DEM-02 | Automatic shortfall capture when an order line, delivery, agent purchase or bag load is cut short, with outcome | NOT STARTED | none | none |
| DEM-03 | Lost-demand report by SKU/reason/territory/week; unconstrained demand feeds reorder points; supplier fill rate in vault | NOT STARTED | none | none |

## Orders and deliveries

| ID | Requirement | Status | Frontend | Evidence |
|---|---|---|---|---|
| ORD-01 | Office creates an official order (lines, salon price else list, discounts with approval, plan, delivery mode, optional delivering rep per A-16) | IN PROGRESS | apps/web/app/office/(shell)/orders/page.tsx; apps/web/components/order-form.tsx | supabase/tests/office-orders.test.ts \| office orders; supabase/tests/order-cards.test.ts \| convert |
| ORD-02 | Credit check at order time for installment plans; cash needs none; hard stop for request-derived orders; Mg/O override with reason | IN PROGRESS | apps/web/app/office/(shell)/orders/[id]/page.tsx; apps/web/components/salon-credit.tsx | supabase/tests/orders.test.ts \| installments within the limit are confirmed — over the limit or above eligibility the order is held, and a blocked salon still buys cash |
| ORD-03 | Order states draft → confirmed → delivered (full/partial) → closed; cancel only before delivery | IN PROGRESS | apps/web/app/office/(shell)/orders/[id]/page.tsx | supabase/tests/orders.test.ts \| rep cancels own draft and only office cancels confirmed; supabase/tests/deliveries.test.ts \| delivered cannot cancel |
| ORD-04 | Rep delivery is an immutable submission; office approval writes delivery, sale movement, invoice, installments (D-32); rep-less order delivered by office (A-18); D-49 signed acknowledgement | IN PROGRESS | apps/web/app/app/orders/[id]/deliver/page.tsx; apps/web/app/app/orders/page.tsx; apps/web/app/app/deliveries/page.tsx; apps/web/app/office/(shell)/deliveries/page.tsx; apps/web/app/office/(shell)/orders/[id]/page.tsx | supabase/tests/delivery-approval.test.ts \| pending goods, approval writes once, rejection settlement; supabase/tests/deliveries.test.ts \| deliveries |
| ORD-05 | Invoice/receipt document (branding, lines, totals, schedule, numbers); never supplier or cost | IN PROGRESS | apps/web/app/office/(shell)/invoices/page.tsx; apps/web/app/office/(shell)/invoices/[id]/page.tsx; apps/web/app/office/(shell)/orders/[id]/invoice/page.tsx; apps/web/app/office/(shell)/receipts/[id]/page.tsx; apps/web/app/app/receipts/[id]/page.tsx; apps/web/app/salon/invoices/[id]/page.tsx | supabase/tests/invoice-document.test.ts \| invoice document; supabase/tests/invoice-composer-signature.test.ts \| snapshot immutable and reprint unchanged |
| ORD-07 | SKU list price and per-salon price, set with reason, append-only, future orders only; dated price lists P2 | IN PROGRESS | apps/web/app/office/(shell)/products/page.tsx; apps/web/app/office/(shell)/salons/[id]/page.tsx | supabase/tests/catalogue-prices.test.ts \| D-37, append-only history, orders use salon price |
| ORD-11 | One canonical order system with explicit channels (office/salon_portal/rep_visit), creator, card link, delivering rep; acquisition vs current assignment kept apart | IN PROGRESS | apps/web/app/office/(shell)/orders/page.tsx | supabase/tests/order-cards.test.ts \| channel, creator and assigned rep |
| ORD-14 | Rep or salon submits an order request card with optional lines, never a price; edit/cancel until decided | IN PROGRESS | apps/web/app/app/order-notes/page.tsx; apps/web/app/app/cards/page.tsx | supabase/tests/order-cards.test.ts \| append-only, shape, rep saves card, ORD-14 |
| ORD-15 | One Requests queue for rep and salon requests; one-click convert through office_create_order; reject closes with reason | IN PROGRESS | apps/web/app/office/(shell)/orders/page.tsx | supabase/tests/office-orders.test.ts \| office orders; supabase/tests/order-cards.test.ts \| convert and dismiss; supabase/tests/requests-portal.test.ts \| requests portal |
| CTL-07 | No rep/salon discount authority; below-list needs a manager/owner other than the maker; owner's own order discount exempt and recorded (L-0390); SKU/per-salon prices O/M with reason (D-37, D-39) | IN PROGRESS | apps/web/app/office/(shell)/approvals/page.tsx; apps/web/app/office/(shell)/orders/page.tsx; apps/web/app/office/(shell)/products/page.tsx | supabase/tests/orders.test.ts \| a price below list holds the order until a manager approves and the rep cannot approve its own; supabase/tests/orders.test.ts \| above 10% or Rs 5,000 the owner decides |

## Payments, cash and handovers

| ID | Requirement | Status | Frontend | Evidence |
|---|---|---|---|---|
| PAY-01 | Installment templates CASH/INST2/INST4; each delivered order generates its schedule | IN PROGRESS | apps/web/app/office/(shell)/settings/page.tsx; apps/web/components/money-section.tsx | supabase/tests/payments.test.ts \| installments fixed at invoice, uneven totals, A-11 |
| PAY-02 | Record a payment against installments (cash/bank, amount, date, bank ref, optional slip photo) | IN PROGRESS | apps/web/app/app/salons/[id]/page.tsx; apps/web/app/office/(shell)/salons/[id]/page.tsx; apps/web/components/money-section.tsx | supabase/tests/payments.test.ts \| recording PAY-02 and PAY-11, replay, server time; supabase/tests/office-cash.test.ts \| office cash |
| PAY-03 | Receipt with sequential number per payment; sent to salon on WhatsApp/SMS (auto-send P2) | IN PROGRESS | apps/web/app/app/receipts/[id]/page.tsx; apps/web/app/office/(shell)/receipts/[id]/page.tsx; apps/web/app/office/(shell)/invoices/page.tsx | supabase/tests/payments.test.ts \| receipts |
| PAY-04 | Rep cash-in-hand ledger; visible to rep, Mg, O | IN PROGRESS | apps/web/app/app/handovers/page.tsx; apps/web/app/office/(shell)/handovers/page.tsx; apps/web/app/office/(shell)/reps/[id]/page.tsx; apps/web/app/office/(shell)/page.tsx | supabase/tests/handovers.test.ts \| handovers; supabase/tests/audit-fixes.test.ts \| M7 suspended-rep cash |
| PAY-05 | Daily handover: counted cash, computed variance, reason, append-only, reversal only | IN PROGRESS | apps/web/app/office/(shell)/handovers/page.tsx; apps/web/app/app/handovers/page.tsx | supabase/tests/handovers.test.ts \| counting and acknowledge, replays, who may |
| PAY-07 | Receivables ageing per salon, per rep, per territory | IN PROGRESS | apps/web/app/office/(shell)/receivables/page.tsx | supabase/tests/receivables-ageing.test.ts \| receivables ageing |
| PAY-08 | Overdue escalation ladder: manual flags P1 (block), timers/auto P2 | IN PROGRESS | apps/web/components/salon-credit.tsx | supabase/tests/orders.test.ts \| any office user blocks and a manager's unblock counts toward the cap |
| PAY-10 | Payments and handovers append-only; corrections are reversing entries | IN PROGRESS | apps/web/app/office/(shell)/salons/[id]/page.tsx; apps/web/components/salon-payments.tsx | supabase/tests/payments.test.ts \| append-only and audit; supabase/tests/audit-fixes.test.ts \| D-48 |
| PAY-11 | Partial payments and early settlement; schedule reflects what is paid | IN PROGRESS | apps/web/components/money-section.tsx; apps/web/app/app/salons/[id]/page.tsx; apps/web/app/office/(shell)/salons/[id]/page.tsx | supabase/tests/payments.test.ts \| PAY-02 and PAY-11, invoice reads stored installments |
| CTL-01 | Every payment generates a system receipt delivered to the salon's registered phone within 60 s; paper receipts not valid | NOT STARTED | none | supabase/tests/payments.test.ts \| receipt records only |
| CTL-02 | Payment recorded at the salon with GPS and server time; flag >300 m or >2 h after arrival | IN PROGRESS | apps/web/app/office/(shell)/salons/[id]/page.tsx; apps/web/components/salon-payments.tsx | supabase/tests/payments.test.ts \| CTL-02 flags |
| CTL-03 | Two-party daily handover; rep acknowledges the counted figure; disagreement locks for owner | IN PROGRESS | apps/web/app/app/handovers/page.tsx; apps/web/app/office/(shell)/handovers/page.tsx | supabase/tests/handovers.test.ts \| handovers |
| CTL-04 | Cash in office is a tracked balance; deposits recorded with slip photo and matched; >2 working days triggers owner alert | NOT STARTED | none | none |
| CTL-17 | Intraday cash cap: new cash collections refused above the threshold until handover/deposit; manager notified | IN PROGRESS | apps/web/app/office/(shell)/page.tsx; apps/web/components/money-section.tsx | supabase/tests/audit-fixes.test.ts \| D-47 intraday cash cap |

## Commission

| ID | Requirement | Status | Frontend | Evidence |
|---|---|---|---|---|
| CTL-13 | Commission on delivered and invoiced value of orders assigned to the rep; rate per rep and salon with a rep default, stamped at delivery approval; clawback and new-salon bonus P2 | IN PROGRESS | apps/web/app/office/(shell)/commission/page.tsx; apps/web/app/app/commission/page.tsx | supabase/tests/commission.test.ts \| rate stamped at approval D-38, earned derived from invoices, floored per invoice |
| FLD-01 | Rep profile: name, phone, CNIC (encrypted), photo, emergency contact, start date, territories, default commission rate | IN PROGRESS | apps/web/app/office/(shell)/team/page.tsx; apps/web/app/office/(shell)/reps/[id]/page.tsx; apps/web/app/office/(shell)/territories/page.tsx | supabase/tests/foundation.test.ts \| owner creates user and replay idempotent; supabase/tests/rep-detail-documents.test.ts \| rep detail read |
| FLD-03 | Commission plans: rate per rep and salon with a rep default; rep's read-only earned/paid/owed view for a date range P1; statement and bonus P2 | IN PROGRESS | apps/web/app/app/commission/page.tsx; apps/web/app/office/(shell)/commission/page.tsx; apps/web/app/office/(shell)/reps/[id]/page.tsx | supabase/tests/commission.test.ts \| commission |
| FLD-06 | Append-only commission payments and reversals with reasons; owed = earned − paid; separate from investor money | IN PROGRESS | apps/web/app/office/(shell)/commission/page.tsx | supabase/tests/commission.test.ts \| payments and reversals, FLD-06 |

## Investors

| ID | Requirement | Status | Frontend | Evidence |
|---|---|---|---|---|
| CAP-01 | Owner or manager records investors and append-only investments, money in paisa, office only; no investor login | IN PROGRESS | apps/web/app/office/(shell)/investors/page.tsx; apps/web/app/office/(shell)/investors/[id]/page.tsx | supabase/tests/investors.test.ts \| CAP-01 and CAP-02, statement running balances, AAL2-only, append-only |
| CAP-02 | Profit decisions typed (no formula), append-only payouts and reversals with reasons; totals derived | IN PROGRESS | apps/web/app/office/(shell)/investors/[id]/page.tsx | supabase/tests/investor-returns.test.ts \| accrual amount × % × whole periods, payout cap, leakage |
| CAP-03 | Investor money separate from commission, not posted to the cash ledger; OQ-23/26/27/28 stay open | IN PROGRESS | apps/web/app/office/(shell)/investors/page.tsx | supabase/tests/investors.test.ts \| separation and leakage asserts |

## Invitations and salon membership

| ID | Requirement | Status | Frontend | Evidence |
|---|---|---|---|---|
| SEC-13 | Salon portal identity is a separate membership linked to salon IDs, never a staff role; office invite or approved self-signup; one salon per login; audited | IN PROGRESS | apps/web/app/invite/[token]/page.tsx; apps/web/app/salon/signup/page.tsx; apps/web/app/salon/login/page.tsx; apps/web/app/office/(shell)/people/page.tsx; apps/web/app/office/(shell)/salons/approvals/page.tsx | supabase/tests/invitations.test.ts \| D-39, salon_me isolation, nothing-redeemed sees nothing; supabase/tests/salon-self-signup.test.ts \| salon self signup |
| SEC-14 | Portal RLS/RPCs enforce own-salon-only access; cross-salon tampering and revoked membership denied by tests | IN PROGRESS | apps/web/app/salon/page.tsx | supabase/tests/requests-portal.test.ts \| salon views; supabase/tests/invitations.test.ts \| isolation |
| SEC-15 | Customer functions expose only allow-listed catalogue/price/customer-document data; no supplier, cost, margin, location, rep GPS or CRM notes | IN PROGRESS | apps/web/app/salon/page.tsx | supabase/tests/catalogue-prices.test.ts \| no vault, cost or margin leakage |
| SEC-16 | Invitation token random, hashed, single use, 7 days, bound to the invited email; the invite page is the only login-creating page; no service-role key | IN PROGRESS | apps/web/app/invite/[token]/page.tsx | supabase/tests/invitations.test.ts \| pre-accept view, redemption, revoke; supabase/tests/service-role-scan.test.ts \| service-role scan |
| SEC-17 | Manager may invite/suspend/revoke reps and salons; only the owner creates or promotes an owner/manager; agent accounts owner-created | IN PROGRESS | apps/web/app/office/(shell)/people/page.tsx; apps/web/app/office/(shell)/team/page.tsx | supabase/tests/function-gates.test.ts \| role gates; supabase/tests/foundation.test.ts \| foundation |
| SAL-11 | Secure portal membership: invite/verify or approve the salon's own sign-up; link to the exact salon; activation/suspension/revocation | IN PROGRESS | apps/web/app/office/(shell)/people/page.tsx; apps/web/app/invite/[token]/page.tsx; apps/web/app/salon/signup/page.tsx | supabase/tests/invitations.test.ts \| invitations; supabase/tests/salon-self-signup.test.ts \| salon self signup |
| SAL-12 | Portal reads own profile, shared catalogue with own prices, own requests, orders/history, authorized invoices, payments and balance | IN PROGRESS | apps/web/app/salon/page.tsx; apps/web/app/salon/invoices/[id]/page.tsx | supabase/tests/requests-portal.test.ts \| requests portal; supabase/tests/invoice-composer-signature.test.ts \| salon reads own invoices only |
| ORD-12 | Salon submits an order request (not an official order) for its own salon; idempotent; office conversion runs the same checks | IN PROGRESS | apps/web/app/salon/page.tsx | supabase/tests/requests-portal.test.ts \| ORD-11, ORD-12 and ORD-13 |
| ORD-13 | Salon reads only its own requests and orders, states, permitted history and documents; nothing reserved before confirmation | IN PROGRESS | apps/web/app/salon/page.tsx | supabase/tests/requests-portal.test.ts \| requests portal; supabase/tests/order-steps-reminders.test.ts \| order steps reminders |

## Control layer

| ID | Requirement | Status | Frontend | Evidence |
|---|---|---|---|---|
| SEC-05 | Append-only audit of all writes to money, stock, salon, user and vault tables, plus all vault reads | VERIFIED | none | supabase/tests/foundation.test.ts \| chain verifies and tamper detected; supabase/tests/append-only-sweep.test.ts \| append-only sweep; supabase/tests/schema-hygiene.test.ts \| trigger on every table |
| SEC-06 | No bulk export/copy-all for reps; O/Mg exports watermarked with user + timestamp and logged | IN PROGRESS | none | supabase/tests/salons.test.ts \| caps and masking; supabase/tests/reverify3-attacks.test.ts \| list-dump H-14 |
| SEC-07 | Rate limits on list endpoints; page-size caps for reps | IN PROGRESS | apps/web/components/list-cap-note.tsx | supabase/tests/salons.test.ts \| a page holds at most 50 salons, whatever the caller asks for; apps/web/e2e/list-cap-note.spec.ts \| list-cap-note spec |
| SEC-08 | One-click offboarding: disable user, revoke sessions and devices, reassign territories, snapshot bag stock and cash | IN PROGRESS | apps/web/app/office/(shell)/team/page.tsx | supabase/tests/b33-decisions.test.ts \| offboarding final, SEC-08; supabase/tests/foundation.test.ts \| suspended cannot act |
| SEC-10 | Backups: PITR + weekly encrypted off-site export; restore drill quarterly | IN PROGRESS | none | scripts/backup/manifest.test.mjs \| manifest compare, 9 pass |
| SEC-12 | Audit log in a schema no app role can write; hash-chained; mirrored nightly to owner-controlled storage | IN PROGRESS | none | supabase/tests/foundation.test.ts \| chain and append-only even for postgres; supabase/tests/verifier-attacks.test.ts \| chain after attacks |
| CTL-06 | Adjustments/write-offs need reason and photo; owner approval above a configurable threshold; all in the daily digest | IN PROGRESS | apps/web/app/office/(shell)/stock/page.tsx; apps/web/app/office/(shell)/deliveries/page.tsx; apps/web/app/office/(shell)/approvals/page.tsx | supabase/tests/inventory.test.ts \| adjustments need an approval, used once, owner above the threshold; supabase/tests/audit-fixes.test.ts \| maker ≠ checker adjustments |
| CTL-08 | Credit overrides and unblocks logged with reason, capped per salon per month, listed in the daily digest | IN PROGRESS | apps/web/components/salon-credit.tsx | supabase/tests/orders.test.ts \| manager overrides are capped at 2 per salon per month (CTL-08) and the owner is not capped |
| CTL-11 | Weekly random balance-confirmation sample (manual list P1); mismatches open a case | NOT STARTED | none | none |
| CTL-15 | Daily owner exception digest (in-app and WhatsApp) over every override, adjustment, variance, discount, credit note, unblock, new device, failed sync, vault read, anomaly, agent purchase, invitation, price change, commission event, payout | NOT STARTED | none | none |
| CTL-16 | Company bank details owner-only to change, MFA re-auth, notification to owner contacts | IN PROGRESS | apps/web/app/office/(shell)/settings/page.tsx | supabase/tests/foundation.test.ts \| only the owner may change configuration |

## Vault

| ID | Requirement | Status | Frontend | Evidence |
|---|---|---|---|---|
| VLT-01 | Supplier records in a separate schema, no direct API exposure, readable only via role-checked functions | NOT STARTED | none | supabase/tests/schema-hygiene.test.ts \| supplier_vault is unreachable for every application role; supabase/tests/verifier-attacks.test.ts \| vault isolation |
| VLT-02 | POs and goods receipts in the vault; receipt creates the public movement without cost or supplier reference | NOT STARTED | none | none |
| VLT-03 | Cost price and margin visible only to O/Mg on vault screens; never joined into a rep-reachable view | NOT STARTED | none | supabase/tests/schema-hygiene.test.ts \| no public column name hints at supplier or cost data |
| VLT-04 | Every vault read audit-logged with user, time, record and purpose | NOT STARTED | none | none |
| VLT-05 | Vault documents in a private bucket, signed URLs ≤ 5 minutes, O/Mg only | NOT STARTED | none | none |
| VLT-06 | Vault access is a revocable per-user grant (default on for O/Mg), not implied by role | IN PROGRESS | none | supabase/tests/foundation.test.ts \| managers get the vault grant by default (VLT-06) and reps can never hold it — revocation takes effect on the next request |

## Overview and reports

| ID | Requirement | Status | Frontend | Evidence |
|---|---|---|---|---|
| RPT-01 | Owner dashboard: today's sales, collections, cash in reps' hands, overdue total, low-stock count, reps checked in (first part built, P1-26) | IN PROGRESS | apps/web/app/office/(shell)/page.tsx; apps/web/app/office/(shell)/reps/page.tsx; apps/web/components/investor-month.tsx | supabase/tests/overviews.test.ts \| home counts recomputed; apps/web/e2e-stack/overviews.spec.ts \| overviews spec |
| RPT-02 | Receivables ageing; sales by territory/product/salon type; stock by location | IN PROGRESS | apps/web/app/office/(shell)/receivables/page.tsx; apps/web/app/office/(shell)/stock/levels/page.tsx | supabase/tests/receivables-ageing.test.ts \| receivables ageing; supabase/tests/inventory.test.ts \| office stock views |
| MSG-03 | Internal notifications to Mg/O: variance, overdue thresholds, new-device requests, failed syncs (in-app P1; push/WhatsApp P2) | IN PROGRESS | apps/web/components/order-steps.tsx; apps/web/components/reminder-log.tsx; apps/web/app/office/(shell)/settings/page.tsx | supabase/tests/order-steps-reminders.test.ts \| order steps reminders |

## Offline and NFR

| ID | Requirement | Status | Frontend | Evidence |
|---|---|---|---|---|
| NFR-01 | Offline-first rep app: capture with no connectivity, sync within 60 s, server-side conflicts, rep notified of rejections | IN PROGRESS | apps/web/app/app/outbox/page.tsx | apps/web/e2e/outbox-queue.spec.ts \| outbox queue; apps/web/e2e/outbox-classify.spec.ts \| outbox classify; apps/web/e2e/outbox-gate.spec.ts \| outbox gate; apps/web/e2e/outbox-drain.spec.ts \| outbox drain; apps/web/e2e/outbox-history.spec.ts \| outbox history; apps/web/e2e/outbox-access.spec.ts \| outbox access; apps/web/e2e/outbox-signout.spec.ts \| outbox signout; apps/web/e2e/outbox-crypto.spec.ts \| outbox crypto |
| NFR-02 | Low-end Android: first load ≤ 3 s on 3G; interactions ≤ 200 ms; rep shell < 300 KB gzipped | IN PROGRESS | none | apps/web/e2e/rep-login.spec.ts \| rep shell ≤ 300 KB gzipped, ~199.9 KB logged |
| NFR-03 | English-only UI (D-42, supersedes bilingual); Roman Urdu accepted in free text | IN PROGRESS | apps/web/app | apps/web/e2e/rep-login.spec.ts \| English-only check; apps/web/e2e-stack/rep-detail-documents.spec.ts \| Urdu-script detector on documents |
| NFR-04 | Availability: 99.5% monthly back office; rep app usable offline | NOT STARTED | none | none |
| NFR-05 | Data integrity: money/stock append-only; balances derivable by replay; nightly integrity job | IN PROGRESS | none | supabase/tests/append-only-sweep.test.ts \| append-only sweep; supabase/tests/inventory.test.ts \| inventory |
| NFR-06 | Auditability: any record answers who/when/what-before/what-after | IN PROGRESS | none | supabase/tests/foundation.test.ts \| row shape and chain |
| NFR-07 | Security baseline: OWASP ASVS L2 target; RLS on every table; no service-role key in clients; secrets in env only | IN PROGRESS | none | supabase/tests/service-role-scan.test.ts \| service-role scan; supabase/tests/schema-hygiene.test.ts \| RLS and search_path |
| NFR-08 | Privacy: minimum personal data; CNIC encrypted; salon contact deletion on request with anonymised ledger | NOT STARTED | none | none |
| NFR-09 | Cost: ≤ USD 60/month at launch scale | NOT STARTED | none | none |
| NFR-10 | Recoverability: RPO ≤ 24 h (PITR minutes), RTO ≤ 4 h | NOT STARTED | none | none |
| NFR-11 | Observability: error tracking, sync failure dashboard, audit log search | NOT STARTED | none | none |
| NFR-12 | Testability: automated RLS (every role × table), money arithmetic, stage machine | IN PROGRESS | none | supabase/tests/rls-matrix.test.ts \| role × table coverage guard; supabase/tests/orders.test.ts \| orders; supabase/tests/deliveries.test.ts \| deliveries; supabase/tests/payments.test.ts \| payments; supabase/tests/commission.test.ts \| commission; supabase/tests/salons.test.ts \| stage machine |

## Independent agents

| ID | Requirement | Status | Frontend | Evidence |
|---|---|---|---|---|
| AGT-01 | Agent role and onboarding: anyone applies; owner creates the account; agents sign in like reps | NOT STARTED | none | none |
| AGT-02 | Agent price per SKU in its own table, owner-only, never readable by reps; no price = not sold to agents | NOT STARTED | none | none |
| AGT-03 | Agent purchase cash-and-carry: paid in full before stock leaves; numbered invoice/receipt; sale_to_agent; never on credit | NOT STARTED | none | none |
| AGT-04 | Agent app: own purchases, catalogue with agent prices and warehouse availability, optional pre-order request — the only thing an agent sends back | NOT STARTED | none | none |
| AGT-06 | No recruitment pay: no commission, bonus or override for enrolling agents | NOT STARTED | none | none |

## Backlog

- MAP-01 (Visits and routes) — NOT STARTED — Status cell: NOT STARTED (P1-03). H-21 map/places provider needs MJ approval; B-30 pin not mandatory; salons without a pin cannot be drawn. Frontend cell: none (P1-03 NOT STARTED; no map UI anywhere). Evidence cell: none found (data feed only per audit:smr)
- INV-11 (Inventory and stock) — NOT STARTED — Status cell: NOT STARTED (P1-17). Depends on DEM-02 capture; P1-17 refs INV-11, DEM-02, DEM-03. Evidence cell: none found
- DEM-02 (Inventory and stock) — NOT STARTED — Status cell: NOT STARTED (P1-17). Deliveries raise 23514 on shortage (audit:smr defect 7), nothing recorded; agent purchases and bag loads do not exist. Evidence cell: none found
- DEM-03 (Inventory and stock) — NOT STARTED — Status cell: NOT STARTED (P1-17 report part; P2 rest). Inventory-07 restock estimate (P2-05) exists backend-side with tests (20261121010000) but is Phase 2. Evidence cell: none found
- CTL-01 (Payments, cash and handovers) — NOT STARTED — Status cell: NOT STARTED (P0-07 adapters stubbed; P1-07 scope). B-08 WhatsApp/SMS ownership; invoice wording states only the numbered receipt is valid (English, D-42). Frontend cell: none for delivery (receipt pages exist, see PAY-03). The 60-second delivery path has no test
- CTL-04 (Payments, cash and handovers) — NOT STARTED — Status cell: NOT STARTED (P1-07 note deposits not started; slice C7). office_cash.max_age_working_days unread; no storage for slips. Evidence cell: none found
- CTL-11 (Control layer) — NOT STARTED — Status cell: NOT STARTED (P1-08). Automated WhatsApp confirmation is P2-06. Evidence cell: none found
- CTL-15 (Control layer) — NOT STARTED — Status cell: NOT STARTED (P1-08). B-11 (MJ runs the routine) open. Evidence cell: none found
- VLT-01 (Vault) — NOT STARTED — Status cell: NOT STARTED (P1-05). Doc 07 encryption gap recorded (alignment §2); worktree in flight (C0)
- VLT-02 (Vault) — NOT STARTED — Status cell: NOT STARTED (P1-05). Goods-in exists as a public-path function only. Goods-in UI is slice C1. Evidence cell: none found (row-specific)
- VLT-03 (Vault) — NOT STARTED — Status cell: NOT STARTED (P1-05). Preventive control only
- VLT-04 (Vault) — NOT STARTED — Status cell: NOT STARTED (P1-05). control.phone_reveal is the pattern to copy (audit:mcv). Evidence cell: none found
- VLT-05 (Vault) — NOT STARTED — Status cell: NOT STARTED (P1-05). No storage policy anywhere in migrations. Evidence cell: none found
- NFR-04 (Offline and NFR) — NOT STARTED — Status cell: NOT STARTED (no board task; phase unsure). No uptime monitor or SLO doc; offline half = NFR-01. Evidence cell: none found
- NFR-08 (Offline and NFR) — NOT STARTED — Status cell: NOT STARTED (P1-11 partial scope; phase unsure). Hard deletes blocked by design — erasure needs a deliberate exception. Evidence cell: none found
- NFR-09 (Offline and NFR) — NOT STARTED — Status cell: NOT STARTED (unmeasurable from repo; phase unsure). MFA needs Supabase Pro (config comment). Evidence cell: none found
- NFR-10 (Offline and NFR) — NOT STARTED — Status cell: NOT STARTED (phase unsure). Restore drill is Gate 1 / P1-12 remainder. Evidence cell: none found
- NFR-11 (Offline and NFR) — NOT STARTED — Status cell: NOT STARTED (phase unsure). All three parts missing. Evidence cell: none found
- AGT-01 (Independent agents) — NOT STARTED — Status cell: NOT STARTED (P1-15). B-31(g) agent representation open; OQ-20 identity data. Evidence cell: none found
- AGT-02 (Independent agents) — NOT STARTED — Status cell: NOT STARTED (P1-15). agent_price table absent. Evidence cell: none found
- AGT-03 (Independent agents) — NOT STARTED — Status cell: NOT STARTED (P1-15). Needs payments (built) plus a purchase function. Evidence cell: none found
- AGT-04 (Independent agents) — NOT STARTED — Status cell: NOT STARTED (P1-15; Pri S, Phase 1). Phase 1 by the doc 03 phase column despite Pri S. Evidence cell: none found
- AGT-06 (Independent agents) — NOT STARTED — Status cell: NOT STARTED (P1-15). A-06 (SECP, Companies Act 2017 s.301). Evidence cell: none found

## Evidence gaps

- ADM-02 (Admin, config and approvals) — evidence none
- MAP-01 (Visits and routes) — evidence none
- INV-11 (Inventory and stock) — evidence none
- DEM-02 (Inventory and stock) — evidence none
- DEM-03 (Inventory and stock) — evidence none
- CTL-04 (Payments, cash and handovers) — evidence none
- CTL-11 (Control layer) — evidence none
- CTL-15 (Control layer) — evidence none
- VLT-02 (Vault) — evidence none
- VLT-04 (Vault) — evidence none
- VLT-05 (Vault) — evidence none
- NFR-04 (Offline and NFR) — evidence none
- NFR-08 (Offline and NFR) — evidence none
- NFR-09 (Offline and NFR) — evidence none
- NFR-10 (Offline and NFR) — evidence none
- NFR-11 (Offline and NFR) — evidence none
- AGT-01 (Independent agents) — evidence none
- AGT-02 (Independent agents) — evidence none
- AGT-03 (Independent agents) — evidence none
- AGT-04 (Independent agents) — evidence none
- AGT-06 (Independent agents) — evidence none
