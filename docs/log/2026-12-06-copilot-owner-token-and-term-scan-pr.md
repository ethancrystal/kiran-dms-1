# 2026-12-06 22:13 PKT · Copilot · Auto · branch copilot/fix-owner-approval-token-20261205 · TASK
**Task:** P1-23 and P0-09 B-15(a); owner approval token binding and retirement of exact-name scanning
**What / why:** Prepare one pull request from the current branch. It includes the owner approval token binding change and the approved removal of owner-listed exact-name scanning. Generic supplier and cost wording detection, credential scanning, secret-pattern checks, and vault and RLS controls remain.
**Evidence:**
- `pnpm agent:preflight`: exit 0, PREFLIGHT OK on `copilot/fix-owner-approval-token-20261205`.
- `pnpm typecheck`: exit 0 across Supabase tests and workspace packages.
- `pnpm lint`: exit 0, 422 files checked, 93 warnings and 6 infos.
- `pnpm exec vitest run --config supabase/tests/vitest.config.ts supabase/tests/salon-order-review-flow.test.ts`: 15 tests passed.
- `pnpm exec vitest run --config supabase/tests/vitest.config.ts supabase/tests/function-gates.test.ts`: 20 tests passed.
- `pnpm exec vitest run --config supabase/tests/vitest.config.ts --testNamePattern='owner-listed exact-name scanner is retired|new log files are scanned|POLICY CHECK|exact supplier names are ignored while generic supplier wording is blocked|CONTROL: legit work passes'`: 5 files and 9 tests passed; 80 files and 5,996 tests skipped.
- `pnpm activity:check`: exit 0; activity-log-check OK (4 new log entries, 25 changed files).
- `git diff --cached --check`: exit 0 before commit.
- Scanner retirement commit: `571990291b70b23eb90f7cc797484eaa2f7ab4f0`.
- Pull request created against `main` at head `5eec66ce5f5c98df46edf0cc0e61d8c9a28c4a7f`: https://github.com/mdyj23-eng/kiran-dms/pull/6.
- The initial full database run had one failed test due to an incorrect new-test expectation. The expectation was corrected and the focused regression tests passed; the full database suite was not rerun afterward.
- No production or staging access occurred; no environment file or GitHub secret value was read, changed, or deleted.
**Next / needs:** Await required checks and MJ's explicit approval before any merge. No merge was performed.

Security checklist:
[n/a] RLS enabled and forced; role-by-operation policies and tests (H-13) (no table or policy change)
[x] Append-only respected; approval token and notification records remain append-only (H-06, H-07)
[x] Mutations via SECURITY DEFINER functions, pinned search_path and idempotency (H-08)
[x] Audit trigger and hash chain unchanged (H-17)
[x] No real supplier, cost, personal or secret data added (H-01, H-02, H-03, H-20)
[x] Governance powers remain owner-only and AAL2 (H-15)
[ ] No control weakened or skipped (H-16): the exact-name scanner was retired under B-15(a); generic checks and database controls remain
[x] Active docs match code; B-15(a) decision recorded (H-25)
[x] Tests actually run; full-suite limitation recorded (H-23, H-24)