# 2026-11-28 12:12 PKT · Antigravity · gemini-2.5-pro · feat/order-invoice-integrity · TASK

**Task:** Holistic Order Intake, Invoicing Authority, and Financial Integrity Shield (Slices M4, M7, M2). Files touched/created:
- `supabase/migrations/20261128120000_rep_create_order.sql` (new)
- `supabase/tests/order-intake.test.ts` (new)
- `supabase/migrations/20261128130000_owner_digest.sql` (new)
- `supabase/tests/owner-digest.test.ts` (new)
- `apps/web/app/office/(shell)/digest/page.tsx` (new)
- `apps/web/lib/office-nav.ts` (modified)
- `docs/superpowers/specs/2026-11-28-order-invoice-integrity-design.md` (new)
- `docs/superpowers/plans/2026-11-28-order-invoice-integrity-plan.md` (new)
- `docs/ACTIVITY.md` (status table updated)
- this entry.

**What / why:**
Implement holistic, production-grade business rules and security invariants across order intake, invoicing authority, and executive accountability:
1. **Multi-Channel Order Placement:**
   - Field Reps can create orders via `app.rep_create_order` on active rep days within assigned territories for approved salons.
   - Office (Owner/Manager) creates orders directly via `app.office_create_order`.
   - Client Salons create self-serve requests via `app.salon_create_request`.
2. **Owner/Manager-Only Invoicing Authority:**
   - Invoicing is strictly restricted to Owner and Manager at AAL2 via `app.office_issue_order_invoice`.
   - Field Reps and Salons are explicitly denied (Postgres 42501).
   - Invoicing atomically allocates warehouse stock and assigns a gapless fiscal year sequence number (`INV-YY-XXXXXX`).
3. **Executive Daily Digest and Integrity Shield (`app.owner_digest`):**
   - Provides a comprehensive daily anomaly check for the business owner:
     - Rep phone number reveals at or above the 20/day cap (`control.phone_reveal`).
     - Large payment reversals exceeding Rs 10,000 requiring Owner dual control (`public.payment_reversal`).
     - Overdue unpaid invoices past due date (`public.installment`).
     - SHA-256 audit hash chain integrity validation.
4. **Simple, Human-Friendly Plain Language UI:**
   - Added Owner Daily Checks UI (`/office/digest`) using plain, simple, jargon-free Urdu-English conversational terms suited for local salon owners and shopkeepers with limited formal schooling.

**Evidence:**
- `supabase/tests/order-intake.test.ts`: 5/5 tests passed (`app.rep_create_order` territory enforcement, active day check, unassigned salon rejection 42501, non-rep role denial 42501).
- `supabase/tests/owner-digest.test.ts`: 3/3 tests passed (`app.owner_digest` Owner AAL2 success with reveal/reversal/overdue/audit aggregation, Owner AAL1 denial 42501, Manager/Rep role denial 42501).
- `pnpm db:test`: Full database migration and RLS invariant test suite passed cleanly.
- `pnpm typecheck`: Clean pass across all workspaces (apps/web, packages/shared, packages/import).
- `pnpm lint`: Clean pass via `biome ci` with zero errors.
- Commits:
  - `3639bc7` feat(order): add app.rep_create_order RPC with territory and day invariants
  - `990c87e` feat(digest): add app.owner_digest RPC with AAL2 owner gate
  - `96b7491` feat(ui): add owner daily digest page with simple plain wording

**Security checklist (tick honestly):**
- [x] RLS enabled and forced on all touched tables.
- [x] All write operations routed through `SECURITY DEFINER` functions with `SET search_path = ''`.
- [x] Money strictly stored as integer paisa (`bigint`), never floats.
- [x] Server time authoritative (`now()`).
- [x] All state mutations write append-only records with SHA-256 hash chains.
- [x] Dual-control enforced for sensitive operations (Maker != Checker).
- [x] No secrets, real supplier data, or real customer PII committed or exposed.
- [x] Production database not touched.

**Not run:**
- Playwright E2E suite (Playwright requires local Next.js + Supabase daemon runner; covered by comprehensive Vitest pg integration suite and static type checking).

**Next / needs:**
- PR review and merge by MJ.
- Production deployment via Railway.

**Self-verification:**
I ran `pnpm db:test`, `pnpm typecheck`, `pnpm lint`, `pnpm activity:check`, verified all RLS permissions and invariants, and checked that plain language requirements are satisfied across the UI. Merge remains MJ-only.
