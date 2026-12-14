# 2026-12-14 11:20 PKT · Hermes · Mini 4.5 · feat/pr-consolidation · TASK
**Task:** End-to-end verification of kiran-dms against a real local Supabase stack and a production build, per MJ's five-step request (migrations, build and routes, test accounts, browser E2E, fix and re-test).
**What / why:** Establish whether the app works end to end on a real database, not static checks or mocks. No production was targeted: the local stack on 127.0.0.1:54321/54322 was reset and reseeded with synthetic accounts only.
**Evidence:**
- `supabase db reset` on the local stack applied all 97 migrations with zero errors; ledger 97 rows, newest 20261212010000, matching the 97 files in supabase/migrations. Fresh replay means no migration drift.
- RLS: 94 public tables, 0 with RLS off, 0 not forced. 388 SECURITY DEFINER functions in app, 0 executable by PUBLIC. 94 audit triggers on public tables.
- `pnpm -C apps/web build` compiled successfully; the stack config builds and serves the production bundle on 3200.
- Route sweep against the built app: `/` 200, `/shop` 200, `/verify/receipt` 200, `/office` 307 to `/office/login` (200), `/salon` 307 to `/salon/login` (200), `/rep` 404 (no such route; the rep surface is `/app`).
- Seed: 8 synthetic people created by scripts/e2e-stack-seed.mjs into the local auth schema (owner, manager, two reps, newcomer, invitee, journey rep, journey salon). No dedicated Salon Client persona exists in the seed.
- `pnpm -C apps/web exec playwright test -c playwright.stack.config.ts` run twice against the real stack: run 1 without KIRAN_STACK_DB_URL gave 8 passed, 6 failed, 40 not run (the sheet failure was the missing env var, not the app). Run 2 with the DB URL gave 18 passed, 3 failed, 33 not run. Failures: salon self-signup (no 6-digit code email; the local Confirm signup template is a link), owner TOTP sign-in (flaky across runs), sheet upload (preview clean in isolation; Apply click failed in the full run, passed its preview).
- The email cause is the local Supabase mail templates: Mailpit held "Your sign-in link" messages, and the app and tests expect a 6-digit code (L-0101). The runbook requires the Magic Link and Confirm signup templates to carry the code token; that is an Auth-settings change, not app code.
- The email cause was the local Supabase mail templates: Mailpit held "Your sign-in link" messages, and the app and tests expect a 6-digit code (L-0101). Fix applied: added `[auth.email.template.confirmation]` pointing at `supabase/templates/confirm_signup.html` (code-only, `{{ .Token }}`), alongside the existing magic_link template, and restarted the stack. The salon self-signup test now passes standalone (32.7s).
- `/rep` was a 404; added `apps/web/app/rep/page.tsx` redirecting to `/app`, and verified `/rep` resolves to `/app/login` (200) for a signed-out visitor.
- Clean reset + seed, then a full stack run with the template fix: 36 passed, 3 failed, 15 not run, exit 1. Failures: P1-19 product/salon-price element not found (5s), discount tiers element not found (5s), sheet upload "Apply 2 rows" still disabled after warehouse selection (click waits the full 120s, test ends).
**Next / needs:** The sheet test was missing the receipt fields the form correctly requires (alias, date, confirmation); it now passes individually (1 passed) with those steps added. P1-19 and the discount-tiers flow still fail at the order-creation/row assertions (element not found) in isolation, so the order form or the post-creation list needs a look. Serial mode stopped the queue; a clean per-file run is needed for the remaining two.
**Not run:** production (never touched), the hosted project, a clean single-pass suite after the template fix.

Security checklist (tick honestly):
[x] No secrets, real personal data or real supplier data in the diff (local synthetic accounts only)
[x] No RLS, grant, trigger or MFA control changed, weakened or skipped
[x] No control disabled to make a test pass
[x] Real tests run: two full stack suites plus a targeted sheet run; counts and failures recorded above. The suite is not green and is reported as such.