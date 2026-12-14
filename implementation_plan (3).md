# Kiran DMS — Holistic End-to-End Integration, Architecture & Completion Plan

A complete, unified frontend-to-database engineering plan connecting every Kiran DMS user role, UI route, offline queue, API handler, RLS policy, database trigger, canonical table, and data point across isolated per-surface Supabase projects—taking the system cleanly from AI Studio staging through full Phases 1–3 production readiness on Railway.

> [!NOTE]
> **Correction pass, 2026-11-26.** This plan was corrected against `origin/main` 0a5246e per the strict review in `derived/review/implementation-plan-7-review.md` and its six area reports (ordering, inventory, billing, rep, backend-security, frontend-auth/filesize). Feature-level claims now state what actually exists: the wired sheet import is CSV-only; the offline outbox is built but unwired; the 60-minute check-in grace is enforced nowhere (B-31c); `stock_lot` batch/expiry shipped unwired against B-46; `office_close_order`, bank deposits, owner receivable write-offs, `/api/invoices/[id]/pdf` and `/api/cron/reminders` are shipped; the superseded rep pages are already redirect stubs; the orphan `office_bulk_import_catalogue` parallel import path awaits MJ's retire-or-keep decision. The security-architecture section (SECURITY DEFINER + pinned search_path, RLS enable+force, append-only + SHA-256 chain, vault isolation, paisa money) was verified accurate. File:line evidence lives in `derived/review/*.md`.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Four strategic architectural choices were confirmed during scoping and govern every table, policy, RPC, and UI flow in this plan. Pending owner thresholds retain safe, fail-closed database defaults until explicitly adjusted in `public.app_config`.

- **Confirmed Decision 1 — Full Roadmap Projection (Phases 1 to 3)**: Close every Phase 1 operational, offline, import, PDF, and verification gap first (MVP Go-Live), then layer Phase 2 growth automation, OpenStreetMap field telemetry, and reconciliation, followed by Phase 3 public e-commerce (`khsalon.com` + Shopify sync), full `supplier_vault` UI, and multi-warehouse scale.
- **Confirmed Decision 2 — Separate Supabase Projects Per Surface**: Bind each deployed surface—**Field Rep App** (`/app`), **Office Console** (`/office`), **Salon Portal** (`/salon`, `/invite`), and **Public Storefront** (`/shop`)—to its dedicated Supabase project credentials via surface-aware environment resolution, auth middleware, and client factories, with graceful single-project fallback in unified AI Studio staging.
- **Confirmed Decision 3 — Streamlined Field Rep Experience**: Focus `/app` around shift check-in/out (a 60-minute offline grace window is planned but NOT enforced anywhere yet — B-31c deferred, see status notes), route planning, read-only salon records, visits/follow-ups, lost demand, and Order Notes (including pending/unapproved prospect salons), retiring legacy bag-count, rep delivery, and cash handover flows from rep navigation while keeping canonical office controls intact (status 2026-11-26, origin/main 0a5246e: already shipped — `/app/stock`, `/app/deliveries` and `/app/handovers` are 10-line redirect stubs to `/app` with no dashboard links; office counterparts and their DB grants/tests remain).
- **Confirmed Decision 4 — All Four Prioritized Completion Workstreams**:
  1. Wire the encrypted IndexedDB outbox (`submit` + `startSync`) into active `/app` flows plus Web App Manifest & Serwist service worker.
  2. Add CSV bulk product & opening stock upload inside `/office` (the wired path is CSV-only; Excel `.xlsx` is deferred in code) plus overdue UI parity fixes (`B-41` manager product groups; `B-45` partial-order closure — `app.office_close_order` already ships the delivered-and-settled case, the decided part-delivered remainder closure is still open).
  3. Server-side A4 invoice PDF generation with company logo and audited customer signatures (`B-46`) is shipped (`/api/invoices/[id]/pdf`; no watermark exists in the PDF — only the draft HTML print sheet marks drafts), as is the authenticated reminder cron endpoint (`/api/cron/reminders`); remaining work is the Railway schedule + email adapter (`B-61`).
  4. Relocate public storefront reads out of `app` (`B-62`), verify invoice reversal exclusions (`B-52`), and verify every requirement end-to-end with zero-mock DB & Playwright suites. Status 2026-11-26: bank deposits and owner receivable write-offs already shipped (migration 20261122020000 + `/office/deposits` and `/office/writeoffs`); the owner audit viewer shipped; the anomaly/digest additions remain.

> [!NOTE]
> **Pending Policy Thresholds & Live Repo Gates (Safe Fail-Closed Defaults Active)**:
> - `B-63` (Open Draft PR `#137`): Choose supplier vault encryption approach—logged plain-text deviation under strict RLS/vault grants, `pgcrypto` server-key encryption, or full `pgsodium` CI parity—before merging `vault_suppliers`.
> - `B-64` / `C4` vs `PR #137`: Draft PR `#137` appends `vaultRpc` (`+11` lines) to the RPC client and adds `B-63` to the board; either allow `C4` (shared database types & typed RPC client) to proceed on a dedicated branch and rebase trivially, or merge/close `#137` first so `C5` (offline outbox wiring) is unblocked.
> - `B-48` / `B-49` / `B-50` / `B-51`: Payment reversal manager cap, dispute settlement variance amounts, small write-off maker-checker threshold, and near-cap rep alerts remain safely behind `app_config` defaults.
> - `B-61`: Transactional email vendor & verified sender address — reminder job runs safely with a dry-run `not_configured` guard until credentials are populated in Railway Variables.

---

## 1. Overview & Core Concept

