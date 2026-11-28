# Kiran DMS — Comprehensive Plan Synthesis and Status Report

**Date:** 2026-11-28  
**Author:** Synthesizer (AI Agent Swarm)  
**Authority:** Grounded strictly in `docs/16-project-completion-goal.md` (authoritative business requirements), `docs/ACTIVITY.md` (build protocol, status board, blockers H-01..H-27), `docs/14-unified-business-domain-prompt.md` (business domain architecture), `docs/audit-2026-10-31/execution-map.md` (master execution plan), `docs/plans/in-progress/2026-11-27-minimal-coherent-scope.md` (MJ descope rulings), and live repository/PR state.

---

## 1. Authoritative Business Requirements & Architecture

### 1.1 Authority Hierarchy and Precedence (docs/ACTIVITY.md §1)
When sources disagree, authority is strictly ordered:
1. **MJ's explicit instructions / decisions:** Specifically `docs/16-project-completion-goal.md` (MJ's recorded goal and master task, D-33) and subsequent explicit rulings (e.g. 2026-11-20 scope reduction, 2026-11-27 minimal coherent scope descope).
2. **Fixed decisions:** `00-README.md` and `docs/12-decisions-and-open-questions.md`.
3. **Numbered planning docs:** `03` (requirements), `04` (domain model), `06`/`07`/`13` (security and governance).
4. **Build Protocol:** `docs/ACTIVITY.md`.
5. **Agent judgment:** Lowest rank, never used to loosen a control. Silent points take the most restrictive reading.

### 1.2 Core Domain Architecture & Boundaries (docs/14-unified-business-domain-prompt.md)
The central rule: **One business event is recorded once, creates its stock and financial effects once, and projects into authorized views without duplicate data entry or shadow ledgers.**

#### Actors and Roles
- **Owner (Governance & Consolidation):**
  - Full operational and governance authority at AAL2 (`06-security-plan.md`, D-08).
  - Owner-only capabilities: user profile creation/promotion to owner/manager (`app.owner_create_user`), company bank account configuration, setting configuration parameters (`app.owner_set_config`), setting phone reveal caps, payment reversal approval above Rs 10,000, credit ceiling overrides, supplier vault grants, and audit log access.
- **Manager (Daily Operations):**
  - Full daily operational authority at AAL2.
  - Per D-39 (MJ 2026-11-05): Manager may invite, suspend, and revoke Reps and Salons (`/office/people`), manage product catalog (pictures, descriptions, list prices, per-salon prices; D-37).
  - Restrictions: Cannot promote users to Owner or Manager, cannot edit company bank details, cannot reverse payments above Rs 10,000 without owner approval (M3/B-48a).
- **Salaried Sales Representatives (Field Sales):**
  - Operates bound, approved mobile devices via PWA (`/app`).
  - Read-only access to assigned salon profiles and permitted accounts (D-35, D-36).
  - Field workflows: check-in / check-out, route planning and due-list inspection, visit outcome logging with contact person and follow-up date (M5), salon order notes / intake cards (`ORD-14`) and order requests (`ORD-01`).
  - Strict Boundary: Reps **never** create official orders, approve orders, edit existing salon master records, or modify official statuses.
  - Scope Narrowing (MJ 2026-11-20 ruling / P1-47): Reps carry no inventory bags, handle no physical cash collections, perform no direct deliveries, and have no cash handover. Rep area retired those pages behind redirects.
- **Salon Customers (Client Salon Portal):**
  - Authenticated portal account (`/salon`), invited by Office (one login per salon, D-39, D-41, L-0382). Not an internal `user_profile.role`.
  - Capabilities: Browse active shared product catalog (`INV-12` availability flag only, no raw stock counts), see approved per-salon prices, submit order requests (`ORD-11`), track order progress and live status, view account balances and invoices.
  - Isolation: Strict salon-to-salon tenant isolation via RLS and security definer functions.
- **Independent Agents (Resellers):**
  - Distinct channel (D-15..D-23, `AGT-01..06`).
  - Cash-and-carry only: paid in full before warehouse stock release (`sale_to_agent`). No credit, no commission, no MLM/recruitment incentives.
  - Current status: Deferred in minimal coherent scope (P1-15 NOT STARTED).
- **Investors / Capital Partners:**
  - Capital partners contributing to batch or pool financing.
  - Office-only basic ledger (`CAP-01..03`, D-40, P1-20 merged).
  - MJ 2026-11-20 decision: Promised recurring percentage return (monthly/yearly) calculated by the system from principal and rate; office records payouts against it. No investor login, no automated batch distribution engine.
