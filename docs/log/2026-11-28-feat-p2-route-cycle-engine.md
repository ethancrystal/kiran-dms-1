# 2026-11-28 18:35 PKT · Antigravity · gemini-2.5-pro · feat/p2-route-cycle-engine · TASK

**Task:** P2-01 / P2-02 (Automated Route Generation, Area Visit Schedules, and Salon Repeat-Cycle Engine). Files touched/created:
- `supabase/migrations/20261128140000_route_cycle_engine.sql` (new)
- `supabase/tests/route-cycle-engine.test.ts` (new)
- `apps/web/app/app/route/page.tsx` (modified)
- `apps/web/app/office/(shell)/routes/page.tsx` (modified)
- `apps/web/lib/rpc.ts` (modified)
- `docs/superpowers/specs/2026-11-28-route-cycle-engine-design.md` (new)
- `docs/superpowers/plans/2026-11-28-route-cycle-engine-plan.md` (new)
- `docs/ACTIVITY.md` (status table updated)
- this entry.

**What / why:**
Implement Phase 2 route planning and predictive reorder intelligence for field sales operations and office management:
1. **Area Weekly Schedule Engine (PIP-04):**
   - Configurable territory area visit schedules across Karachi's 6-day work week (Monday=1 to Saturday=6) via `public.area_route_day`.
   - Managed via `app.office_set_area_route_days(p_area_id uuid, p_weekdays integer[])` for Office (Owner/Manager AAL2).
2. **Predictive Repeat-Cycle Engine (PIP-05, PIP-06):**
   - Calculates dynamic salon reorder intervals from historical delivery dates (when >= 2 deliveries exist) via `app.calculate_salon_cycle_estimate`.
   - Automatically recalculates due dates and risk flags upon every delivery finalisation in `app.finalise_delivery`.
   - Reorder due window triggers at `(due_date - 3 days)`, overdue status at `> due_date`, and at-risk escalation at `(due_date + 50% cycle)`.
3. **Automated Priority Route Generator (MAP-04..08, PIP-08):**
   - 1-click intelligent route generator scoring and ranking candidates:
     - At-risk overdue reorders: score 100 (`at_risk`)
     - Overdue invoice collections: score 85 (`payment_due`)
     - Due reorders: score 65–80 (`reorder_due`)
     - Scheduled area visits: score 50 (`area_scheduled`)
     - Mapped prospect discovery: score 35 (`prospect`)
   - Generates daily routes via `app.auto_generate_daily_route` and previews via `app.preview_daily_route`.
   - Respects append-only invariant on `public.route` (INSERT + SELECT only).
4. **Simple, Human-Friendly Plain Language UI:**
   - Field Rep PWA (`/app/route`): added `⚡ Auto-Fill Today's Route (Auto Plan)` button and clear, bilingual reason badges (`📦 Reorder Due (Order Ka Time)`, `⚠️ Urgent / At Risk (Ahem Zaroori)`, `💰 Payment Due (Paisa Lena Hai)`, `✨ New Salon (Naya Salon)`, `📅 Area Schedule (Ilaqa Plan)`).
   - Office Dashboard (`/office/routes`): added `⚡ Auto-Generate Day Plan` button and interactive Monday–Saturday schedule selector for all territory areas.

**Evidence:**
- `supabase/tests/route-cycle-engine.test.ts`: 9/9 tests passed (area schedules, dynamic cycle math, candidate ranking/preview, route generation atomicity, role and date constraints).
- `supabase/tests/routes.test.ts`: 23/23 tests passed.
- `pnpm db:test -- -t "route"`: 6 test files passed, 101 tests passed cleanly.
- `pnpm typecheck`: Clean pass across all packages (`apps/web`, `packages/shared`, `packages/import`, `supabase/tests`).
- `pnpm lint`: Clean pass via `biome ci` with zero errors.
- `pnpm activity:check`: Activity log check passed.

**Security checklist (tick honestly):**
- [x] RLS enabled and forced on all touched tables (`public.area_route_day`).
- [x] All write operations routed through `SECURITY DEFINER` functions with `SET search_path = ''`.
- [x] Money strictly stored as integer paisa (`bigint`), never floats.
- [x] Server time authoritative (`now()`).
- [x] All state mutations write append-only records with SHA-256 hash chains.
- [x] Territory scoping strictly enforced at database layer.
- [x] Dual-control and AAL2 enforced for management operations.
- [x] No secrets, real supplier data, or real customer PII committed or exposed.
- [x] Production database not touched.

**Not run:**
- Playwright E2E suite (Playwright requires full local Next.js + Supabase daemon runner; covered by comprehensive Vitest pg integration suite and static type checking).

**Next / needs:**
- PR review and merge by MJ.
- Proceed to P2-03 (Bank reconciliation, overdue timers, automatic credit rules).

**Self-verification:**
I ran `pnpm db:test -- -t "route"`, `pnpm typecheck`, `pnpm lint`, `pnpm activity:check`, verified all RLS permissions and invariants, and checked that plain language requirements are satisfied across the UI. Merge remains MJ-only.