- **What It Does**: Kiran DMS is an append-only, ledger-backed Distribution Management System for Kiran Company. Every rupee figure runs in integer paisa (`bigint`), every business table enforces strict Row-Level Security (`ENABLE` + `FORCE ROW LEVEL SECURITY`), every write passes exclusively through `SECURITY DEFINER` PostgreSQL RPCs with pinned `search_path`, and every mutation writes a SHA-256 hash-chained audit record.
- **Five Trust-Isolated Personas**:
  - **Owner**: Full operational + governance authority (system thresholds, company bank details, owner-only receivable write-offs, role changes, vault grants, audit chain & anomaly oversight, emergency break-glass).
  - **Manager**: Equal operational authority (`AAL2` TOTP required) across onboarding, catalogue, product groups (`B-41`), stock bulk upload, order conversion, delivery approval (`approver != submitter`), credit boosts within cap, commissions, and recurring investor entries—strictly blocked from owner governance and role escalation.
  - **Field Sales Rep (`/app`)**: Low-bandwidth mobile PWA operator scoped strictly to assigned territories (`app.rep_can_reach_salon`), approved hardware (`x-kiran-device`), and active `rep_day` shifts to record check-ins, route adjustments, visits, lost demand, prospect proposals, and Order Notes.
  - **Salon Member (`/salon` & `/invite`)**: External B2B buyer isolated via `public.salon_membership` (never mixed into staff `app_role`) to inspect personal prices, binary warehouse stock availability (`In stock` / `Not available`), submit/edit/cancel order requests, track live fulfillment steps, and download issued invoices/statements.
  - **Public Shopper & Automated Systems (`/shop`, `/api/cron/*`, Phase 2–3 Agents)**: Unauthenticated storefront shoppers limited strictly to published catalogue availability and checkout in isolated `storefront` schema; background reminder scheduler restricted exclusively to service-role RPCs; future Independent Agents separated from company bag stock custody.

---

## 2. User Experience & Visual Design

### End-to-End User Journeys

1. **Field Rep Offline-First Shift (`/app`)**:
   - *Sign-In & Device Gate*: Email OTP login → browser generates/persists `x-kiran-device` hardware fingerprint → `app.register_device` creates `pending` device row → Manager/Owner approves device in `/office/devices` → rep workspace unlocks.
   - *Start Day & Route*: Rep taps *Start Day* (captures client GPS + timestamp; the 60-minute offline grace validation is enforced nowhere — the server stores the client timestamp unconditionally and the code records B-31c as deferred to the P1-09 offline layer, operational_completion.sql:18-21) → reorders today's stops on `/app/route` (`44px` thumb buttons) or adds any reachable salon.
   - *Prospect, Visit & Order Notes*: On `/app/salons` rep proposes a prospect salon (`approval_status = 'pending'`); on `/app/order-notes` rep captures desired SKUs/quantities & notes (1–2,000 chars) for both approved and pending prospect salons; on offline drops the encrypted IndexedDB outbox is the planned flow — confirm `"Saved on phone"` immediately, link dependent actions to queued parent IDs, auto-drain on reconnect (`online` / focus / 30s tick), and surface any server refusal under `/app/outbox` (*Waiting to send*). Status 2026-11-26 (origin/main 0a5246e): the outbox is built and unit-tested but NOT wired — `outbox.submit` has no production caller (only an orphan feedback module), `enqueue`/`startSync` have zero callers, and every rep write goes direct through `lib/rpc.ts`; offline capture does not exist end to end and `/app/outbox`'s "items are sent by themselves" copy is currently false.
2. **Office Operational Command (`/office`)**:
   - *MFA Lock*: Email/password login + mandatory TOTP challenge (`/office/mfa`) upgrades JWT to `AAL2`; every `app.is_office()` check fails closed on `AAL1`.
   - *Bulk Setup & Order Conversion*: Manager uploads CSV sheets on the `/office/products` upload page — the wired path is CSV-only (`sheet-import.ts`: "Excel .xlsx is deferred"), with a dry-run preview before any write (per-row Problems column; nothing is written while a row has an error), and product groups, products, SKUs, list prices, and warehouse opening balances applied through per-row RPCs under a sha256 file-hash batch id (replay returns `replay:true`); converts any queued Rep Order Note or Salon Request into an official `sales_order` in one click via `app.office_create_order`.
   - *Delivery Finalization & Official PDF*: Delivery completion captures customer signature (`delivery_signature` + hash of exact lines), passes office maker-checker (`app.office_approve_delivery` / `app.office_deliver`), invokes `app.finalise_delivery` (deducting warehouse stock, issuing gapless `INV-<FY>-<seq>`, snapshotting `invoice_snapshot`, generating `installment` rows, and stamping `commission_rate_bp`), and streams an official logo-embedded A4 PDF via `/api/invoices/[id]/pdf`.
   - *Money, Commissions & Investors*: Office records bank deposits with slip photos, executes owner-only receivable write-offs, reconciles rep commissions, and tracks investor deposits + automated monthly/yearly percentage accruals (`return_pct`, `return_period`).
3. **Salon Portal (`/salon` & `/invite/[token]`)**:
   - Invited or self-registered (`salon_signup_request` → `office_decide_signup`) salon logs in via 6-digit email OTP, lands cleanly on `/salon` with direct navigation links (`AUTH-16` resolved), sees binary `in_stock` badges (`INV-12`), submits requests, tracks `salon_order_steps`, and views personal invoices/balance.

### Visual Identity, Spatial Math & Theme Standards

- **Enterprise Office Console (`/office`)**: Structured `1440px` desktop workspace with a `240px–260px` collapsible left sidebar, contextual top bar adhering to the strict 3-zone contract (breadcrumb/brand wordmark, concise single-line nav links, `<= 2` primary action buttons), single-elevation containers (`1px solid var(--border)`), zero nested card borders, and compact `36px–44px` table rows with right-aligned numeric columns.
- **Mobile-First Field PWA (`/app`)**: Touch-ergonomic `375px–430px` layout expanding seamlessly to 2–3 balanced columns on tablets/desktops (zero isolated mobile strips in empty space). Minimum `44×44px` hitboxes on all interactive controls; natural bottom thumb-zone placement for primary actions while keeping aggregate fixed headers/bars under `15%` of viewport height.
- **Salon Portal & Public Shop (`/salon`, `/shop`)**: Editorial 3-column desktop / 2-column tablet product catalogue grid with uniform `4:3` image containers (`65%–75%` of card height over neutral paper backdrops), single contiguous order-request module, and CSS SVG fallbacks preventing any broken image frame.
- **Typography & Color Discipline**:
  - *Font System (2+1 Rule)*: **Plus Jakarta Sans** (display headings, navigation, metrics) paired with **DM Sans** (form controls and dense prose) plus **JetBrains Mono** (`font-variant-numeric: tabular-nums`) across all currency (`Rs` formatted from integer paisa), quantities, dates (`Asia/Karachi`), ageing buckets, and document numbers.
  - *60-30-10 Palette*: Warm alabaster `#FAF7F5` light / `#171413` dark neutral canvas (60%), subtle paper cards `#FFFFFF` / `#211D1B` with `#E6DFDB` / `#3A3330` hairlines (30%), signature plum-burgundy `#7A2E4A` (`#D77A9C` dark mode) reserved strictly for primary CTAs and `focus-visible` outlines (10%), configured with Tailwind `@custom-variant dark` and semantic emerald/amber/crimson paired with explicit text labels (zero hue-only states).
  - *Anti-Slop Restraint*: Unboxed typographic separators (`·`, `/`) for static metadata instead of capsule pill spam; zero pulsing status dots on static labels; zero thick left accent borders; zero ungrounded buttons or telemetry tickers.

