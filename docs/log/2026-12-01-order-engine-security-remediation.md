# 2026-12-01 06:00 PKT · Antigravity · pro · branch feat/salon-order-review-flow · TASK
**Task:** P0 order engine security remediation, function overload resolution, RLS matrix hardening, and office route coverage completion.
**What / why:**
1. P0 Order Engine Security Remediation:
   - Forward database migration (supabase/migrations/20261201000000_order_engine_security_remediation.sql):
     - Dropped conflicting 13-argument and 12-argument overloads of app.build_order, resolving PostgreSQL function resolution ambiguity (SQLSTATE 42725).
     - Restored single canonical 12-argument app.build_order, eliminating caller-supplied creator spoofing (CTL-07).
     - Creator identity is securely derived server-side via session GUC app.order_token_creator_id when executing approved tokens, falling back to auth.uid().
     - Owner discount privileges are derived strictly from verified JWT app_metadata role equaling owner.
     - Revoked all execute permissions on app.build_order from public, anon, and authenticated roles.
     - Recreated app.owner_approve_order_via_token setting the session-isolated GUC app.order_token_creator_id before invoking app.build_order, granted to authenticated and revoked from public and anon.
2. P1 Security Hardening and Schema Hygiene:
   - Pinned search_path to empty string on control.forbid_audit_epoch_mutation.
   - Attached audit triggers supporting INSERT, UPDATE, and DELETE across control.order_action_token, control.notification_queue, public.salon_group, and control.audit_epoch_seal.
   - Revoked direct execution permissions on trigger guards from all application roles.
   - Dynamic DO block revoking public and anon execute permissions across public, app, control, vault_api, and supplier_vault schemas (preserving public storefront read functions).
   - Applied table-level DML revokes and SELECT grants on dispatch_manifest, dispatch_manifest_order, and salon_group.
3. Invariant Tests and Route Coverage:
   - supabase/tests/verifier-attacks.test.ts: Updated authenticated RPC whitelist and added dedicated attack test asserting direct execution of app.build_order fails with SQLSTATE 42501 for owner, manager, rep, salon, and anon personas. Fixed Biome typing with typed unknown narrowing.
   - supabase/tests/rls-matrix.test.ts: Added all 20 missing database tables to MATRIX ensuring comprehensive role-by-table RLS matrix verification.
   - docs/coverage/matrix.yaml: Mapped all 13 missing office shell routes so node scripts/coverage/check.mjs passes with 0 uncovered routes.

**Evidence:**
- Database invariant tests (pnpm db:test):
```
Test Files  6 passed (6)
     Tests  4372 passed (4372)
  Duration  45.31s
```
- Web unit tests (pnpm -C apps/web test):
```
Test Files  15 passed (15)
     Tests  101 passed (101)
  Duration  4.05s
```
- TypeScript check (pnpm typecheck):
```
@kiran/shared:tsc: exit code 0
@kiran/web:tsc: exit code 0
@kiran/import:tsc: exit code 0
supabase/tests:tsc: exit code 0
```
- Biome check (pnpm lint):
```
Checked 404 files in 380ms. No fixes needed.
```
- Office route coverage check (node scripts/coverage/check.mjs):
```
120 rows, 179 doc 03 IDs, 75 routes covered, 0 uncovered.
Coverage check PASSED.
```
- Web production build (pnpm -C apps/web build):
```
Next.js 16.4.6 (webpack)
Compiled successfully in 39.9s
Finished TypeScript in 9.3s
Generating static pages (27/27) in 7.4s
Collecting build traces
exit code 0
```
- Repository preflight (pnpm agent:preflight):
```
agent-preflight: OK (branch: feat/salon-order-review-flow)
exit code 0
```

**Self-verification:** Verified by Antigravity on branch feat/salon-order-review-flow. Canonical order engine 12-argument signature restored, caller creator spoofing eliminated, RLS matrix expanded to 20 additional tables, office route coverage completed, and full database invariant, unit, typecheck, lint, and Next.js production build suites pass cleanly.

**Next / needs:** Awaiting MJ review and pull request merge authorization.

Security checklist:
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08)
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
