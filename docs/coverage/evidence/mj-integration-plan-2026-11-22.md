# Kiran DMS — Master Integration, Robustness & Completion Plan

A comprehensive architecture and execution plan to wire every Kiran DMS frontend workflow cleanly to its PostgreSQL backend across isolated per-surface Supabase projects, harden offline sync, PDF generation, bulk imports, and automated security verification, and take the platform from staging readiness in AI Studio through full Phases 1–3 completion on Railway.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Four strategic choices were confirmed during scoping and govern this entire plan. Remaining open business thresholds retain safe, database-enforced defaults until confirmed by MJ.

- **Confirmed Decision 1 — Full Multi-Phase Scope (Phases 1 to 3)**: Deliver core Phase 1 operations completely first (MVP Go-Live), then execute Phase 2 automation & discovery/growth engines, followed by Phase 3 multi-warehouse scale, Shopify sync, Supplier Vault UI, and external security certification.
- **Confirmed Decision 2 — Separate Supabase Projects Per Surface**: Configure surface-aware routing and client factories so the **Field Rep App** (`/app`), **Office Console** (`/office`), and **Salon Portal / Storefront** (`/salon`, `/shop`, `/invite`) bind to independent Supabase project URLs and keys while supporting unified staging fallback when a single shared environment is used.
- **Confirmed Decision 3 — Streamlined Field Rep Experience**: Align `/app` strictly around check-in/out (with 1-hour offline validity window), route planning, read-only salon profiles/notes, visits/follow-ups, and Order Notes (including unapproved prospects), hiding legacy bag-count, rep delivery, and rep cash-collection navigation while keeping underlying database controls intact for office workflows.
- **Confirmed Decision 4 — All Four Prioritized Integration & Hardening Workstreams**:
  1. Full wiring of the encrypted offline IndexedDB outbox and background sync across active rep flows plus installable PWA manifest and service worker.
  2. Automatic Excel/CSV bulk product and opening stock importer in the Office workspace, plus overdue UI parity fixes (`B-41` manager product-group controls, `B-45` partial-order closure).
  3. Server-side A4 Invoice PDF generation with company logo and signed delivery snapshots (`B-46`), plus an authenticated reminder execution job (`P1-38`).
  4. Schema isolation cleanup (`B-62`), bank deposits, owner-only receivable write-offs, full audit/anomaly viewer, zero-mock E2E stack runs, and RLS/restore verification gates.

> [!NOTE]
> **Pending Policy Thresholds (Safe Defaults Active)**:
> Items awaiting explicit numeric sign-off — payment reversal threshold (`B-48`, Rs 10,000 rule vs uncapped office reversal), handover dispute variance tolerances (`B-49`), automated closing of paid-in-full delivered orders (`B-45` sub-question), and email sender provider credentials (`B-61`) — remain safely gated by existing database defaults and explicit config switches so no unapproved financial rule is weakened.

---

## 1. Overview & Core Concept

- **What It Does**: Kiran DMS is an auditable, ledger-driven Distribution Management System connecting field sales activities, central office governance, self-service B2B salon ordering, supplier/inventory custody, and public direct-to-consumer retail. Every monetary value runs in integer paisa (`bigint`), every business table enforces row-level security (`FORCE ROW LEVEL SECURITY`), and all mutations execute exclusively through hardened server-side database functions with hash-chained audit logging.
- **Target Audience & Workspaces**:
  - **Field Sales Representatives (`/app`)**: Low-bandwidth mobile-first PWA used in basement salons and across Karachi territories to start shifts, manage stop sequences, log visits/lost demand, propose new prospect salons, and capture Order Notes even without cellular signal.
  - **Owner & Managers (`/office`)**: Desktop operational command center gated by password + TOTP two-factor authentication (`AAL2`) for catalogue/stock setup, bulk sheet uploads, order conversion, delivery approvals, invoice PDFs, receivables ageing, rep commissions, recurring percentage investor returns, and governance controls.
  - **Client Salons (`/salon` & `/invite`)**: Self-service portal accessed via email one-time code or office invitation to browse catalogue availability (`In stock` / `Not available`, never revealing warehouse unit counts), view approved per-salon pricing, place order requests, track fulfillment steps, and download statements/invoices.
  - **Public Consumers (`/shop` / `khsalon.com` — Phase 2/3)**: Clean e-commerce storefront fed from an isolated public schema with zero anonymous access to internal operational schemas, backed by controlled Shopify synchronization.
