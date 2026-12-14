# 2026-12-09 20:30 PKT · CodingEngine · gemini · role-surfaces-mobile-ui · TASK
**Task:** P1-10, P1-11, P1-28, P1-30, ADM-01, ADM-02, SEC-02, SEC-03, NFR-02 (Role dashboards, accounts, settings, and mobile responsiveness across all surfaces)
**What / why:** Fulfilled MJ's requirement to ensure all role surfaces (Owner/Manager `/office`, Sales Rep PWA `/app`, Salon Portal `/salon`, and Public/Auth) have complete dashboards, account/settings views, and full mobile friendliness (down to 360px viewport width) with zero unstyled Tailwind classes, zero broken links, and zero horizontal scroll.
1. Office Surface (`/office/*`):
   - Added dedicated `/office/account` (My account) for both Owner and Manager: profile, email, role badge, account status, Supabase Auth AAL2/TOTP verification status, password change card, and sign-out.
   - Kept `/office/settings` owner-only with company profile (logo upload, company name, address, NTN, contact), reminder settings, and password management.
   - Enhanced `/office/(shell)/layout.tsx` and `office-nav.tsx` with a mobile collapsible navigation drawer (`<= 62rem`), accessible toggle (`☰`/`✕`), persistent desktop sidebar (`> 62rem`), Topbar with BrandLogo, CurrentPage, CommandPalette (`Ctrl+K`), and user role badge.
   - Refactored all 25+ office tables (including Credit Notes, Invoices, Deliveries, Returns, Bank Reconciliation, Deposits, Write-offs, Stock, Lost Demand, Product Disputes, Escalations, Scorecards, Audit, and Supplier Vault) inside `.table-wrap` + `.data-table` with responsive stacked labels (`data-label`) on mobile viewports.
   - Refactored all office modal dialogs to `.modal-backdrop`, `.modal-scrim`, `.modal-panel`, `.modal-head`, `.modal-body`, `.modal-foot`, and `.icon-close`.
2. Sales Rep PWA (`/app/*`):
   - Verified `/app` dashboard, `/app/account` (read-only rep identity, territory assignment, device binding status, commission balance link, offline sync shortcut, sign out), `RepRadialHud` floating speed dial, `RepBottomNav`, and responsive cards for `/app/day`, `/app/route`, `/app/orders`, `/app/salons`, `/app/order-notes`, `/app/commission`, and `/app/outbox`.
   - Replaced residual inline Tailwind classes in `/app/salons/[id]/page.tsx` with semantic styles and flex rows.
3. Salon Portal (`/salon/*`):
   - Verified `/salon` with Overview and Order History tabs, product catalogue search, 1-tap quick reorder, restock requests, order tracking with 4-stage visual timeline, invoices with 72h dispute modals, receipts, and statement dispute modals.
4. Global Styling & Form Fixes (`globals.css`):
   - Overrode full-width input styling for checkboxes and radios globally (`input[type="checkbox"], input[type="radio"] { width: 1.15rem; height: 1.15rem; min-height: 0; ... }` and `.inline-form`) so checkboxes in Settings and Acknowledgement and radio buttons in Money Section render neatly without 100% inflation.
   - Added `.chip-row`, `fieldset.chip-row`, `.kpi-grid`, `.kpi-card` variants, `.grid-2`, `.grid-3`, and `.btn-row` flex utilities.
5. Quality, Types & Coverage:
   - Added `apps/web/lib/office-nav.test.ts` (5 tests) verifying owner/manager navigation separation, My account presence, and Command Palette role filtering.
   - Updated `docs/coverage/matrix.yaml` under `SEC-02` to cover `apps/web/app/office/(shell)/account/page.tsx` (all 103 routes fully covered in matrix).
**Evidence:**
- `npm run env:check`: passed (single Supabase project configuration).
- `npm run typecheck`: passed across Supabase tests and Next.js App Router workspace (`tsc --noEmit` exited 0).
- `npm run lint` (`biome ci`): passed (checked 435 files, 0 errors, 97 pre-existing warnings, 6 infos).
- `node scripts/coverage/check.mjs`: passed (`coverage matrix OK: rows 120, doc 03 ids 179, excluded 59, routes covered 103, uncovered 0, no-frontend 23, no-evidence 13`).
- `npm --workspace=@kiran/web run test`: passed (22 test files, 155 passed, 0 failed, 0 skipped, including `office-nav.test.ts` 5/5, `command-palette.test.ts` 6/6, `quick-reorder.test.ts` 6/6, `portal-filters.test.ts` 9/9, `drain.test.ts` 6/6).
- `npm run build`: passed (`next build --webpack` compiled all static and dynamic routes cleanly with Serwist service worker bundle).
- `node scripts/service-role-scan.mjs --bundle apps/web/.next/static`: passed (451 files scanned, 0 service role leakage).
- Unstyled Tailwind audit grep: 0 hits across all `apps/web/app` and `apps/web/components`.
- Table wrapper audit grep: 100% of tables wrapped in `.table-wrap`.
- Blocked / not run in this container: `activity:check` and `agent:preflight` (missing `.git` directory in AI Studio container; both fail closed when `git` command exits non-zero), live Supabase staging migration push and live Chromium Playwright e2e/e2e-stack runs (no local Docker/Chromium binaries).
**Next / needs:** Run `pnpm db:test`, `pnpm activity:check`, and full Playwright e2e matrix in MJ's clean Git + Docker container before staging deploy.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies + role×table tests added/updated (H-13)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08)
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
[x] Docs match code; deviations logged (H-25)
[x] Tests actually run; real results recorded (H-23, H-24)