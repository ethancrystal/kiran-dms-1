# 2026-12-03 11:00 PKT · ChatGPT · GPT-6 · fix/ci-order-rpc-overload · TASK
**Task:** P0-11 (ORD-01, ORD-11–14; Office order creation and request conversion).

**What / why:** The latest inspected main CI run failed with PostgreSQL 42725, an ambiguous function call from app.office_create_order to app.build_order. The creator-aware app.build_order overload added a final p_created_by UUID argument with a default, while an earlier overload remained. The office wrapper still passed only the original argument list. Added a forward-only migration that replaces the current seven-argument app.office_create_order definition and supplies an explicit NULL::uuid final argument. app.build_order coalesces that value to auth.uid(), preserving the existing created_by behavior. The migration keeps the office role/AAL2 assertion, card version check, idempotency, assigned-rep checks, request conversion and function security boundary. The ACTIVITY board now tracks P0-11 as IN PROGRESS.

**Evidence:**
- Read the failure from GitHub Actions run 46262054683, job 141343728114, on main commit dcd3757f42e1136f2fd3faf015f3df068862f264. The job log showed SQLSTATE 42725 inside app.office_create_order while resolving app.build_order.
- Inspected the current app.build_order definition in migration 20261128200000 and the current app.office_create_order definition in migration 20261105150000. The former adds p_created_by UUID DEFAULT NULL; the latter called the builder without that argument.
- Added supabase/migrations/20261203090000_disambiguate_office_order_builder.sql. Migration commit fab320c6ea74eee3a573a901e5982535db5acabb.
- Added P0-11 to docs/ACTIVITY.md. Documentation commit f4e089588ae96ed8a6a35db2368e5e57593f0f21.
- Branch: fix/ci-order-rpc-overload.
- Not run in this connector session: pnpm db:test, typecheck, lint, or browser tests. New-branch CI evidence is still pending. Do not mark this task verified until the fresh-database migration suite and relevant order tests pass.

**Next / needs:** Inspect the CI run triggered by this branch. If the ambiguity is gone but the suite remains red, separate the remaining failures by root cause and open distinct fixes; do not broaden this migration to change business policy.

Security checklist:
- [x] RLS enabled and forced; policies and role matrix unchanged. No table or policy added.
- [x] Append-only respected. No ledger table or mutation rule changed.
- [x] Mutations remain behind the existing SECURITY DEFINER function with pinned search_path and client_id idempotency.
- [x] Existing order audit triggers and hash chain are unchanged.
- [x] No vault, supplier or cost data added or exposed.
- [x] No secrets, real personal data or supplier data in the diff.
- [x] Office authorization and AAL2 guard remain in app.assert_office().
- [x] No control weakened, skipped or disabled.
- [x] The new migration matches the current seven-argument office wrapper and calls the creator-aware builder explicitly.
- [ ] Tests have not yet been run on this branch; CI evidence is pending.
