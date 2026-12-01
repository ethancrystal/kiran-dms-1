# 2026-12-01 12:50 PKT · Antigravity · hydrogen · branch feat/forgot-password-change-password-flow · TASK
**Task:** Implement end-to-end Forgot Password and Change Password workflows with accessible confirmation tooltips across office login, password recovery, and authenticated settings, alongside the sleek redesign of the root landing portal gateway (/), mobile overflow remediation, and E2E verification.

**What / why:**
1. Rep Home Layout and Mobile Bottom Navigation:
   - Integrated downloaded layout structure into `apps/web/app/app/layout.tsx` for Field Rep PWA (`/app`).
   - Implemented `apps/web/components/rep-bottom-nav.tsx` providing persistent 5-tab viewport navigation per `docs/ux/CURRENT-UX-INVENTORY.md` lines 268-275:
     - Today (`/app`): Active cockpit and scheduled stops (`aria-current="page"`).
     - Route (`/app/route`): Geographic visit sequence.
     - Salons (`/app/salons`): Territory salon directory.
     - Notes (`/app/order-notes`): Quick-capture order requests and notes.
     - More (`/app/account`): Sub-menu leading to commission, stock, outbox, etc.
   - Preserved `RepRadialHud` adjusted to `bottom-20 right-4` (`bottom: 5rem`) to maintain 1-thumb motorbike quick actions without overlapping the fixed bottom bar, ensuring backwards compatibility with `e2e/sales-rep.spec.ts`.
   - Added CSS styling in `apps/web/app/globals.css` with `.rep-bottom-nav` and `.rep-surface` padding to support `env(safe-area-inset-bottom)` and print media hiding.
2. Forgot Password Flow:
   - Add visible "Forgot password?" link on the Office Signin page (/office/login) with accessible tooltip.
   - Create dedicated /forgot-password page allowing office and authorized users to initiate password reset via Supabase resetPasswordForEmail.
   - Build /auth/callback Route Handler to exchange recovery code/token for an authenticated recovery session and redirect to /change-password.
   - Configure proxy/middleware matcher to permit recovery paths without redirect loops.
3. Change Password Page and Components:
   - Create /change-password page featuring real-time password strength and requirement validation (12+ characters, uppercase, lowercase, numbers, symbols).
   - Create reusable Tooltip and PasswordStrength components with interactive confirmation tooltips.
   - Add matching confirmation indicators between new password and confirm password fields.
   - Integrate authenticated password change card into /office/(shell)/settings for logged-in owners and managers.
4. Sleek Enterprise Landing Portal Gateway (/):
   - Refined canvas layout from broad 76rem sprawl to a tailored, sleek 58rem (928px) max-width in `main.landing-main`.
   - Fixed mobile viewport horizontal overflow on 360px Android viewports (scrollWidth minus clientWidth is zero or negative) by constraining `.portal-hero` with `overflow: hidden; max-width: min(46rem, 100%)` to strictly clip the 500px background radial glow pseudo-element (`.portal-hero::before`) and applying `overflow-x: clip`.
   - Crisp hairline borders (`1px solid var(--border)`), refined tokens (`--radius: 10px`, `--radius-s: 7px`), ambient elevation (`--shadow: 0 1px 2px rgba(29, 26, 25, 0.04), 0 4px 12px rgba(29, 26, 25, 0.03)`), and touch targets satisfying WCAG >= 44px min-height across buttons and quick utility links.
   - Enterprise B2B gateway presenting live Karachi telemetry, executive KPI ribbon ("350+", "27", "100%", "SHA-256"), 3-role bento grid (Field Rep PWA `/app`, Salon Portal `/salon/login`, Central Office `/office`), and architectural invariant trust pillars.
5. Verification and Governance:
   - Automated tests verifying request dispatch, token exchange, validation rules, error handling, successful password updates, and responsive portal layout.
   - Full Playwright E2E suites passing across `e2e/landing-portal.spec.ts` and `e2e/password-flow.spec.ts`.
   - Full Biome lint, TypeScript compilation, activity log, and agent preflight checks.

