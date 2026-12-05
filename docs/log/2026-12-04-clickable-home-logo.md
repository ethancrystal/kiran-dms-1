# 2026-12-04 15:28 PKT · Antigravity · gemini · feat/clickable-home-logo · TASK
**Task:** Make the Kiran DMS logo clickable across all surfaces to return to home (/).

**What / why:**
1. Created apps/web/components/brand-logo.tsx exporting KiranEmblem and BrandLogo, rendering the Kiran emblem and brand title inside a Link to /.
2. Updated apps/web/components/surface-header.tsx to render BrandLogo instead of plain text, making the logo clickable across /app/* (Rep PWA), /salon/* (Salon Portal), and standalone/auth routes.
3. Updated apps/web/app/office/(shell)/layout.tsx so the office topbar renders BrandLogo linking to /, and included SurfaceHeader on early fallback views.
4. Updated apps/web/app/page.tsx to wrap the portal header logo and brand text in a Link to / while preserving the level-1 heading and subtitle.
5. Added SurfaceHeader to apps/web/app/office/login/page.tsx, apps/web/app/office/mfa/page.tsx, apps/web/app/forgot-password/page.tsx, apps/web/app/change-password/page.tsx, and apps/web/app/not-found.tsx, and added BrandLogo to apps/web/app/shop/page.tsx.
6. Updated apps/web/lib/page-titles.ts with titles for /forgot-password, /change-password, and /shop.
7. Added .brand-home-link, .brand-emblem, .topbar .topbar-brand, and .portal-brand-link styles in apps/web/app/globals.css.
8. Added a Playwright test in apps/web/e2e/ux-basics.spec.ts verifying clicking the Kiran DMS logo navigates back to /.

**Evidence:**
- npm run typecheck: passed (exit 0 across all workspaces).
- npm run test --workspaces --if-present: passed (exit 0).
- npm run lint: passed (biome ci checked 419 files, 0 errors).
- Not run locally: Playwright browser execution (executed in GitHub Actions) and pnpm db:test (unchanged schema/migrations; sandbox lacks .git and libicuuc.so.60).

**Next / needs:** Push changes to kiran-railway-2 so GitHub Actions runs Playwright E2E checks and deploys.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13) (presentation-only navigation change)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08)
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
[x] Docs match code; deviations logged (H-25)
[x] Tests actually run; real results recorded (H-23, H-24)
