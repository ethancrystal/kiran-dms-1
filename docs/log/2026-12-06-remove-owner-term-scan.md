# 2026-12-06 20:36 PKT · Copilot · Auto · branch copilot/fix-owner-approval-token-20261205 · DECISION
**Task:** P0-09 B-15(a): remove owner-listed exact-name scanning
**What / why:** MJ confirmed removal of the exact supplier-name scan because supplier identifiers are not to be stored in the platform or sent to CI. The generic supplier/cost wording detector, credential and secret-pattern scans, and all vault and RLS controls remain unchanged.
**Decision:** Retire the KIRAN_SENSITIVE_TERMS mechanism and its GitHub Actions wiring. Do not configure or send supplier identifiers to CI.
**Evidence:**
- `pnpm agent:preflight`: PREFLIGHT OK on `copilot/fix-owner-approval-token-20261205`; the existing untracked completion-readiness audit log was preserved.
- `scripts/activity-log-check.mjs` no longer reads KIRAN_SENSITIVE_TERMS or compares exact terms in added lines, paths, or encoded files. `.github/workflows/ci.yml` no longer passes that secret.
- `docs/ACTIVITY.md` resolves B-15(a) and updates Appendix C; the Gate 0 checklist, implementation plans, environment checklist, and edge-case reference now describe the removed scanner and retained checks.
- `pnpm typecheck`: exit 0 for Supabase tests and all workspace packages.
- `pnpm lint`: exit 0, 422 files checked, 93 warnings and 6 infos; no fixes applied.
- `pnpm exec biome check` on the changed JavaScript and TypeScript: exit 0, 13 warnings and no errors.
- An initial package-script test selection ran all 85 files: 5,988 passed, 6 expected failures, 10 todo, and 1 failed. The sole failure was this change's assertion incorrectly expecting a generic supplier-related field to pass; that field remains blocked as intended, and the assertion was corrected.
- `pnpm exec vitest run --config supabase/tests/vitest.config.ts --testNamePattern='owner-listed exact-name scanner is retired|new log files are scanned|POLICY CHECK|exact supplier names are ignored while generic supplier wording is blocked|CONTROL: legit work passes'`: exit 0, 5 files passed, 9 tests passed, 80 files and 5,996 tests skipped. This covers ignored exact names, the retained generic supplier detector, and secret checks.
- `git diff --check`: exit 0 before this entry. Verification HEAD is `7288b60d56da20a5d5c59b14ec4e81f2518e972b`; changes remain uncommitted because no commit was requested.
- After this entry was added, `git diff --check`: exit 0.
- After this entry was added, `pnpm activity:check`: exit 0; activity-log-check OK (3 new log entries, 24 changed files).
- No production or staging access occurred. No local environment file or GitHub secret value was read, changed, or deleted.
**Rules touched:** H-01, H-02, B-15(a), H-16, H-23, H-24, H-25
**Next / needs:** The workflow no longer consumes KIRAN_SENSITIVE_TERMS. Any existing GitHub Actions secret was not inspected or deleted; no value is needed by this workflow.

Security checklist (tick honestly):
[n/a] RLS enabled and forced; role-by-operation policies and tests (H-13) (no database change)
[n/a] Append-only respected; UPDATE and DELETE denied for app roles (H-06, H-07) (no table change)
[n/a] Mutations via SECURITY DEFINER functions, pinned search_path and idempotency (H-08) (no RPC change)
[n/a] Audit trigger and hash chain (H-17) (no audit change)
[x] No real supplier, cost, personal or secret data added (H-01, H-02, H-03, H-20); test names are synthetic
[x] Governance powers remain owner-only and AAL2 (H-15) (unchanged)
[ ] No control weakened or skipped (H-16): the exact-name scanner was intentionally retired by this decision; generic supplier/cost and secret-pattern checks remain, and RLS, MFA, approvals, audit and append-only controls were not changed
[x] Active docs match code; frozen archive and historical logs were not edited (H-25)
[x] Tests and checks were run; the full-suite initial assertion failure and focused passing rerun are recorded (H-23, H-24)