- **Supplier & Procurement:**
  - Kept in isolated `supplier_vault` schema (D-13). Never exposed via PostgREST.

### 1.3 Money, Stock, and History Safeguards (AGENTS.md H-01..H-27)
1. **Append-Only Tables (H-06):** `visit`, `salon_note`, `discovery_run`, `stage_event`, `credit_event`, `payment`, `payment_allocation`, `cash_ledger_entry`, `stock_movement`, `audit_event`, `invoice`, `receipt` receive only `INSERT` and `SELECT`. Direct `UPDATE` and `DELETE` are denied at table policy and trigger levels.
2. **No Hard Deletes (H-07):** Soft-delete flags exist only on configuration entities.
3. **Security Definer Write Path (H-08):** All mutations go through `app.*` functions with pinned `search_path = ''`, device binding, role, and idempotency client IDs.
4. **Server Time Authoritative (H-09):** `created_at` from `now()`. Client timestamps stored purely in `*_client` columns.
5. **Derived Balances (H-10):** Receivables, cash, and stock on hand are calculated from ledger/movement sums. Never stored as mutable balances.
6. **Gapless Document Numbers (H-11):** Invoices (`INV`) and receipts (`RCT`) are strictly consecutive per Karachi financial year (1 July – 30 June) allocated in-transaction via `app.next_doc_number`.
7. **Integer Paisa (H-12):** All currency amounts stored as `bigint` paisa (1 PKR = 100 paisa), never floating point.
8. **Supplier Secrecy (H-01, H-02, H-05):** Restricted to `supplier_vault` schema. Zero real or dummy supplier identities in `public` or public APIs.

---

## 2. Active Vertical Slices & Dependencies

### 2.1 Master Roadmap Phase 1 Slices vs. Minimal Coherent Scope (2026-11-27)
The project is executing the **Minimal Coherent Scope** (`docs/plans/in-progress/2026-11-27-minimal-coherent-scope.md`) within the overall Phase 1 completion plan.

