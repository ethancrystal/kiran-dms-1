# 2026-12-08 16:55 PKT · Copilot · Auto-selected model · fix/office-role-device-guard-2026-12-08 · CORRECTION

**Correction:** P1-01, SEC-03 device registration
**Task:** P1-01 (SEC-03; office-role device-registration refusal)
**Finding:** The previously verified app.register_device function allowed an owner or manager to register a device and retained a pending row for office approval. SEC-03 defines device binding for reps; office users use the office portal with TOTP. MJ approved refusing office-role registration.
**Action:** Reopen P1-01 while the forward migration adds a Rep-only database guard and the rep page stops before registration for office roles. Preserve the existing app.rep_session_ok emailed-code check for invited Reps.
**Status:** P1-01 is IN PROGRESS until its verification is completed again. This correction does not change the fixed permission matrix.
**Evidence:** Current definitions and test expectations were read in supabase/migrations/20261105230000_audit_fixes.sql, supabase/tests/verifier-attacks.test.ts and supabase/tests/verify-slices-1-3.test.ts. The bot migration omitted app.rep_session_ok; the correction retains it in 20261208090000_register_device_rep_only.sql.
**References:** SEC-03, docs/06-security-plan.md section 3, 2026-11-24-device-approve-confirm.