### Interactive Feedback, Offline UX & PWA Compliance

- Native Next.js Web App Manifest (`display: "standalone"`, `short_name: "Kiran Field"`, padded maskable & `192px`/`512px`/`180px` PNG icons), Serwist service worker precaching `/app` offline shell routes, live network status banner (`Offline Mode`), integrated `PWAInstallButton` (handling Chromium install prompt + iOS *Add to Home Screen* modal), skeleton loaders (`<= 2px` geometry variance), and verbatim surfacing of every PostgreSQL constraint error.

---

## 3. Key Product Decisions & Trade-Offs

- **Surface-Aware Multi-Project Resolver vs. Global Single Env**: Upgrade runtime env configuration, browser client, SSR server client, and Next.js proxy middleware to resolve Supabase URLs/anon keys per surface (`FIELD`, `OFFICE`, `PORTAL`, `SHOP`), falling back cleanly to shared project vars in unified staging. *Trade-off*: Slightly more explicit surface mapping at boot in exchange for full Railway multi-project blast-radius isolation and zero 500 crashes when staging keys are unset.
- **PostgreSQL-Authoritative Business Logic + Narrow Node API Routes**: Keep all permissions, validations, balances, and ledgers inside RLS + `app.*` `SECURITY DEFINER` RPCs; restrict Next.js Route Handlers strictly to binary/scheduled tasks browsers cannot perform safely (`/api/invoices/[id]/pdf`, `/api/cron/reminders`, `/api/import/parse`). *Trade-off*: Node layer stays stateless and thin, preventing business rule bypass across direct PostgREST callers and web routes.
- **Encrypted Client-Side IndexedDB Outbox vs. Online-Only Rep Forms**: Activate the prebuilt AES-GCM WebCrypto IndexedDB queue (`outbox.submit` + `startSync`) across `/app` forms alongside server-enforced 1-hour check-in grace validation (`B-31c`). *Status 2026-11-26*: the queue is built and unit-tested with zero wired callers (C5/P1-09 still open), and the server-side grace validation is deferred with B-31c — neither is live. *Trade-off*: Requires careful dependent-ID chaining (`dependsOn`) on offline check-ins/prospects, yielding uninterrupted operation inside basement salons.

---

## 4. Holistic End-to-End Architecture: Schemas, Roles, Policies, Functions & Data Points

### A. Multi-Surface & Database Zone Architecture

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│              AI STUDIO STAGING (Unified)  <──Git──>  RAILWAY (Per-Surface Prod)  │
└──────────────┬────────────────────────┬────────────────────────┬────────────────┘
               │  Surface-Aware Client / Middleware Resolver (`NEXT_PUBLIC_APP_SURFACE`)
               ▼                        ▼                        ▼
┌──────────────────────────┐ ┌──────────────────────┐ ┌──────────────────────────┐
│ FIELD PWA (`/app/*`)     │ │ OFFICE (`/office/*`) │ │ PORTAL & SHOP            │
│ • Serwist SW + Manifest  │ │ • 240px Sidebar SaaS │ │ (`/salon`, `/invite`,    │
│ • Encrypted IDB Outbox   │ │ • Bulk Sheet Upload  │ │  `/shop`)                │
│ • Email OTP + Device ID  │ │ • Server PDF Engine  │ │ • Email OTP Membership   │
│ • Check-In/Route/Notes   │ │ • Reminders Cron API │ │ • Public Storefront      │
└──────────────┬───────────┘ └──────────┬───────────┘ └────────────┬─────────────┘
               ▼                        ▼                          ▼
┌──────────────────────────┐ ┌──────────────────────┐ ┌──────────────────────────┐
│ FIELD SUPABASE PROJECT   │ │ OFFICE SUPABASE PROJ │ │ PORTAL / SHOP SUPABASE   │
│ (`FIELD_SUPABASE_*`)     │ │ (`OFFICE_SUPABASE_*`)│ │ (`SUPABASE_*`)           │
└──────────────┬───────────┘ └──────────┬───────────┘ └────────────┬─────────────┘
               └────────────────────────┼──────────────────────────┘
                                        ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                 POSTGRESQL FIVE-SCHEMA SECURITY & LEDGER MODEL                  │
