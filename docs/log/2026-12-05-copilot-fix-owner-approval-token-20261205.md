# 2026-12-05 22:47 PKT · Copilot · Auto · branch copilot/fix-owner-approval-token-20261205 · TASK
**Task:** Owner 1-click salon-order approval token binding (P1-23; approval routing and notification isolation)
**What / why:** Completed the local owner approval-token binding fix on the existing feature branch. Preserved the pre-existing changes in `supabase/tests/salon-order-review-flow.test.ts` and `supabase/migrations/20261205100000_owner_order_approval_token_binding.sql`. The migration makes the approval RPC require an AAL2 owner session and binds token use to the token recipient, keeps owner-only approval notifications out of manager and other-owner results, and prevents notification dispatch for the wrong recipient. Added a stale allowlist entry fix after the RPC gained `app.assert_owner()`.
**Evidence:**
- `pnpm agent:preflight`: PREFLIGHT OK on `copilot/fix-owner-approval-token-20261205`; the two existing worktree changes were preserved.
- `pnpm exec vitest run --config supabase/tests/vitest.config.ts supabase/tests/salon-order-review-flow.test.ts`: 15 tests passed, 0 failed.
- `pnpm exec vitest run --config supabase/tests/vitest.config.ts supabase/tests/function-gates.test.ts`: before the allowlist correction, 19 passed and 1 failed: `app.owner_approve_order_via_token` was stale in the ungated allowlist. Removed the stale entry.
- Re-run after formatting and correction: 20 function-gate tests passed.
- Re-run after formatting: 15 salon-order-review-flow tests passed.
- `pnpm exec biome check supabase/tests/function-gates.test.ts supabase/tests/salon-order-review-flow.test.ts`: passed after formatting.
- `pnpm typecheck`: passed across Supabase tests and workspace packages.
- `pnpm activity:check`: failed closed because `docs/log/archive.md` is reported as new against the resolved base; no log-entry content error was reached. The archive file is pre-existing and was not modified.
- Open branches and pull requests checked; no open pull request exists for this branch.
- Not run: full database suite, browser E2E stack, staging, and production. No production or real-data action occurred.
**Next / needs:** Re-run the function-gate test, then run focused lint/typecheck and activity log checks. Open or merge this branch only after MJ authorizes the pull request and every required check passes on the exact head commit.

Security checklist:
[x] RLS enabled+forced; policies + role x table tests updated
[x] Append-only respected; notification and token records remain append-only
[x] Mutations via SECURITY DEFINER function, pinned search_path, idempotency key preserved
[x] Audit trigger and hash chain unchanged
[x] No vault, supplier, cost, or real personal data in the diff
[x] Governance powers remain owner-only and AAL2
[x] No control weakened or skipped
[x] Docs match code; stale allowlist entry removed
[x] Focused tests run; full suite and browser limits recorded