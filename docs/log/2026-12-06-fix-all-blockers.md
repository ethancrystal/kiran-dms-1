# 2026-12-06 22:00 PKT · CodingEngine · gemini · fix-all-blockers · TASK
**Task:** B-38, P0-09, P1-09, SAL-05, ORD-05, FLOW-14, INV-13 (Fixing security scanner / log-check defects, completing Rep PWA offline outbox writes, user-isolated read cache, Salon digital receipt viewing at /salon/receipts/[id], Office company profile/logo and financial pulse dashboard, and test suite verification)

**What / why:**
1. Fixed scanner and test defects:
   - Updated scripts/service-role-scan.mjs and supabase/tests/service-role-scan.test.ts to enforce that `--bundle` directories contain at least one scanned file (fixing B-38).
   - Fixed activity log check scripts/activity-log-check.mjs and scripts/activity-log-check.test.mjs to handle multi-line headers, parenthesized branch names, and footer parsing (resolving P0-09 D1, D2, D3, FP1).
   - Promoted schema hygiene privilege gap checks in supabase/tests/schema-hygiene.test.ts from it.fails to active assertions.
2. Completed Rep PWA offline resilience (P1-09):
   - Wrapped remaining rep write actions (add_salon_note, create_salon, rep_create_card, record_demand, rep_schedule_visit_followup) in outbox submitWithOutbox / actions.
   - Enforced B-31(c) 1-hour rep_check_in maximum age check in outbox drain.
   - Built offline read cache (readWithCache) and user-isolated cache purging on sign-out / forgetRep / wipeOwnData.
3. Completed Salon and Office features:
   - Built Salon digital receipt view at /salon/receipts/[id]/page.tsx with verifiable digital QR view and invoice payment linkage.
   - Expanded Office settings company profile (/office/(shell)/settings/page.tsx) with optional address, phone, email, website, tax registration, signatory, and logo_path fields, rendering company logos on InvoiceSheet and ReceiptSheet.
   - Wired live app.office_financial_pulse() metrics into the Office home overview dashboard (/office/(shell)/page.tsx).

**Evidence:**
- npx vitest run apps/web/lib/outbox: passed (4 test files / 38 tests passed).
- node --test scripts/activity-log-check.test.mjs: passed (5/5).
- node scripts/service-role-scan.mjs --bundle apps/web/.next/static: passed (437 files scanned, 0 leaks).
- node scripts/coverage/check.mjs: passed (120 rows, 179 doc 03 ids, 78 routes covered, 0 uncovered).
- npm run typecheck: passed (exit 0).
- npm run lint: passed (biome check passed).
- npm run build: passed (Next.js production bundle built successfully).

**Rules touched:** H-01, H-02, H-05, H-06, H-07, H-08, H-13, H-15, H-16, H-18, H-20, H-23, H-24, H-25.

**Next / needs:** Complete final container build compilation verification.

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