│                                                                                 │
│ ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐ │
│ │ schema: public  │ │ schema: app     │ │ schema: control │ │ supplier_vault  │ │
│ │ 77+ Forced-RLS  │ │ 200+ SEC DEFINER│ │ Append-Only     │ │ & vault_api     │ │
│ │ Tables, 38 Enums│ │ Write & Scoped  │ │ SHA-256 Chain,  │ │ (pgsodium Enc,  │ │
│ │ Paisa + Triggers│ │ Read RPCs (NO   │ │ Approvals,Logs, │ │ Grantee Only)   │ │
│ └─────────────────┘ │ ANON USAGE-B62) │ │ Reminders,Flags │ └─────────────────┘ │
│                     └────────┬────────┘ └─────────────────┘ ┌─────────────────┐ │
│                              └─────────────────────────────►│ schema:         │ │
│                                                             │ storefront (B62)│ │
│                                                             │ Anon Read Only  │ │
│                                                             └─────────────────┘ │
└─────────────────────────────────────────────────────────────────────────────────┘
```

### B. Complete Schema & Table Inventory (Existing + Completion Extensions)

- **`public` Schema (Business & Ledger Core — 77 Existing Forced-RLS Tables + Completion Additions)**:
  - *Identity, Access & Geography*: `user_profile` (`id`, `role`, `status`, `vault_grant`, `cnic_encrypted`), `device` (`device_fingerprint`, `status`: forward-only trigger), `invitation` (`token_hash` SHA-256, 7-day expiry, zero-policy direct read), `territory`, `area`, `rep_territory` (`from_date`, `to_date`), `salon_membership` (active customer link), `salon_signup_request` (zero-policy self-signup staging).
  - *Salons, Contacts & Credit*: `salon` (`approval_status`, `stage`, `lat`/`lng`, `source`, `is_honeytoken`), `salon_approval_decision`, `salon_rep_assignment` (append-only `seq`, `rate_bp`), `salon_contact` (masked phones, `active` soft-retire), `salon_note`, `salon_credit` (`plan_eligibility`, `credit_limit_paisa`, `blocked`), `credit_event` (`order_override`, monthly cap tracking), `stage_event`, `cycle_estimate` (`opening`/`orders` basis). *Phase 2 Additions*: `discovered_place`, `discovery_run`, `rep_location_ping`, `task`.
  - *Field Operations & Requests*: `rep_day` (`day` Karachi date, `open`/`closed`/`force_closed`, `check_in_at`, `check_in_at_client`), `route`, `route_stop` (1–50 ordered stops), `visit` (`outcome`, `distance_from_pin_m`, `mock_location`), `order_intake_card` (`submitter_kind`: `rep`/`salon`, nullable `rep_id`, allows `pending` prospect salons), `order_intake_card_line` (no price column), `order_intake_card_version` (immutable edit history v1–v51), `order_intake_card_close` (`converted`/`dismissed`/`cancelled`).
  - *Catalogue & Pricing*: `product_group` (`default_cycle_days`), `product` (`brand_label`, `description`, `image_path`), `sku` (`code`, `variant`, `unit`, `units_per_carton`, `barcode`, `list_price_paisa`), `sku_price_change`, `salon_sku_price` (append-only per-salon override capped at list price). *Phase 2/3 Additions*: `price_list`, `price_list_item` (dated pricing), `agent_price`, `promotion_bundle`.
  - *Inventory & Supply*: `stock_location` (`warehouse`/`rep_bag`/`quarantine`/`damaged`/`pending_delivery` paired twins), `stock_movement` (append-only conservation ledger with batch/unique `stock_receipt` guard), `stock_issue` & `stock_count`, `reorder_rule`, `demand_signal` (`lost`/`backordered`, structured enum reasons), `pending_stock_resolution`. *Status 2026-11-26 (origin/main 0a5246e)*: batch/expiry is not absent — `public.stock_lot` + `app.office_record_stock_lot` + `app.office_stock_expiry_alerts` shipped in migration 20261122020000 (append-only, office-only select, tested), ported from the Gemini export against blocker B-46's deferral and that port's own REJECT verdict; it has no UI caller, its quantities are self-declared and not linked to any `stock_movement` row — a parallel side log pending MJ's keep-or-drop decision. Still a Phase 2/3 addition: `delivery_return` (quarantine-first return workflow).
  - *Orders, Deliveries, Invoices & Signatures*: `sales_order` (`source_channel`, `status`, `hold_credit`, `hold_discount`, `discount_by_owner`, `assigned_rep_id`), `sales_order_line`, `delivery_submission`, `delivery_submission_decision`, `delivery`, `delivery_line`, `delivery_signature` / `delivery_signature_image` (zero-policy PNG bytes <= 120KB) / `delivery_signature_use` / `delivery_signature_access`, `invoice` (`INV-<FY>-<seq>`, stamped `delivered_by`, `commission_rep_id`, `commission_rate_bp`), `invoice_draft_version`, `invoice_snapshot` (immutable issue-time JSON snapshot + hash). *Phase 2 Addition*: `credit_note` (append-only adjustments/returns linked to `invoice`).
  - *Money, Custody, Commissions & Investors*: `installment`, `payment` (`cash`/`bank_transfer`, `flags`), `payment_allocation` (oldest-due-first invariant), `payment_reversal`, `receipt` (`R-<FY>-<seq>`), `cash_ledger_entry` (`holder_type`: `rep`/`office`/`bank`), `handover`, `handover_response` (`ack`/`dispute`), `handover_settlement`, `owner_stock_adjustment`, `rep_commission_rate`, `commission_payment`, `investor`, `investment` (supports recurring `return_pct` + `return_period`), `investor_profit_decision`, `investor_payout`. *Phase 1 Completion Additions*: `bank_deposit` (with slip photo storage path), `receivable_writeoff` (owner-only settlement of uncollectible installments). *Phase 2 Addition*: `bank_statement_line` (CSV reconciliation).
- **`storefront` Schema (Isolated Public E-Commerce — Completing `B-62`)**:
  - Migrate public-facing catalogue & product read views/RPCs (`storefront_catalogue`, `storefront_product`) out of `app` into `storefront`; back storefront metadata tables (`storefront_category`, `storefront_product`, `storefront_sku`, `storefront_write`) with office-only AAL2 write RPCs in `app.*`, public URL bucket `storefront-images`, and Phase 3 Shopify webhook sync + guest order conversion (`delivery_mode = warehouse`, `B-60`).
- **`control` Schema (Audit, Maker-Checker & Oversight — No Direct App Writes)**:
  - Existing: `audit_event` (insert-only trigger payload with `before`/`after` JSON & cumulative SHA-256 `prev_hash` -> `hash`), `audit_chain_head`, `approval_request` (`checker_id <> maker_id` check constraint across `discount`, `credit_override`, `adjustment`, `write_off`, `credit_note`, `return_accept`, `payment_reversal`, `device_approve`, `unblock`, `cancel_order`), `approval_reminder_log` (`claimed`/`sent`/`not_configured`), `doc_counter`, `phone_reveal`.
  - Phase 1/2 Additions: `anomaly_flag` (flagged mismatches, drift, off-pin timestamps), `case_record` (investigation tracking), `digest` (owner daily summary), `notification` (in-app alert queue), `balance_confirmation` (customer verification audit).
- **`supplier_vault` & `vault_api` Schemas (Confidential Supplier Zone — Zero PostgREST Exposure)**:
  - Entities: `supplier`, `supplier_document`, `purchase_order`, `purchase_order_line`, `goods_receipt`, `cost_snapshot`, `vault_access_log`—all sensitive text/costs `pgsodium`-encrypted, exposed only via grantee-verified `vault_api.*` functions to users with owner-granted `vault_grant = true`, passing only opaque SKU/quantity/batch IDs to `public.stock_movement`.

### C. Actor, Authentication, Policy & Trigger Enforcement Matrix

| Actor / Identity | Auth Factor & Session Gate | Direct Table RLS Coverage | Trigger & Function Enforcement Boundaries |
| :--- | :--- | :--- | :--- |
| **Owner** | Email + password + mandatory TOTP (`auth.jwt()->>'aal' = 'aal2'`) | `app.is_owner() AND app.is_aal2()`: Full read across `public` + `control.audit_event` / `phone_reveal`; `vault_api` with grant | Exclusive execution of `owner_set_config`, `owner_set_credit`, `owner_set_role`, `owner_set_status`, `owner_set_vault_grant`, `owner_writeoff_receivable`, `owner_set_bag_limit`; owner discounts skip maker-checker (`discount_by_owner`); cannot write directly to `audit_event` (`forbid_mutation`) |
| **Manager** | Email + password + mandatory TOTP (`AAL2`) | `app.is_office()`: Operational read across CRM, orders, stock, receivables, investors, commissions, own-team approvals | Executes `app.office_*` RPCs (catalogue, product groups `B-41`, stock receipts, bulk import, order creation/closure `B-45`, delivery approval, investor accruals, commission payments, capped credit boosts `CTL-08`). Hard-blocked from promoting Owner/Manager, altering `app_config`, bank details, vault grants, or self-approving (`checker != maker`) |
| **Field Sales Rep** (`/app`) | Email OTP + approved `x-kiran-device` header (`app.rep_device_ok()`) | Read own `rep_day`, `route`, `route_stop`, `order_intake_card`, `visit`, `demand_signal`, `payment`/`receipt`, assigned `sales_order` & `invoice`; zero direct read of `salon`/`salon_contact` | All rep reads of salon data go through `app.*` (`my_salons`, `my_cards`, `my_commission`) which enforce territory/assignment scoping, mask phone numbers, and cap at 50 rows; mutations pass through `app.rep_*` (check-in/out with 1h offline grace `B-31c`, visits, Order Notes for approved/pending salons, prospect proposal). Hard-blocked from `update_salon`, `create_order`, bag-less/unauthorized writes, and price/cost fields |
| **Salon Member** (`/salon`) | Email OTP + active `public.salon_membership` (never in `user_profile`) | Zero direct access to internal CRM, routes, stock locations, or other salons | Strictly scoped `app.salon_*` RPCs deriving `salon_id` exclusively from `auth.uid()` active membership (`salon_me`, `salon_catalogue` with binary `in_stock`, `salon_submit_request`/`edit`/`cancel`, `salon_my_orders`, `salon_order_steps`, `salon_my_invoices`, `salon_invoice_document`). Suspended/revoked memberships lock out instantly |
| **Service Cron / Node Jobs** | Signed Server Bearer Token / Service Role (server env only) | Bypasses RLS strictly inside audited RPC scope | Runs `/api/cron/reminders` (`app.approval_reminders_due`, `app.record_approval_reminders`), nightly hash-chain verification (`control.verify_audit_chain`), and backup mirror jobs |
| **Anonymous Visitor** (`/shop`) | None (`anon` role) | Zero access to any `public`, `app` (`B-62` revoked), `control`, or `supplier_vault` object | Reads strictly `storefront.catalogue()` and `storefront.product(slug)` returning published products, list prices (`list_price_paisa`), and binary availability |

### D. Holistic Feature-to-Backend-to-Frontend Traceability Matrix

| Domain | Frontend Routes & UI Components | Key Data Points & Client State | Backend RPCs & Server API Endpoints | Database Tables, Constraints & Triggers | Target Status & Completion Work |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Multi-Surface & Auth** | `/office/login`, `/office/mfa`, `/app/login`, `/salon/login`, `/salon/signup`, `/invite/[token]`, `/office/team`, `/office/devices` | `surface` (`field`/`office`/`portal`/`shop`), `aal1`/`aal2`, `device_fingerprint`, `invitation` token hash, `signup_status` | `proxy.ts` surface router, `my_session`, `register_device`, `approve_device`, `revoke_device`, `invitation_preview`, `redeem_invitation`, `salon_apply`, `office_decide_signup`, `owner_create_user`, `owner_set_role` | `user_profile`, `device` (`device_guard`), `invitation`, `salon_membership`, `salon_signup_request`, `control.audit_event` | **Upgrade**: Surface-aware project URL/key resolution + add `/office/team` role-change UI (`owner` only) + fix `/salon` post-invite dead-end (`AUTH-16`) + `/api` health probe |
| **2. Field Rep Day, Route & Offline PWA** (`/app`) | `/app`, `/app/day`, `/app/route`, `/app/salons`, `/app/order-notes`, `/app/outbox`, `/app/commission`, `/app/account` | IndexedDB encrypted queue items (`id`, `fn`, `args`, `capturedAt`, `dependsOn`), `rep_day.day`, `route_stop.sequence`, `mock_location`, `InstallApp` prompt state | **Offline-queued**: `rep_check_in` (1h offline grace `B-31c`), `rep_check_out`, `rep_reorder_route`, `rep_add_stop`, `log_visit`, `record_demand`, `create_salon`, `rep_create_card`, `rep_edit_card`, `rep_cancel_card`, `salon_notes` | `rep_day` (`rep_day_guard`), `route`, `route_stop` (`route_stop_guard`), `visit`, `demand_signal`, `order_intake_card`, `salon_note`, `rep_location_ping` (Phase 2) | **Wire & Streamline**: Mount `startSync()` globally, route all active `/app` writes through encrypted `outbox.submit`, add `manifest` + Serwist SW + `PWAInstallButton`, remove legacy bag/delivery/cash links, update SQL check-in grace window (`B-31c`), mobile `44px` touch UI |
| **3. Salons, Territory & Prospecting** | `/office/salons`, `/office/salons/[id]`, `/office/salons/approvals`, `/office/territories`, `/office/people`, `/app/salons` | `salon.approval_status`, `salon.stage`, masked vs revealed phone, `credit_limit_paisa`, `cycle_estimate`, `rep_territory` assignment | `my_salons`, `reveal_phone`, `office_decide_salon`, `office_assign_salon_rep`, `update_salon`, `office_upsert_territory`, `office_upsert_area`, `office_assign_territory`, `office_set_last_purchase`, `duplicate_phones` | `salon` (`salon_guard`), `salon_contact`, `salon_approval_decision`, `salon_rep_assignment`, `stage_event`, `territory`, `area`, `rep_territory`, `control.phone_reveal` | **Complete**: Add searchable salon pickers past 500 (`L7`), uniform `Showing N of M` badges (`AUTH-15`), `Asia/Karachi` formatter parity (`L2`), Phase 2 OpenStreetMap adapter (`P1-03`) & discovery job (`P1-04` / `MAP-04..13`) |
| **4. Catalogue, Pricing & Bulk Sheet Import** | `/office/products`, `/office/products` Bulk Import Drawer, `/salon` Catalogue, `/shop` (`khsalon.com`) | `product_group.default_cycle_days`, `sku.list_price_paisa`, `salon_sku_price.price_paisa`, `image_path` (private vs public bucket), parsed spreadsheet preview rows (`valid`/`error`/`duplicate`) | `office_catalogue`, `office_upsert_product_group` (`B-41`), `office_upsert_product`, `office_upsert_sku`, `office_set_sku_price`, `office_set_salon_price`, wired importer: `apps/web/lib/sheet-import.ts` + `/office/products/upload` (per-row RPCs, sha256 file-hash batch ids, replay returns `replay:true`); `office_bulk_import_catalogue` + `/api/import/parse` are an ORPHAN parallel path (zero production callers on origin/main; live and authenticated-granted on hosted) pending MJ's retire-or-keep decision; `storefront.*` (`B-62`) | `product_group`, `product`, `sku`, `sku_price_change`, `salon_sku_price`, `stock_movement` (initial receipt), `storefront_category`/`product`/`sku`/`write` | **Build & Fix**: Enable product-group controls for Managers (`B-41`/`D-62`); keep the wired CSV-only importer (xlsx deferred; no zip-bomb cap or macro rejection exists anywhere) and decide the orphan bulk-import path (recommendation: retire `office_bulk_import_catalogue` + `catalogue_import_batch` + `/api/import/parse`); migrate `storefront_*` RPCs to `storefront` schema & revoke `anon` from `app` (`B-62`) |
| **5. Warehouse Stock, Receipts & Restock** | `/office/stock`, `/office/stock/levels`, Phase 2 Batch/Transfer screens | `on_hand` derived sum, `reorder_point`, `suggested_qty` (`p_cover_days`), `stock_issue.status`, batch/expiry via `stock_lot` (shipped in 20261122020000, unwired) | `warehouse_availability`, `office_receive_stock`, `office_restock_suggestions`, `office_set_reorder_point`, `office_propose_stock_issue`, `office_post_adjustment`, `owner_adjust_stock`, `office_resolve_pending` | `stock_location` (`warehouse`/`rep_bag`/`pending_delivery`/`quarantine`), `stock_movement` (non-negative check), `stock_issue`, `stock_count`, `reorder_rule`, `demand_signal` | **Extend**: Wire CSV opening stock lines into `office_receive_stock`, add count-variance adjustment trigger (`C5`); batch/expiry DB layer already shipped unwired (`stock_lot`; the `INV-08` UI awaits MJ's keep-or-drop decision); return quarantine (`ORD-06`) stays Phase 2 |
| **6. Unified Order & Approval Pipeline** | `/office/orders`, `/office/orders/[id]`, `/office/approvals`, `/app/order-notes`, `/salon` Requests | `order_intake_card` versions & lines, `sales_order.status`, `hold_credit`, `hold_discount`, `discount_approval_id`, `close_reason` | `office_open_cards`, `office_create_order`, `office_dismiss_card`, `recheck_order`, `office_release_credit_hold`, `cancel_order`, `decide_approval`, `office_close_order` (`B-45`, shipped manual-only), `salon_submit_request`, `salon_edit_request`, `salon_cancel_request` | `order_intake_card`, `order_intake_card_line`, `order_intake_card_version`, `order_intake_card_close`, `sales_order` (`sales_order_guard`), `sales_order_line`, `control.approval_request` (`approval_guard`) | **Close Loop**: `app.office_close_order` is shipped (20261122020000: manual office-only closure of delivered AND fully-settled orders; no auto-close) — it implements the sub-question MJ had left open and omits the decided part (owner/manager closing the remainder of a `partially_delivered` order with a mandatory reason: B-45 rework, flagged in the 2026-11-23 gemini-port log); complete `P1-08` `control.approval_use` enforcement across credit overrides & write-offs |
| **7. Delivery, Signatures & Invoice PDF** | `/office/deliveries`, `/office/orders/[id]/invoice`, `/office/invoices`, `/office/invoices/[id]`, `/api/invoices/[id]/pdf`, `/salon/invoices/[id]` | `invoice.number` (`INV-<FY>-<seq>`), `invoice_snapshot.document`, `invoice_draft_version`, `signature_hash`, audited signature PNG (`<= 120KB`), company logo path | `office_deliver`, `office_approve_delivery`, `office_reject_delivery`, `finalise_delivery`, `office_save_invoice_draft`, `office_invoice_preview`, `office_attach_signature`, `office_signature_image`, `invoice_document`, `salon_invoice_document`, `GET /api/invoices/[id]/pdf` (shipped) | `delivery_submission`, `delivery_submission_decision`, `delivery`, `delivery_line`, `delivery_signature`, `delivery_signature_image`, `delivery_signature_use`, `delivery_signature_access`, `invoice` (`invoice_signature_gate`), `invoice_snapshot` | **Verify**: `/api/invoices/[id]/pdf` is shipped (server-side pdfkit: A4, pagination, role-scoped document RPCs, no-store headers, no vault leakage; NO watermark in the PDF — only the draft HTML print sheet marks drafts); audit & verify `invoice_document` payment-reversal exclusion (`B-52`) |
| **8. Receivables, Cash Custody, Deposits & Write-Offs** | `/office/receivables`, `/office/handovers`, `/office/receipts`, `/office/salons/[id]` | `installment.due_on`, ageing buckets (`0`, `1-7`, `8-15`, `16-30`, `31+`), `receipt.number`, `cash_ledger_entry`, `handover.variance_paisa`, deposit slip Storage path, write-off reason | `office_receivables_ageing`, `office_record_cash`, `office_record_payment`, `office_reverse_payment`, `office_count_handover`, `office_withdraw_handover`, `owner_settle_handover`, `office_record_bank_deposit`, `owner_writeoff_receivable` (both shipped) | `installment`, `payment`, `payment_allocation`, `payment_reversal`, `receipt`, `cash_ledger_entry`, `handover`, `handover_response`, `handover_settlement`, `bank_deposit`, `receivable_writeoff` (both shipped), Phase 2 `bank_statement_line` & `credit_note` | **Verify & Complete**: `bank_deposit` and owner-only `receivable_writeoff` are shipped with UI (`/office/deposits`, `/office/writeoffs`) — the write-off is owner-only single-step; maker-checker is not wired on the receivable path (nothing consumes a `write_off` approval into `receivable_writeoff`); Phase 2 bank CSV matcher (`PAY-06`) & salon statement PDF (`CTL-10`) remain |
| **9. Commissions & Investor Ledger** | `/office/commission`, `/app/commission`, `/office/investors`, `/office/investors/[id]` | `commission_rate_bp` stamped per invoice, `earned - paid = owed`, `investor` balance, `investment.return_pct` & `return_period`, derived `profit_accrued_paisa` | `office_set_commission_rate`, `office_commission`, `office_record_commission_payment`, `office_reverse_commission_payment`, `my_commission`, `office_create_investor`, `office_add_investment`, `office_decide_profit`, `office_record_payout`, `office_reverse_investor_entry`, `office_investor_statement` | `rep_commission_rate`, `commission_payment` (`commission_payment_guard`), `investor`, `investment`, `investor_profit_decision`, `investor_payout` (with all reversal guards) | **Verify & Extend**: Run full DB/E2E verification of recurring investor accrual calculations & commission rate inheritance; Phase 2–3 Independent Agent commission flow (`P1-15`) |
| **10. Governance, Audit, Reminders & Alerts** | `/office/settings`, `/api/cron/reminders`, **NEW** `/office/audit`, Owner Dashboard Tiles | `app_config` (`company.profile`, `company.bank_accounts`, reminder switches), `approval_reminder_log`, `audit_event.hash`, anomaly rows | `owner_set_config`, `office_reminder_log`, `approval_reminders_due`, `record_approval_reminders`, `office_salon_timeline`, `office_order_timeline`, `POST /api/cron/reminders` (shipped), owner audit viewer (shipped, owner-only) | `public.app_config`, `control.audit_event`, `control.audit_chain_head`, `control.approval_reminder_log`, `control.anomaly_flag`, `control.digest`, `control.notification` (still absent — planned additions) | **Build**: The `/api/cron/reminders` route and the owner-only audit viewer shipped; still to build: the Railway schedule + email adapter (`B-61`, dry-run `not_configured` guard until credentials exist) and the `control.anomaly_flag`/`digest`/`notification` additions; offboarding readiness shipped in the same migration (`P1-08`) |
| **11. Supplier Vault & Public Retail (`P1-05`, Phase 3)** | **Phase 2/3**: `/office/vault`, `/shop`, `/shop/[slug]`, Shopify Webhook API | Encrypted supplier cost/contact, PO lines, Shopify inventory delta, guest cart/order | `owner_set_vault_grant`, `vault_api.*` (`upsert_supplier`, `create_po`, `receive_goods`), `storefront.catalogue`, `storefront.product`, Shopify Sync Webhook handler | `supplier_vault.*` (`supplier`, `purchase_order`, `goods_receipt`, `cost_snapshot`, `vault_access_log`), `storefront.*` | **Phase 2 → 3**: Launch public `/shop` (`khsalon.com`), Shopify bidirectional sync, and `vault_api` purchase-order UI for batch/expiry propagation (`B-46` Phase 2) |

### E. Canonical End-to-End Business Sequence (Order Note → PDF Invoice → Payment → Commission)

```
1. [Rep PWA Offline]
   rep_check_in (client_id, gps) ──► Encrypted IDB ──► Drain RPC (planned; 1h grace NOT enforced, B-31c) ──► public.rep_day ('open')   [outbox not yet wired — rep writes currently go direct]
   rep_create_card (salon/pending) ───────────────────► public.order_intake_card + _line (no price)