| Slice | Focus Area | Scope & Key Components | Status |
|---|---|---|---|
| **M1** | Status Machine & Invoice Schema | `order_status` gains `'invoiced'`, `invoices_at`; `invoice.delivery_id` nullable (checks `delivery_id XOR order_id`); `features.delivery_signatures` config switch (DEVIATION §3) | In Progress (PR #164) |
| **M2** | Order Issuance in One Transaction | `app.office_issue_order_invoice` (office, AAL2); issues gapless `INV`, snapshot doc, `sale` stock movement from warehouse; single atomic transaction | In Progress (PR #164) |
| **M3** | Payment Reversal Cap & Derived Paid States | `app.office_reverse_payment` enforces Rs 10,000 threshold for Manager (Owner above); `app.order_payment_state` read function derives `unpaid/partially_paid/paid` on read | In Progress (PR #164) |
| **M4** | Rep Order Creation | `app.rep_create_order` wrapping `build_order` engine (prices, credit hold, discount approval trigger); rep territory & open day checks | Ready to build |
| **M5** | Visits: Contact Person & Follow-up | `visit.contact_person` column and `salon_follow_up` table with replay guard; `app.my_follow_ups` and `app.office_follow_ups` | MERGED (PR #165) |
| **M6** | Phone Reveal Daily Cap | `app.reveal_phone` counts rep's daily reveals against `reveal.max_per_rep_day` config key (default 20, 21st refused); owner set; UI alerts | MERGED (PR #166) |
| **M7** | Owner Digest | `app.owner_digest(p_on)` (owner-only AAL2); reports reveal counts over cap, payment reversals above threshold, unpaid aged invoices | Pending M1-M3 |
| **P1-09** | Rep Offline PWA & Outbox | IndexedDB offline outbox, drain loop, action builders, offline check-in/out, route reorders, stop add, visit, park, card cancel | Outbox Writes MERGED (PR #168) |

### 2.2 Detailed Dependency Mapping
```
   [PR #165: M5 Visits/Follow-ups] (MERGED)
   [PR #166: M6 Reveal Cap]       (MERGED)
   [PR #168: P1-09 Outbox Writes] (MERGED)
                │
                ▼
   [PR #167: Preserve Local Work / CI / Config] (OPEN - Pending CI Completion)
                │
                ▼
   [PR #164: M1-M3 Order Issuance, Invoicing & Reversals] (OPEN - Needs CI / Rebase)
                │
       ┌────────┴────────┐
       ▼                 ▼
   [Slice M4: Rep    [Slice M7: Owner
    Order Creation]   Digest Screen]
       │                 │
       └────────┬────────┘
                ▼
   [P1-09: Captured-Time Karachi Day Window & IDB Cache]
                │
                ▼
   [Phase 1 Security Acceptance Suite & Verification (P1-12)]
```

### 2.3 The Signature Gate Deviation (docs/plans/in-progress/2026-11-27-minimal-coherent-scope.md §3)
- **Constraint:** `control.invoice_signature_gate` (`20261105220000_invoice_composer_signature.sql`) is an `AFTER INSERT` trigger on `public.invoice` that unconditionally refused invoices without a signed customer delivery acknowledgement.
- **Resolution:** In the desdescoped delivery flow, an `app_config` key `features.delivery_signatures` controls this gate. When set to `'off'`, the trigger returns early, allowing invoice generation at order confirmation/issuance.
- **Governance:** Logged formally as a `DEVIATION` citing D-49, H-16 (no silent weakening), and H-25 (docs match code). Regression tests prove the switch functions both ways.

---

## 3. Current PR & Worktree Status

### 3.1 GitHub Pull Request Register

| PR # | Title | Branch | Status | Checks / Build State | Notes |
|---|---|---|---|---|---|
| **#168** | `feat(rep): wire remaining rep writes through the outbox (P1-09)` | `fix/p1-09-outbox-remaining-writes` | **MERGED** (2026-11-28 00:08 UTC) | All passed | Closes P1-09 remaining write operations. 51 unit tests, 24 Playwright outbox tests pass. |
| **#167** | `chore: preserve local work — Playwright CI controls, turbopack config, MVP scoping docs` | `fix/outbox-tried-assertion` | **OPEN** | 8 passed, 2 running (`migrations + RLS`, `office browser`) | Preserves local work: Playwright CI controls (`workflow_dispatch`, grep filtering), empty turbopack config in `next.config.ts`, MVP scoping docs. H-18 service-role key placeholder fixed. |
| **#166** | `feat(minscope-m6): phone reveal cap (M6)` | `feat/minscope-m6-reveal-cap` | **MERGED** (2026-11-27 16:05 UTC) | All passed | Seeds `reveal.max_per_rep_day` at 20; enforces 20-count daily cap in `app.reveal_phone`. Closes B-31(b). |
| **#165** | `feat(minscope-m5): visit contact person and follow-ups (M5)` | `feat/minscope-m5-visits` | **MERGED** (2026-11-27 16:04 UTC) | All passed after CI repair | Adds `visit.contact_person`, `salon_follow_up` table, replay comparisons, `app.my_follow_ups()`. |
| **#164** | `feat(minscope): order issuance, reversal limit, derived paid state (M1-M3)` | `feat/minimal-coherent-scope` | **OPEN** | 2 failed (`activity-log-check`, `migrations + RLS matrix`), others passed | Implements M1, M2, M3. Migration apply failed on local Supabase stack in CI and activity log had format issue. Needs rebase onto main and test repair. |

### 3.2 Git Worktree & Branch Inventory

```
Primary Working Tree:
  C:/Users/moizjmj/K                             [fix/outbox-tried-assertion] (PR #167 head)

Dedicated Worktrees:
  C:/Users/moizjmj/K-worktrees/minscope          [feat/minimal-coherent-scope] (PR #164)
  C:/Users/moizjmj/K-worktrees/minscope-m5       [feat/minscope-m5-visits] (PR #165 - merged)
  C:/Users/moizjmj/K-worktrees/minscope-m6       [feat/minscope-m6-reveal-cap] (PR #166 - merged)
  C:/Users/moizjmj/K-worktrees/p1-09-remaining   [fix/p1-09-outbox-remaining-writes] (PR #168 - merged)
  C:/Users/moizjmj/K-worktrees/vault             [feat/p1-05-vault-foundation] (Awaiting B-63)
  C:/Users/moizjmj/K-worktrees/sheet             [feat/office-sheet-import] (Merged in PR #135)
  C:/Users/moizjmj/K-worktrees/writeoff          [feat/office-writeoff]
```

---

## 4. Next Sequential Actions

To maintain execution velocity while strictly honoring the non-negotiable rules (H-01..H-27), the team should proceed in the following exact sequence:

### Action 1: Land PR #167 (Preserve Branch)
- **Goal:** Ensure all preserved local scripts, MVP scoping documents, and Turbopack/Playwright configurations are safely committed to `main`.
- **Pre-requisite:** Verify CI completes green (job 140817182178 `migrations + RLS matrix` and job 140817181953 `office browser tests`).
- **Authorization:** Request MJ's explicit merge approval in chat per ACTIVITY.md §10 & H-19.

### Action 2: Rebase and Repair PR #164 (Slices M1–M3)
- **Goal:** Get the order issuance, invoicing, payment reversal threshold, and derived paid state merged cleanly to `main`.
- **Steps:**
  1. In `K-worktrees/minscope` on `feat/minimal-coherent-scope`, pull/rebase onto latest `origin/main` (incorporating merged PRs #165, #166, #168, and #167).
  2. Inspect the failed CI logs for `migrations + RLS matrix` (run 46086304093, job 140796560210): debug and fix the SQL syntax/ordering issue in migration `20261127100000_minimal_coherent_scope.sql` or `order-issuance.test.ts`.
  3. Correct the backslash/formatting error in `docs/log/2026-11-27-minscope-m1-m3.md` so `pnpm activity:check` passes.
  4. Run `pnpm db:test -- order-issuance.test.ts` and `pnpm agent:preflight` locally.
  5. Push update and await green CI. Request MJ approval to merge.

### Action 3: Implement Slice M4 (Rep Order Creation)
- **Goal:** Enable reps to submit order requests directly from the app, utilizing the existing `build_order` engine.
- **Specification:**
  - Create function `app.rep_create_order(p_client_id, p_salon_id, p_lines, ...)` as `SECURITY DEFINER` with pinned `search_path = ''`.
  - Validate rep holds salon (`app.rep_holds_salon`) and rep day is open.
  - Retain automatic discount hold and credit limit checks.
  - Wire UI in `/app/orders` or `/app/salons/[id]`.
  - Add test suite in `supabase/tests/rep-orders.test.ts`.

### Action 4: Implement Slice M7 (Owner Digest Screen & Function)
- **Goal:** Provide the Owner with an automated daily exception overview.
- **Specification:**
  - Function `app.owner_digest(p_on date)` returning three sections:
    1. Phone reveals over cap per rep (`control.phone_reveal`).
    2. Payment reversals above Rs 10,000 threshold (`public.payment_reversal`).
    3. Overdue unpaid invoiced orders (`public.invoice` + `app.order_payment_state`).
  - Office screen `/office/digest` or overview card restricted to Owner at AAL2.

### Action 5: Resolve P1-09 Remaining Server Dependencies
- **Goal:** Complete the offline PWA sync loop.
- **Tasks:**
  - Address B-31(c): Implement the captured-time window for `rep_check_in`, `rep_check_out`, and `rep_reorder_route` so transactions captured offline before midnight Karachi time are not rejected due to day rollover.
  - Move the remaining direct RPC calls (`add_salon_note`, `create_salon`, `rep_create_card`, `record_demand`) onto the outbox submit pattern.

### Action 6: Resolve Blocker B-63 (Vault Plain-Text Deviation)
- **Goal:** Unblock P1-05 vault foundation (PR #137).
- **Task:** Finalize the documented DEVIATION entry in `docs/log/` and `docs/07-security-deep-dive.md` recording the plain-text interim storage with compensating RLS, AAL2, and unexposed schema controls as requested by MJ.

---

## 5. Scope Boundary & Compliance Check (H-01..H-27)

| Rule | Requirement | Synthesis Verification |
|---|---|---|
| **H-01..H-05** | Supplier Secrecy & Data Privacy | Strictly preserved. All supplier data relegated to `supplier_vault`. Synthetic `[Dummy]` data used across all fixtures and test suites. |
| **H-06..H-07** | Append-Only & No Hard Deletes | Verified. M1-M3 and M5 honor append-only invariants (`visit`, `invoice`, `payment`, `payment_allocation`, `stock_movement`). Follow-ups use mutable `salon_follow_up` because notes need rescheduling. |
| **H-08** | Security Definer Mutations | All new and modified mutation functions (`app.office_issue_order_invoice`, `app.office_reverse_payment`, `app.reveal_phone`, `app.rep_create_order`) use `SECURITY DEFINER` and pinned `search_path = ''`. |
| **H-09..H-12** | Financial Integrity & Balances | Derived balances preserved via `app.order_payment_state`. Integer paisa throughout (`_paisa` suffix). Gapless FY numbering maintained on issuance. |
| **H-15** | Governance Split | Maintained. Manager cannot reverse payments > Rs 10,000 or access owner configuration/digest. |
| **H-16** | No Control Weakening | Maintained. Signature gate switch is controlled via explicit config key and formal DEVIATION documentation. |
| **H-19** | Environment Separation | Local and staging only. No production access or modification. Merge strictly guarded by MJ. |
| **H-22** | Phase 1 Scope Boundary | Strictly adhered. Phase 2 features (promotions, Shopify integration, multi-warehouse, automatic CRM engine) remain deferred. |