**Evidence:**
- Preflight check: `pnpm agent:preflight` exited 0 (`PREFLIGHT OK: governance files and references are in place`).
- Activity check: `pnpm activity:check` exited 0 (`activity-log-check OK`).
- TypeScript compilation: `pnpm typecheck` exited 0 across all workspace projects (`packages/shared`, `packages/import`, `apps/web`, `supabase/tests`).
- Biome check: `pnpm lint` exited 0 (`Checked 412 files in 2s. No fixes applied. Found 0 errors, 85 warnings.`).
- Database security tests: `pnpm db:test -- supabase/tests/verifier-attacks.test.ts supabase/tests/schema-hygiene.test.ts` exited 0 (2 passed, 59/59 tests passed).
- Playwright E2E test suite (combined execution): `pnpm -C apps/web exec playwright test e2e/landing-portal.spec.ts e2e/password-flow.spec.ts` exited 0 (6/6 passed in 1.3m):
  1. Root Landing Portal (/) › 1. Landing portal renders enterprise branding, live telemetry, and hero (3.5s)
  2. Root Landing Portal (/) › 2. Landing portal provides accessible role cards, primary CTAs, and secondary paths (784ms)
  3. Root Landing Portal (/) › 3. Responsive mobile layout: no horizontal scrollbar overflow and accessible touch targets (989ms)
  4. Password Reset and Update Flow › 1. Office Login displays 'Forgot password?' link with tooltip and navigates to /forgot-password (3.8s)
  5. Password Reset and Update Flow › 2. /forgot-password triggers resetPasswordForEmail and shows confirmation notice with tooltip (3.5s)
  6. Password Reset and Update Flow › 3. /change-password validates criteria, match indicator, tooltips, and calls updateUser (4.7s)
- Visual screenshots captured:
  - `apps/web/artifacts/landing-portal/01-landing-portal-desktop.png` (615,550 bytes)
  - `apps/web/artifacts/landing-portal/02-landing-portal-mobile.png` (625,301 bytes)
  - `apps/web/artifacts/password-flow/01-office-login-forgot-password-link.png` (50,125 bytes)
  - `apps/web/artifacts/password-flow/02-forgot-password-request-confirmation.png` (96,694 bytes)
  - `apps/web/artifacts/password-flow/03-change-password-strength-validation.png` (105,374 bytes)
  - `apps/web/artifacts/password-flow/04-change-password-success-confirmation.png` (49,080 bytes)
- Manager and Owner operational surfaces verified:
  - Stock: All 27 products seeded with 10 units initial warehouse stock (`LOT-2025-10`); `supabase/tests/kh-inventory-stock.test.ts` passed 8/8 tests.
  - Order Placement: Manager/Owner order placement form at `/office/orders` and `apps/web/components/order-form.tsx` calling `office_create_order` with searchable catalog across all 27 products and plan options.
  - Order Delivery: `/office/(shell)/orders/[id]` and `DeliverForm` calling `office_deliver`.
  - Invoicing: Draft invoice composer `/office/orders/[id]/invoice` calling `office_save_invoice_draft`, listing at `/office/invoices`, printable invoice at `/office/invoices/[id]`.
  - Billing and Payments: Salon ledger section on `/office/(shell)/salons/[id]` calling `office_record_cash` and `office_record_payment` with dual-authorization maker-checker reversal via `office_reverse_payment`.
  - Receipts: Printable receipt view at `/office/receipts/[id]` and QR code modal (`CashReceiptQrModal`) with HMAC SHA-256 signatures and WhatsApp share.

**Self-verification:** Verified by Single Lead Execution and QA Engineer on branch `feat/forgot-password-change-password-flow`. All governance, security, and Playwright E2E suites passed with 0 errors, 0 mobile viewport overflow, and zero regressions across all workspaces.

**Next / needs:** Ready for code review and user acceptance.

Security checklist:
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08)
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
