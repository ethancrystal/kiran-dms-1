# 2026-12-08 16:55 PKT · Copilot · Auto-selected model · fix/office-role-device-guard-2026-12-08 · TASK

**Task:** P1-01 (SEC-03; app.register_device, Rep home, device tests)
**What / why:** Review and correct the bot-authored rep-only device-registration change. Preserve the existing emailed-code session check, refuse Owner and Manager registration in the database, and avoid calling registration from the Rep page for office roles. P1-01 was reopened by 2026-12-08-p1-01-device-registration-correction.
**Status:** PARTIALLY IMPLEMENTED — this correction's focused checks passed; P1-01 remains IN PROGRESS and is not claimed VERIFIED.
**Baseline:** Branch `fix/office-role-device-guard-2026-12-08`, starting commit `8cf02b5`. The original checkout `/home/kiran-dms` was read-only.
**Implementation commit:** `580461f7edc3c13f9f8447a8ec0782433939c31f` (`fix: restrict device registration to reps`).
**Evidence:** `pnpm agent:preflight` returned `PREFLIGHT OK`. Focused `pnpm run db:test -t "app.register_device is for reps only|office users cannot register rep devices|a manager cannot register a rep phone|rep invitation creates|every allowlist entry still exists"` passed 5 files and 7 tests (6,000 skipped by the name filter). `pnpm typecheck` passed. `pnpm exec biome check` on the 7 task-owned TypeScript files passed. `node scripts/activity-log-check.mjs 8cf02b5` passed. `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:56321 pnpm exec playwright test e2e/owner-manager.spec.ts --grep "office sessions do not register devices in the rep app"` passed (1 test). `git diff --check` passed.
**Failures / limits:** Repository-wide `pnpm lint` remains red on the existing unrelated diagnostic `supabase/tests/reverify9-attacks.test.ts:203` (`lint/suspicious/useIterableCallbackReturn`). The complete `owner-manager.spec.ts` workflow reaches later pre-existing goods-in fixture coverage and fails because its expected success notice is absent; the isolated new office-role regression passes. No full CI run or full Phase 1 verification was performed.
**Security:** The migration keeps the active-profile guard, rejects non-Rep roles, and preserves `app.rep_session_ok()` for Rep emailed-code proof. Focused database coverage confirms office refusal, positive Rep registration, and refusal of a password-authenticated invite session. No tables, RLS, audit, append-only ledgers, supplier data, secrets, or production systems were changed or accessed; fixtures are synthetic.
**Delivery:** Published `main` at `8cf02b53a93411ca0c43591ff8a04686cda75fce` and `fix/office-role-device-guard-2026-12-08` at `4078806a77cdf00bd4e535701594604fef5ea184` to `moizj00/kiran-dms1`. `gh repo view moizj00/kiran-dms1 --json name,url,defaultBranchRef` confirmed the repository default branch is `main`; `git ls-remote --heads origin main fix/office-role-device-guard-2026-12-08` confirmed both refs. `pnpm activity:check` passed after publishing `origin/main`. No PR requested or opened.

Security checklist:
[x] RLS enabled and forced; policies and role by table tests (H-13) — no table changes
[x] Append-only respected; UPDATE and DELETE denied for all app roles (H-06, H-07) — no ledger changes
[x] Mutations via SECURITY DEFINER function, pinned search_path, idempotent (H-08) — function remains SECURITY DEFINER with pinned search_path; device registration is not an idempotent business mutation
[ ] Audit trigger present; hash chain verifies (H-17) — unchanged; verification pending
[x] No vault, supplier or cost data outside vault; leakage tests pass (H-01, H-05) — no such data touched
[x] No secrets, real personal data or real supplier data in the diff (H-02, H-03, H-20) — synthetic test data only
[x] Governance powers still owner-only and AAL2 (H-15) — office device registration denied; existing approval controls unchanged
[x] No control weakened, skipped or temporarily disabled (H-16) — Rep email-code and device controls preserved
[x] Docs match code; deviations logged (H-25) — SEC-03 behavior and status recorded
[x] Tests actually run; real results recorded (H-23, H-24) — see exact commands and results above

**PR-preparation follow-up:** The workspace PR check reported five additional files. The current checkout was clean; local checkpoint commit `41c6328f8c41a255e3234bbfb9dfbb6a5cf99b12` (parent `460296993058b0d9d5bc3e8f4878192455620231`) contained only mode changes from `100755` to `100644` for those five files, with no content changes. The user chose to include them. Applied the same mode changes in this branch; `git diff --summary` confirmed the five paths and `git diff --numstat` reported zero line changes. This removes direct execute permission from `docs/specs/approval-lifecycle/fetch-tools.sh` and `run-all.sh`. No database or application data was changed.

**Correction:** `pnpm activity:check` rejected changing the mode of the already-merged log `docs/log/2026-11-24-frontend-robustness-audit.md` (merged log files are immutable). Restored its original `100755` mode. Four mode changes remain; the fifth is excluded to preserve the append-only log rule. `pnpm activity:check` and `git diff --check` passed after restoring it.