2. [Office Console AAL2]
   office_create_order (card_id, lines) ──────────────► public.sales_order + _line (credit & price gate)
   (If discount < list & not owner) ──────────────────► control.approval_request ('discount')

3. [Delivery & Signature Gate]
   salon/office attaches PNG signature ───────────────► public.delivery_signature (+ hash of lines)
   office_deliver / office_approve_delivery ──────────► app.finalise_delivery() ATOMIC TX:
     ├─ Deduct warehouse units ───────────────────────► public.stock_movement ('sale')
     ├─ Record delivery + lines + stamp rate ─────────► public.delivery + _line + invoice
     ├─ Number gaplessly INV-<FY>-<seq> ──────────────► control.doc_counter + public.invoice
     ├─ Freeze printable snapshot (AFTER INSERT trg) ─► public.invoice_snapshot
     ├─ Consume signature once ───────────────────────► public.delivery_signature_use
     └─ Generate payment plan schedule ───────────────► public.installment
                                                           │
4. [Invoice Download & Payment Closure]                    ▼
   GET /api/invoices/[id]/pdf ◄─── invoice_document() + Logo + Optional Signature (audited access)
   office_record_payment / _cash ──► public.payment + _allocation + public.receipt (R-<FY>-<seq>)
                                        └─► cash_ledger_entry ('in') ──► bank_deposit ──► reconciliation