- **Key Value**: Eliminates Excel drift, prevents unauthorized price edits or backdated cash tampering, lets field reps work uninterrupted in dead signal zones, and gives leadership real-time clarity over receivables, stock movement, commissions, and investor obligations.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Field Rep Mobile Day (`/app`) — Streamlined Offline-First Flow**:
   - **Device Binding & Auth**: Rep authenticates via email OTP; device generates and binds a persistent hardware identifier (`x-kiran-device`) until manager approval grants data access.
   - **Check-In & Shift Continuity**: Rep taps *Start Day* (captures client timestamp + geolocation); if offline, encrypted outbox stores the check-in with its strict 1-hour capture validity window (`B-31c`) and immediately unlocks offline dependent actions (visits, Order Notes, new prospect proposals) chained to the queued check-in ID.
   - **Route, Visits & Order Notes**: Rep views ordered stops on a mobile tap list, logs salon visits/lost demand, or opens **Order Notes** to record desired SKUs for both approved and pending-approval prospect salons. Offline submissions resolve instantly as *"Saved on phone"* with live queue badges, automatic reconnect draining, and explicit actionable cards under *Waiting to send* if the database refuses a rule upon sync.
   - **Legacy Delivery/Cash Hidden**: Navigation surfaces strictly *Today / Check-In*, *My Route*, *Order Notes*, *My Salons*, *My Commission*, *Waiting to Send*, and *My Account* (removing bag count, delivery, and cash handover clutter per MJ's 2026-11-20 ruling).

2. **Office Operational & Financial Console (`/office`)**:
   - **MFA Entry & Dual-Role Clarity**: Owner and Managers sign in and pass TOTP verification (`AAL2`). Owners retain exclusive access to system thresholds, company bank lock, owner-only receivable write-offs, role changes, and vault grants; Managers handle catalogue/product groups (`B-41`), stock bulk upload, order conversion, maker-checker delivery approvals, and recurring investor entries.
   - **Bulk Import & Catalogue Workflow**: Managers drop an Excel (`.xlsx`) or CSV sheet into the importer workspace, review automatic column matching, duplicate SKU warnings, and validation summaries in a dry-run preview table, then commit atomically through office RPCs. Images upload cleanly via signed storage URLs with automatic broken-image fallback framing.
   - **Order-to-Invoice PDF Workflow**: One-click conversion turns any Rep Order Note or Salon Request into an official `sales_order`; approved deliveries trigger `finalise_delivery` (the single canonical invoice & stock-deduction path); `/office/invoices/[id]` offers both live A4 print styling and a one-click server-generated branded PDF download embedding the company logo, immutable snapshot, and audited customer signature retrieval.
   - **Governance & Anomaly Center**: Unified tabs for pending maker-checker approvals, full hash-chained audit timeline filters, open bank deposit slip verification, and overdue reminder dispatch logs.

3. **Salon Portal (`/salon` & `/invite/[token]`)**:
   - **Frictionless Onboarding & Isolation**: Invited or self-registered approved salons sign in via 6-digit email OTP, land directly on their scoped dashboard with clear onward navigation (resolving dead-end links), see strictly `In stock` / `Not available` labels alongside their personal approved prices, submit order requests, and inspect live order fulfillment milestones and downloadable PDF invoices.

### Visual Identity & Theme

- **Surface-Tailored Visual Architecture**:
  - **Office Console (Enterprise SaaS & Data Workspace)**: Full `1440px` desktop canvas with a `240px–260px` persistent collapsible left sidebar navigation, top breadcrumb + single primary contextual action bar (`<= 2` controls, zero taglines), single-elevation flat containers (`1px solid var(--border)`), zero nested bordered cards, and compact `36px–44px` data table rows with right-aligned numeric columns.
  - **Field Rep PWA (Touch-First Mobile Canvas)**: `375px–430px` portrait ergonomics that expand cleanly to 2–3 responsive columns on larger screens (never trapped inside an isolated narrow column on desktop). Minimum `44×44px` touch hitboxes across every stop row, form field, and button; bottom navigation/action zone sits strictly inside the natural thumb reach area while aggregate fixed chrome stays under `15%` of mobile viewport height. Compact asset footprint keeps initial shell light for budget Android handsets.
  - **Salon Portal & Storefront (Clean Beauty Retail)**: Editorial product showcase grid (3-col desktop, 2-col tablet) with `4:3` image framing taking `65%–75%` of card height over uniform neutral backgrounds, single contiguous product purchase/request module, and max 1 restrained status indicator per item.
- **Typography & Tabular Discipline**:
  - Pair **Plus Jakarta Sans** (display headings, section titles, navigation) with **DM Sans** (crisp body prose and dense form labels) and **JetBrains Mono** (`font-variant-numeric: tabular-nums`) across every PKR figure, stock unit, timestamp (formatted consistently in `Asia/Karachi`), invoice number, and ageing bucket.
- **Color Palette & 60-30-10 Distribution**:
  - *60% Neutral Canvas*: Warm alabaster `#FAF7F5` (`--bg`) in light mode / deep espresso charcoal `#171413` (`--bg`) in dark mode, configured with Tailwind `@custom-variant dark` and balanced contrast deltas (`<= 7%` light, `<= 12%` dark) so dual-theme toggling never creates unreadable surface pairings.
  - *30% Structural Surfaces*: Elevated paper cards `#FFFFFF` / `#211D1B` with subtle `#E6DFDB` / `#3A3330` hairlines.
  - *10% Focused Accent*: Signature plum-burgundy `#7A2E4A` (`#D77A9C` dark-mode optical compensation) reserved strictly for primary CTAs, active sidebar markers, and focus rings (`focus-visible`), paired with explicit text labels alongside semantic Emerald `#16A34A` (approved/paid), Amber `#D97706` (pending/overdue warning), and Crimson `#DC2626` (refused/blocked) states—never hue-only signaling.
- **Anti-Slop & Restraint Standards**:
  - **Zero-Pill Metadata**: Replace rounded capsule badges on statuses, dates, and SKU tags with clean unboxed typographic separators (`·`, `/`) except genuine interactive segmented filters (`<button>` elements).
  - **No Clutter**: No decorative pulsing dots, no thick left accent borders (`border-l-4`), no `//` code-comment headings, no fake telemetry bars, and zero ungrounded placeholder buttons.

### Interactive Feedback & Motion

- **Fast, Honest State Transitions**: Interactive hover and press micro-interactions resolve in `100–200ms` using compositor-only `transform` and `opacity` (honoring `prefers-reduced-motion`).
- **Complete Data States**: Every list, importer preview, and form implements geometry-matched skeleton loaders (`<= 2px` delta), helpful empty states with a clear next action, offline connection status banners during Rep PWA disconnections, non-blocking toast confirmations, and an integrated **Install App (`PWAInstallButton`)** control inside `/app` supporting both Chromium `beforeinstallprompt` and guided iOS *Add to Home Screen* instructions.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Surface-Aware Multi-Project Supabase Client Factory vs. Single Hardcoded Env**:
  - *Chosen Approach*: Upgrade the runtime environment resolver, auth middleware proxy, and browser/server Supabase clients to inspect `NEXT_PUBLIC_APP_SURFACE` (`all`, `field`, `office`, `portal`) and route path prefixes (`/app`, `/office`, `/salon`, `/invite`, `/shop`), binding each surface to its dedicated `NEXT_PUBLIC_*_SUPABASE_URL` & `ANON_KEY` (gracefully falling back to unified project vars or safe non-crashing staging placeholders when running all surfaces on one AI Studio staging container).
  - *Why*: Matches the user's multi-project Railway deployment topology, limits blast radius if an anon key or auth session belongs to a different portal, and preserves instant one-click staging preview inside Google AI Studio without 500 crashes when secrets are partial or unset.
  - *Alternatives Considered*: Keeping a single global `SUPABASE_URL` across all routes — rejected because it breaks separate Field/Office/Portal Railway deployments already provisioned by the operator.

- **Decision 2 — Mandatory Offline Queueing (`outbox.submit`) Over Direct Online-Only RPC Calls in `/app`**:
  - *Chosen Approach*: Route active Rep mutations (check-in/out, Order Notes, visit logging, route reorder, lost demand, prospect salon proposal) through the existing encrypted AES-GCM IndexedDB outbox wrapper with global `startSync()` mounted in the `/app` layout shell, `manifest.ts` + Serwist service worker precaching, and a server-side grace window check enforcing the 1-hour capture rule (`B-31c`).
  - *Why*: The outbox engine already exists in the codebase but is unmounted; wiring it activates true offline resilience in basement salons without building a second sync protocol.
  - *Alternatives Considered*: Direct fetch calls with simple toast errors — rejected because reps lose unsaved notes and check-ins whenever signal drops.

- **Decision 3 — Dedicated Next.js Server Routes for Bulk Import Validation, PDF Rendering & Reminder Cron**:
  - *Chosen Approach*: Keep all domain reads/writes inside RLS + `app.*` PostgreSQL functions, while introducing narrowly scoped server-side Node handlers strictly for heavy binary/scheduled tasks that cannot live safely or cleanly in the browser: server-side A4 PDF invoice rendering (`/api/invoices/[id]/pdf`), authenticated cron reminder runner (`/api/cron/reminders`), and multi-sheet Excel parsing helper feeding validated JSON batches into `app.office_bulk_upsert_catalogue` / stock RPCs.
  - *Why*: Client browsers cannot hold email provider secrets (`B-61`) or render deterministic logo-embedded downloadable PDFs cleanly across Android WebViews, while keeping PostgreSQL RPCs as the single source of authorization guarantees no business logic leaks into Node.
  - *Alternatives Considered*: Keeping browser `window.print()` only and manual browser-side PDF hacks — rejected per MJ's `B-46` decision requiring true server-generated branded PDFs.

- **Decision 4 — Dual AI Studio Staging ↔ Railway Production Pipeline (Single Codebase)**:
  - *Chosen Approach*: Keep standard `package.json` npm workspace compatibility alongside Railway's container build (`Dockerfile` / `railway.toml`), environment validation (`env.ts`), automated staging smoke checks, and deterministic migration manifests (`supabase/migrations/`) so every change tested in AI Studio staging deploys cleanly via GitHub PRs to Railway with zero rewrite.
  - *Why*: Eliminates environment divergence between AI Studio preview verification and live Railway production instances.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Multi-Surface Routing, Per-Surface Supabase Isolation & Dual-Environment Topology

```
┌───────────────────────────────────────────────────────────────────────────────┐
│                   AI STUDIO (Staging)  <──Git──>  RAILWAY (Production)         │
│                   Next.js 16 Standalone App + API Route Handlers              │
└───────────┬───────────────────────────┬───────────────────────────┬───────────┘
            │ Surface Resolver (`env.ts` + `proxy.ts` + Browser/Server Clients)
            ▼                           ▼                           ▼
┌───────────────────────┐   ┌───────────────────────┐   ┌───────────────────────┐
│ FIELD SURFACE (/app)  │   │ OFFICE SURFACE        │   │ PORTAL & SHOP         │
│ PWA + Serwist SW      │   │ (/office)             │   │ (/salon, /invite,     │
│ Email OTP + Device ID │   │ Password + TOTP AAL2  │   │  /shop)               │
│ Encrypted IDB Outbox  │   │ Excel Bulk Importer   │   │ Email OTP / Public    │
│ Route / Check-In /    │   │ PDF Engine & Approval │   │ Read-Only Availability│
│ Order Notes           │   │ Reminders Cron Runner │   │ Shopify Sync Bridge   │
└───────────┬───────────┘   └───────────┬───────────┘   └───────────┬───────────┘
            │                           │                           │
            ▼                           ▼                           ▼
┌───────────────────────┐   ┌───────────────────────┐   ┌───────────────────────┐
│ FIELD SUPABASE PROJ.  │   │ OFFICE SUPABASE PROJ. │   │ PORTAL SUPABASE PROJ. │
│ (`FIELD_SUPABASE_*`)  │   │ (`OFFICE_SUPABASE_*`) │   │ (`SUPABASE_*`)        │
└───────────┬───────────┘   └───────────┬───────────┘   └───────────┬───────────┘
            └───────────────────────────┼───────────────────────────┘
                                        ▼
┌───────────────────────────────────────────────────────────────────────────────┐
│             CANONICAL POSTGRESQL SECURITY & LEDGER CORE (All Surfaces)        │
│ ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐ ┌───────────────┐ │
│ │ schema: public  │ │ schema: app     │ │ schema: control │ │ supplier_vault│ │
│ │ Force RLS (77+) │ │ SECURITY DEFINER│ │ Append-Only Logs│ │ & storefront  │ │
│ │ Integer Paisa   │ │ client_id Idemp.│ │ SHA-256 Chain   │ │ Isolated (B62)│ │
│ └─────────────────┘ └─────────────────┘ └─────────────────┘ └───────────────┘ │
└───────────────────────────────────────────────────────────────────────────────┘
```

### Offline Rep PWA Encrypted Outbox & Sync Lifecycle

```
[Rep Action: Check-In / Visit / Order Note / Route / Lost Demand]
       │
       ├──► Generate client UUID (`client_id`) + `captured_at` ISO timestamp
       ├──► Encrypt payload (AES-GCM, key bound to active device/session)
       └──► Write atomically to IndexedDB Outbox Store
                 │
                 ├──► Online & Responds < 4s ──► Execute `app.*` RPC (`sent`) ──► Clear Item + Refresh UI
                 │
                 └──► Offline / Slow Signal  ──► Return `"queued"` Optimistic State
                                                       │
                      [Auto-Drain: `online` event | tab focus | 30s tick + WebLock]
                                                       │
                      ┌────────────────────────────────┴────────────────────────────────┐
                      ▼                                                                 ▼
         [Sequential FIFO Replay]                                          [Server Refusal / Window]
         Resolve `dependsOn` parent ID                                     - >1h check-in expiry (B-31c)
         Re-verify rep + device status                                     - Permission / FK mismatch
         Replay idempotently via `client_id`                               ──► Move to "Needs attention"
         ──► Pass audit trigger & clear queue                                  with Retry / Discard controls
```

### Data Model & Schema Evolution Plan

1. **Schema Hardening (`B-62`, `B-45`, `B-46`, `P1-08`, `P1-05`)**:
   - **Move Public Storefront Reads (`B-62`)**: Relocate `storefront_catalogue` and `storefront_product` from `app` to a dedicated `storefront` schema (exposed intentionally via PostgREST), and immediately revoke `USAGE` on schema `app` from `anon`.
   - **Order Remainder Closure (`B-45`)**: Add forward-only `app.office_close_order(p_order_id, p_reason, p_client_id)` allowing Owner/Manager (`AAL2`) to transition `part_delivered` orders to `closed` with a mandatory audited reason (`3–300` chars).
   - **Bulk Catalogue & Opening Stock RPC**: Add idempotent `app.office_bulk_import_catalogue(p_rows jsonb, p_reason text, p_client_id uuid)` executing inside one serializable transaction to upsert product groups, products, SKU variants, list prices, and opening warehouse stock receipts without partial writes.
   - **Receivable Write-Offs & Bank Deposits**: Add append-only `bank_deposit` (with slip Storage object key and `office_cash` balance check) and owner-only `receivable_writeoff` ledger + `app.owner_writeoff_receivable` RPC gated by `AAL2`, reason, and audit trail, plus manager-visible read-only company bank account lock views (`P1-08`).
   - **Offline Check-In Grace Rule (`B-31c`)**: Update `app.rep_check_in` and dependent rep RPCs (`rep_create_card`, `rep_log_visit`, etc.) to accept client-captured timestamps up to `60 minutes` old when replayed idempotently from an approved device, flagging drift anomalies in `control`.
   - **Invoice Reversal Integrity (`B-52` Audit Check)**: Inspect and test `app.invoice_document` and `app.invoice_document_live` so reversed payments are reliably excluded from live invoice totals and PDF snapshots.
   - **Phase 2–3 Data Extensions**:
     - *Phase 2*: Automated credit-limit expiry/hold timers, bank statement transfer matching (`bank_transfer_match`), batch/expiry columns on goods receipts & invoice snapshots (`P1-05` + `B-46`), anomaly digest detector jobs (`CTL-14`), rep coordinate telemetry & OpenStreetMap geocoding cache (`PIP-12/13`), and salon monthly statement generator (`CTL-10`).
     - *Phase 3*: Full `supplier_vault` Purchase Order & supplier claim workflow UI (`VLT-01..07`), multi-warehouse/van inventory transfers, Shopify webhook/sync reconciliation tables (`storefront`), promotional bundle rules (`ORD-08`), and honeytoken anomaly traps (`SEC-09`).

### Interactive Component & State Mapping

| Workflow / Surface | User Action & Validation | Backend Mechanism & State Transition | Error Recovery & Sync |
| :--- | :--- | :--- | :--- |
| **Multi-Surface Bootstrap** | Visitor hits `/app`, `/office`, `/salon`, or `/shop` | `proxy.ts` + surface resolver selects matching project URL/key, refreshes SSR session cookie, enforces `/office` AAL2 gate | Graceful unconfigured-staging card when env keys are missing; zero 500 throws |
| **Field Rep Offline Sync (`/app`)** | Tap *Start Day*, save *Order Note*, reorder stops, log lost demand | `outbox.submit` persists encrypted record in IndexedDB; `startSync()` drains sequentially through `app.*` RPCs | Transient offline stays queued; DB rule rejections show database message in `/app/outbox` with one-tap Retry/Discard |
| **PWA Install & Caching** | Mobile browser visits `/app` | Native Next.js App Router `manifest.ts` + Serwist SW caches app shell & static assets; `PWAInstallButton` prompts install | Non-standalone banner + iOS Share-sheet guide; offline mode indicator always visible when disconnected |
| **Bulk Product & Stock Upload (`/office/products`)** | Upload `.xlsx` or `.csv`; map & validate rows | Client/server spreadsheet parser checks types, units, duplicate SKUs, positive prices (converted to integer paisa) -> calls `app.office_bulk_import_catalogue` | Dry-run preview highlights row numbers and exact errors before submit; zero partial DB writes |
| **Server-Side Invoice PDF (`/office/invoices/[id]`)** | Click *Download Official PDF* | Route handler verifies user session (`office` or owning `salon`), fetches `app.invoice_document` + company logo + optional audited signature image, streams A4 PDF binary | Fallback to structured error banner if unauthorized or signature fetch fails; audit log entry written |
| **Automated Reminders (`/api/cron/reminders`)** | Scheduled cron POST with shared bearer secret | Verifies timing-safe cron token -> calls `app.approval_reminders_due` -> filters out price/phone strings (`bodyAllowed`) -> dispatches via configured mail provider -> records round atomically | Uses dry/unconfigured adapter safely until `B-61` mail keys are set; prevents duplicate sends per round |
| **Office Gaps & Governance (`/office`)** | Manager edits product groups (`B-41`), closes remainder of partial order (`B-45`), submits bank deposit, or Owner writes off debt / inspects Audit Log | Direct `app.*` RPCs enforcing maker-checker (`approver != requester`), AAL2, and SHA-256 audit row triggers | Exact PostgreSQL error messages surfaced inline; lists show *"Showing N of M"* caps and searchable pickers |

### Security & Robustness Safeguards

- **Per-Surface Credential & Schema Isolation**: Surface routing ensures Rep, Office, and Salon tokens never cross-contaminate cookies or projects, `SUPABASE_SECRET_KEY` remains strictly server-only (zero client imports verified by automated service-role scan), and `anon` loses all access to `app`, `control`, and `supplier_vault` schemas (`B-62`).
- **Server-Side Route & Input Protection**: Any new Next.js API routes (`/api/invoices/[id]/pdf`, `/api/cron/reminders`, `/api/import/parse`) enforce verified Supabase JWT sessions or timing-safe cron secrets, validate UUIDs and spreadsheet sizes/types defensively (no raw HTML injection or SSRF URL fetching), and emit zero `X-Frame-Options` blockers that break AI Studio staging while preserving production CSP protections.
- **Database Integrity Preservation**: All financial tables remain append-only with integer paisa (`bigint`), idempotent `client_id` replay protection, server authoritative `Asia/Karachi` time, and hash-chained `control.audit_event` logging.

---

## 5. Multi-Phase Execution Roadmap (Phases 1 → 3)

### Wave A — Staging Foundation & Per-Surface Multi-Project Wiring (Immediate)
1. Refactor environment resolution, Next.js auth middleware (`proxy.ts`), browser client, and SSR server client to resolve surface-specific Supabase credentials (`FIELD`, `OFFICE`, `PORTAL`) cleanly alongside single-project fallback for local/AI Studio preview.
2. Add surface health diagnostics on the landing overview and ensure `staging-smoke` validates each configured project endpoint plus schema hygiene (`B-62`).
3. Maintain dual-compat build setup (`package.json` npm workspaces + `Dockerfile` + `railway.toml`) so GitHub pushes deploy directly to Railway per surface via `NEXT_PUBLIC_APP_SURFACE`.

### Wave B — Field Rep PWA & Streamlined Experience Completion (`P1-09` + MJ 2026-11-20 Scope)
1. Complete Next.js App Router PWA compliance: `manifest`, PNG/maskable icon suite, Serwist offline shell caching, offline banner, and `PWAInstallButton`.
2. Mount `startSync()` in `/app` layout and route *Start Day*, *End Day*, *Order Notes*, *Visits*, *Lost Demand*, *New Prospect Salon*, and *Route Reorder* through `outbox.submit(...)`.
3. Enforce the 1-hour offline check-in validity window (`B-31c`) in forward-only SQL migrations and streamline `/app` navigation & dashboards to remove legacy bag/delivery/handover links while modernizing mobile touch UI tokens (`44px` hitboxes, thumb-zone ergonomics, `tabular-nums`).

### Wave C — Office Core Gaps, Bulk Sheet Upload, Invoice PDF & Reminders (`B-41`, `B-45`, `B-46`, `B-62`, `P1-38`)
1. Build and wire the **Bulk Product & Opening Stock Sheet Importer** inside `/office/products` / `/office/stock` backed by a transactional catalog-import RPC.
2. Fix `B-41` UI parity (allow Managers to manage product groups per `D-62`), add **Close Remainder of Part-Delivered Order** (`B-45`), resolve minor UX dead ends (`AUTH-16` navigation links, consistent `Asia/Karachi` formatting, searchable salon pickers past 500, `"Showing N of M"` indicators).
3. Implement server-side A4 **Invoice PDF endpoint & download trigger** (`B-46`) embedding the company logo from `company.profile` + storage and optional audited customer signature image.
4. Wire `/api/cron/reminders` with bearer secret auth + Railway cron schedule + pluggable transactional email adapter (`B-61` safe fallback).
5. Build **Bank Deposit Ledger** (with deposit slip upload), **Owner-Only Receivable Write-Off Screen**, and **Audit Log & Anomaly Viewer** (`P1-08`).

### Wave D — Full Verification Gate & Phase 1 Sign-Off (`P1-12`)
1. Migrate storefront catalogue RPCs out of `app` (`B-62`), verify `invoice_document` payment-reversal exclusion (`B-52`), and ensure every requirement in `docs/16` and the consistency matrix has direct automated DB + E2E test coverage (replacing `UNVERIFIED` / `PARTIAL` rows with real `VERIFIED` test runs against embedded/local Postgres).
2. Execute full Playwright E2E low-end mobile & Office security regression checks, run dependency & service-role leak scans, and execute the backup & restore drill script (`P1-12`).
3. Verify Gate 0 + Gate 1 checklists on Railway staging projects before live traffic cutover.

### Wave E — Phase 2 Growth & Automation Engine
1. **OpenStreetMap Field Map & Telemetry (`P1-03`, `PIP-12/13`)**: Interactive territory & live rep pin map behind a clean map-provider adapter (monitoring rep field activity per MJ's ruling), geofence flagging, and route-day generation from pins.
2. **Automated Cycles, Collections & Bank Reconciliation**: Scheduled overdue timers (`PAY-08`), bank statement transfer matching (`PAY-06`), automated anomaly detection digest (`CTL-14`), automated salon monthly statement PDFs (`CTL-10`), and SMS/WhatsApp receipt dispatch templates (`MSG-01..04`).
3. **Returns, Quarantine & Advanced Stock**: Batch/expiry tracking from Goods Receipt onto A4 invoices (`B-46` Phase 2), quarantined return workflows, margin/funnel accountant pack (`RPT-03..05`), and Independent Agent commission workflows (`P1-15`) upon final representation confirmation (`B-31g`).

### Wave F — Phase 3 Scale, Public Storefront (`khsalon.com`) & Security Certification
1. **Public Storefront & Shopify Sync**: Launch public catalogue & consumer checkout surfaces backed strictly by the isolated `storefront` schema + `B-60` regular-user dispatch flow + bidirectional Shopify inventory/order webhooks.
2. **Supplier Vault UI (`P1-05`) & Multi-Warehouse Scale**: Full Purchase Orders, supplier cost/margin analytics (strictly owner/vault-grant isolated), seasonal forecasting, multi-warehouse/van stock transfers, and promotional bundles (`ORD-08`).
3. **Third-Party Security & Performance Audit**: Honeytoken trap monitoring (`SEC-09`), load testing across isolated per-surface Supabase instances, and formal third-party penetration test sign-off.

---

## 6. Completion Review & Verification Matrix

No milestone advances to `VERIFIED` without real execution against unmocked database/browser harnesses:

| Verification Gate | Automated / Operational Check | Target Pass Criteria |
| :--- | :--- | :--- |
| **Database Security & Invariants** | Embedded/local Postgres migration replay + Vitest RLS/attack suites | `77+` tables RLS enabled + forced; `anon` blocked from `app`/`control`/`supplier_vault`; cross-salon, wrong-role, AAL1, revoked-device, and replay attacks all fail closed |
| **Frontend Static & Bundle Health** | TypeScript `typecheck`, Biome `lint`, Next.js `build`, and `service-role:scan` | `0` compiler/lint errors, `0` secret/service-role key references in web bundles, budget check confirming compressed `/app` shell meets low-end mobile target |
| **Full-Stack E2E Journeys** | Playwright against live database & seeded fixtures (Chromium desktop + throttled low-end Android profile) | End-to-end verification of Rep offline queue capture -> reconnect sync -> Office bulk import -> Order Note conversion -> Delivery approval -> Server PDF download -> Salon portal tracking |
| **Multi-Surface Staging & Railway** | `staging-smoke` across isolated Field, Office, and Portal endpoints + Railway container healthcheck | All 3 surface URLs resolve cleanly to their assigned Supabase instances, `/` responds `200`, cron & PDF API routes reject unauthenticated calls |
| **Backup & Restore Drill** | `backup:test` + staged pg_dump restore verification (`P1-12`) | Complete dump -> clean restore -> hash-chain continuity check passes with zero variance |
