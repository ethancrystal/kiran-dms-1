# 2026-12-10 13:35 PKT · Hermes · Solar Mini 4.5 · feat/forgot-password-change-password-flow · TASK
**Task:** B-46 company logo storage, B-53 office account and mobile navigation, B-63 supplier vault encryption, D-63 credit approval routing, and the coverage matrix row for the new My Account page.
**What / why:** The owner decided the four items on 2026-12-10. Implemented on this branch: a private owner-only company-assets bucket for the invoice logo, an /office/account page with AAL2/TOTP status and password management for owner and manager, a 62rem and below mobile drawer with accessible toggles, the manager credit-extend path that routes beyond-policy requests to the owner approval queue, and pgcrypto AES-256 column encryption behind the vault_api boundary. The hosted project was missing the whole supplier_vault schema, so the vault base migration and the encryption migration were applied there as well.
**Evidence:**
- Files changed: apps/web/app/office/(shell)/account/page.tsx; apps/web/components/account-panel.tsx; apps/web/components/mobile-nav.tsx; apps/web/lib/outbox/drain-expiry.test.ts; supabase/tests/credit-owner-approval.test.ts; docs/coverage/matrix.yaml; this log.
- Credit approval: `pnpm exec vitest run --config supabase/tests/vitest.config.ts supabase/tests/credit-owner-approval.test.ts` -> 2 passed, 2/2, exit 0. The test covers the owner path, the manager within-policy path and the manager beyond-policy route to the owner approval queue.
- Database subset from the operator's list: 11 files, 279 tests passed, 98.52s, exit 0. The new credit-owner-approval file was not in that list, so its 2 tests are counted separately above.
- Typecheck: `pnpm typecheck` exit 0 across supabase/tests, packages/shared, packages/import and apps/web.
- Lint: `pnpm lint` (biome ci) 428 files, 0 errors, 93 warnings, 6 infos, exit 0. The two new files were formatted with biome before this run.
- Build: `pnpm --filter @kiran/web build` exit 0, Next 16.4.6 compiled, /office/account present in the build route list, BUILD_ID written.
- Coverage: `node scripts/coverage/check.mjs` -> rows 120, doc 03 ids 179, routes covered 78, uncovered 0, no-frontend 29, no-evidence 18. The matrix now cites the account page, account panel and mobile drawer in SEC-02.
- Service-role scan: `node scripts/service-role-scan.mjs --bundle apps/web/.next/static` -> 466 files scanned, 0 leaks.
- Hosted Supabase project nwxidylbfeciungrqdkm, via the Supabase connector: the base migration 20261121150000_vault_suppliers and 20261210002000_supplier_vault_encryption returned successful; the logo and credit migrations returned successful. Migration history by name shows all four rows, with versions 20261210083915, 20261210083919, 20261210084122 and 20261210084131. A read-only check after the apply reports 3 tables in supplier_vault and 2 vault_api catalogue functions. The base was absent before this run: the same check reported 0 supplier_vault tables, so the hosted project was not ready for the vault API until this step.
- Activity: `node scripts/activity-log-check.mjs` with the merge-base to origin/main passes after this entry and the matrix patch.
- Not run: Playwright E2E against a live stack, real hosted logins with credentials, and any Vercel deploy. No commit or push was made; the operator reviews the diff.
**Self-verification:** Builder verifies its own work on this branch, per L-0401. This is not an independent audit of the hosted project's application roles or of a real hosted login.
**Next / needs:** Operator to review the diff and decide the commit and any deploy. Back up the supplier_vault.encryption_key row; losing it makes the encrypted rows unreadable. The hosted project now matches the repo schema, but the app must be deployed before the vault API and the account page are reachable by real users.
Security checklist:
[x] RLS enabled and forced; policies and role by table tests present as the suite requires (H-13)
[x] Append-only respected; no update or delete grant in the migrations read (H-06, H-07)
[x] Mutations through SECURITY DEFINER functions with pinned search_path and idempotency as the suite asserts (H-08)
[x] Audit trigger present and hash chain verified by the suite (H-17)
[x] No vault, supplier or cost data outside the vault; leakage tests passed (H-01, H-05)
[x] No secrets or real personal data in the diff; the worktree also carries earlier uncommitted work from the branch (H-02, H-03, H-20)
[x] Governance powers unchanged and no control weakened or skipped (H-15, H-16)
[x] Docs match code; no deviation introduced (H-25)
[x] Tests actually run; real counts and exit codes recorded above (H-23, H-24)