5. [Audit Trail (All Steps Above)]
   Triggers on every write ──► control.audit_event (actor, role, device, before/after, SHA-256 chain)
```

### F. Security & Robustness Safeguards

- **Zero Client Secrets & Clean Trust Boundaries**: `SUPABASE_SECRET_KEY`, email provider secrets, cron bearer tokens, and `supplier_vault` decryption never enter browser bundles (`service-role:scan` enforces zero leakage), while `proxy.ts` isolates per-surface Supabase instances cleanly.
- **No Raw HTML / SSRF / Injection Exposure**: Server PDF rendering builds layout strictly from validated structured JSON returned by `app.invoice_document` (zero untrusted template evaluation), sheet uploads enforce strict CSV file-type/row-limit validation before per-row RPC ingestion (fail-closed regex/zod validation only — no zip-bomb cap, macro/VBA rejection, or formula-cell neutralization exists anywhere), and reminder emails run `PRICE_PATTERN` / `PHONE_PATTERN` redaction before dispatch.
- **Immutable Financial Truth**: All balances (salon receivables, warehouse stock, rep commission owed, investor accrued returns) derive exclusively from append-only ledger sums in PostgreSQL with integer paisa (`bigint`) precision and `client_id` replay protection.

---

## 5. Multi-Phase Execution Roadmap (Phases 1 → 3)

1. **Wave A — Multi-Surface Foundation & Schema Boundary Hygiene**:
   - Wire surface-aware Supabase routing (`FIELD`, `OFFICE`, `PORTAL`, `SHOP`) into environment resolution, Next.js proxy middleware, browser client, and SSR server client with non-crashing AI Studio staging fallbacks and Railway variable parity.
   - Move `storefront_catalogue` and `storefront_product` to the new `storefront` schema and revoke `anon` `USAGE` from `app` (`B-62`).
2. **Wave B — Typed Client Prerequisite (`C4`) & Field Rep Offline PWA (`C5` / `P1-09`)**:
   - Complete `C4` shared database types, validation schemas, and unified typed error-mapping RPC client (`42501`/`22023`/`55000`/`23505`)—incorporating `vaultRpc` cleanly alongside Draft PR `#137`—building on the rep-area cleanup already merged in PR `#143`.
   - Mount global `startSync()`, wire active `/app` mutations through encrypted `outbox.submit`, add Web App Manifest + Serwist service worker + `PWAInstallButton`, apply 1-hour offline check-in grace SQL migration (`B-31c`), and finalize mobile `44px` touch UI.
