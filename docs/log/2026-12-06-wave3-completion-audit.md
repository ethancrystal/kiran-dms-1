# 2026-12-06 17:35 PKT · CodingEngine · gemini · wave3-completion-audit · TASK
**Task:** P0-04, P0-09, P1-07, P1-09, P1-12, P1-38, P1-44 (Wave 3 verification, API security hardening, 85-file database audit, and honest completion reconciliation)

**What / why:**
1. Eliminated client-bundle receipt secret exposure: locked apps/web/lib/receipt-server.ts to server-only, removed the hardcoded fallback secret literal, upgraded receipt signing and verification to HMAC-SHA256 with crypto.timingSafeEqual, and removed client-side fallback computation from apps/web/lib/receipt-qr.ts so signing only runs via POST /api/receipts/sign.
2. Hardened API routes and email delivery:
   - Restricted POST /api/receipts/sign to active rep, manager (AAL2), or owner (AAL2) sessions with strict payload validation, and updated GET /api/receipts/verify to use timing-safe verification.
   - Fixed GET /api/orders/approve-token to require an active AAL2 owner session, call supabase.schema("app").rpc("owner_approve_order_via_token"), and HTML-escape rendered text.
   - Fixed POST/GET /api/cron/notifications to fail closed unless authenticated by a timing-safe CRON_SECRET bearer header (headless pg path) or an active AAL2 owner/manager session using .schema("app") RPCs, and HTML-escaped fallback text.
   - Updated sendEmail in apps/web/lib/email/resend.ts to fail closed outside NODE_ENV=test when RESEND_API_KEY is missing instead of marking undelivered emails as sent.
   - Added offline unavailable fallback state in apps/web/components/cash-receipt-qr-modal.tsx and updated apps/web/lib/receipt-qr.test.ts.
3. Audited all 85 embedded Postgres test files, P1-09 rep PWA remaining direct RPCs, live staging / Playwright availability, and reconciled docs/audit/COMPLETION-MATRIX.md, docs/audit/PILOT-READINESS.md, docs/coverage/matrix.yaml, and docs/ACTIVITY.md blockers B-64..B-66.

**Evidence:**
- npx vitest run --config supabase/tests/vitest.config.ts (excluding 9 .git-cloning files): 76 of 76 files passed (5,862 assertions passed, 10 launch-acceptance todo, 0 skipped, 0 failed).
- npx vitest run on the remaining 9 .git-cloning files (log-check-rulings.test.ts and reverify4..11-attacks.test.ts): 23 non-git tests passed, 6 expected fail (reverify11 P0-06/P0-09 open harness checks), and 97 failed solely because .git is absent in this container snapshot (fatal repository not found on git clone).
- npm run typecheck: passed (exit 0).
- npm run lint: passed (biome ci checked 421 files, 0 errors).
- npm --workspace=@kiran/web run test: passed (17 files, 120 tests passed including receipt-qr.test.ts 5/5).
- npm run test --workspaces --if-present: passed (web 120 passed; packages/import 59 passed, 5 expected fail).
- node --test apps/web/lib/email/reminder-job.test.ts: passed (6/6).
- node --test scripts/backup/*.test.mjs: passed (9/9).
- node --test scripts/agent-preflight.test.mjs: passed (12/12).
- npm run build: passed (Next.js 16.5.0 webpack + Serwist service worker).
- node scripts/service-role-scan.mjs --bundle apps/web/.next/static: passed (437 files scanned, 0 leaks); client bundle grep confirms zero receipt secret literals or server signing functions in apps/web/.next/static.
- node scripts/coverage/check.mjs: passed (120 rows, 179 doc 03 ids, 0 uncovered).
- Blocked in container (not run): npm run activity:check (no .git), live staging migration push to iurvazdyxzlspegygldo (no credentials), and live Playwright Chromium E2E stack specs (no Chromium or local Supabase running).

**Rules touched:** H-01, H-02, H-05, H-15, H-16, H-18, H-20, H-23, H-24, H-25.

**Next / needs:** Run full Git checkout CI checks (including activity:check and all 85 DB tests), apply migrations to staging, run live e2e-stack Playwright specs with Chromium + Supabase, provision Railway env vars, and obtain Owner decisions (B-63, B-64..B-66, B-02..B-61).

Security checklist (tick honestly):
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08)
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
[x] Docs match code; deviations logged (H-25)
[x] Tests actually run; real results recorded (H-23, H-24)