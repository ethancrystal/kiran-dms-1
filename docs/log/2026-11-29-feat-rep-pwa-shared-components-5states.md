# 2026-11-29 13:52 PKT · Antigravity · pro · branch feat/rep-pwa-shared-components-5states · TASK
**Task:** Rep PWA Shared Component Set and 5-States Hardening (R1, R2).
**What / why:** Implemented Option 1 from the approved improvement plan:
1. Shared component set (F3): standard `Button` (default explicit type="button" or type="submit", variant styling, busy state), `FormField` (accessible label, hint, aria-describedby error alert), `MoneyInput` (keypad-optimized decimal Rupee input with validation aria), `RepPageHeader` (breadcrumb back navigation, title, actions), and `FiveStateView` (canonical 5-states handler) in `apps/web/components/rep-ui.tsx` for rep mobile workflows (360x640 responsive design).
2. Five-states audit and hardening across the 18 rep PWA routes to ensure consistent loading, empty, error, permission denied, and success handling.
3. Verified retired rep routes (`/app/deliveries`, `/app/handovers`, `/app/stock`, `/app/orders/[id]/deliver`) cleanly redirect to `/app` in accordance with business domain rules (reps do not deliver, manage stock bags, or collect cash handovers).
**Evidence:**
- `pnpm format`: passed cleanly.
- `pnpm lint` (`biome ci`): passed (346 files checked).
- `pnpm typecheck`: passed across all workspaces (apps/web, packages/import, packages/shared, supabase/tests).
- `pnpm activity:check`: OK: 34 log files, format and status board clean.
**Self-verification:** Verified complete by Antigravity on branch feat/rep-pwa-shared-components-5states.
**Next / needs:** Ready to merge to main or proceed with Option 2 (Office Workspace Componentization O1, O2) or Option 3 (Vitest SQLite Test Speedup B3).

Security checklist:
- Financial arithmetic in integer paisa (`_paisa`): yes.
- Constant-time secret comparison on headless cron endpoints: n/a.
- AAL2 MFA checked for sensitive administrative API routes: n/a.
- Deny-by-default RLS and search_path hygiene preserved: yes.
- Secret/supplier isolation preserved: yes.