3. **Wave C — Office Core Gaps, Excel/Hash Sheet Importer, PDF Engine & Reminders (`B-41`, `B-45`, `B-46`, `P1-08`, `P1-38`)**:
   - The CSV sheet uploader merged in PR `#135` already carries deterministic file-content-hash batch idempotency (`client_id` derived from file hash) and opening stock receipt integration (`office_receive_stock`); native Excel `.xlsx` support is deferred in code ("Excel .xlsx is deferred and logged as a deviation") and stays future work on the wired path.
   - Office core gaps: `app.office_close_order` (`B-45` delivered-and-settled closure — shipped; the decided part-delivered remainder closure is rework), `/api/invoices/[id]/pdf`, `/api/cron/reminders`, `bank_deposit`, owner-only `receivable_writeoff` (owner-only single-step; maker-checker not wired on receivables), the audit viewer and offboarding readiness are all shipped in migration 20261122020000 with wired UIs; still to do: reversal-exclusion verification (`B-52`) and the Railway schedule + email adapter (`B-61`).
4. **Wave D — Full Phase 1 Verification Gate (`P1-12`)**:
   - Execute full database RLS & attack suite, Chromium/low-end Android E2E journeys against live local/staged Supabase, `typecheck`, `lint`, `service-role:scan`, `staging-smoke` across all configured surfaces, and backup/restore drill; promote verified items to `VERIFIED`.
5. **Wave E — Phase 2 Growth & Automation Engine**:
   - OpenStreetMap Rep Map & coordinate pings (`P1-03`, `PIP-12/13`), batch/expiry tracking (`INV-08`), count-variance adjustment posting, automated credit/collection timers (`PAY-08`), bank statement CSV reconciliation (`PAY-06`), automated anomaly digests (`CTL-14`), salon monthly PDF statements (`CTL-10`), WhatsApp/SMS receipt notifications (`MSG-01..04`), and Independent Agents (`P1-15`).
6. **Wave F — Phase 3 Scale, Public Storefront & Security Certification**:
   - Launch `khsalon.com` storefront (`/shop`) with Shopify bidirectional sync (`B-60`), build `vault_api` Purchase Order & supplier margin console (`P1-05`), add multi-warehouse transfers, promotional bundles (`ORD-08`), honeytoken traps (`SEC-09`), and pass third-party penetration testing.

---

## 6. Completion Review & Quantitative Verification Gates

No phase or feature advances to `VERIFIED` without real, unmocked test execution:

| Gate | Exact Verification Suite | Pass Threshold |
| :--- | :--- | :--- |
| **Database Invariants & RLS** | `db:test` (Vitest + embedded/local Postgres replaying all migrations from scratch) | `100%` of tables (`77+`) RLS enabled & forced; zero cross-salon/cross-territory leaks; `anon` blocked from `app`/`control`/`supplier_vault`; append-only & hash-chain tests green |
| **Build, Static & Bundle Security** | `typecheck`, `lint`, `build`, `service-role:scan`, dependency audit | `0` TS/lint/build failures; `0` secret keys in client JS; compressed `/app` shell within low-end mobile target |
| **Live End-to-End Journeys** | `test:e2e:stack` (Playwright desktop + low-end Android throttled profile against real Postgres) | Unmocked pass across Rep offline queue -> sync, bulk Excel import, Order Note -> Order -> Signature -> Delivery Approval -> PDF download, Bank Deposit, Write-Off, and Salon Portal |
| **Multi-Surface Staging & Railway** | `staging:smoke` across Field, Office, and Portal surface URLs + Railway healthcheck | Clean HTTP `200`/`307` boot per surface, verified project mapping, and unauthenticated cron/PDF requests returning `401`/`403` |
| **Backup & Restore Drill** | `backup:test` + staged database restore rehearsal (`P1-12`) | Clean `pg_dump` restore into fresh DB + intact `control.verify_audit_chain()` verification |