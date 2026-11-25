# 2026-11-25 21:41 PKT · AutoClaw · Claude · branch feat/p1-05-vault-foundation · TASK
**Task:** P1-05 vault foundation, follow-up inside the open pull request 137: the two relations the migration 20261121150000 creates were absent from the RLS matrix, so the database job failed its coverage assertion (areas: supabase/tests/rls-matrix.test.ts, docs/log).

**What / why:** `reverify` aside, pull request 137's first database failure was `rls-matrix.test.ts > every table, view, materialized view and foreign table in our five schemas is covered by the matrix`: `supplier_vault.supplier` and `supplier_vault.vault_access_log` exist in the schema but had no row in MATRIX (expected 82, received 84). Both are unreachable by design: migration 20261024223304 revokes the `supplier_vault` schema from anon, authenticated and service_role, and migration 20261121150000 enables and forces RLS on both tables with no policy written, so every persona is denied reads and direct INSERT, UPDATE and DELETE. The two rows are therefore written in the existing all-denied form (`Object.fromEntries(Object.keys(P).map(...))`), with a comment naming the revoke and the RLS default, plus `writeCol` set to a real column (`name`, `action`) so the UPDATE probe reaches the privilege check rather than a missing-column error.

**Evidence:**
- The failure, before the change: CI job 139272883003, `expected [ …(84) ] to deeply equal [ …(82) ]`, the diff naming `supplier_vault.supplier` and `supplier_vault.vault_access_log`; the same run failed three further tests (function-gates schema list, reverify2 §7.2, launch-acceptance index), none of them touched here.
- `pnpm db:test -- -t "every table, view, materialized view and foreign table"`: 1 passed, 4926 skipped; the coverage assertion now passes against the embedded Postgres with every migration applied.
- `pnpm db:test -- -t "supplier_vault."`: 85 passed, 1 failed; all 80 new role assertions for the two tables pass (10 personas × SELECT, INSERT, UPDATE, DELETE) and the single failure is `reverify2-attacks.test.ts §7.2` ("vault_api has no functions": expected 0, received 3), which is the branch's own known gap and not produced by these rows.
- `pnpm exec biome check supabase/tests/rls-matrix.test.ts`: checked 1 file, no fixes. `pnpm exec tsc -p supabase/tests/tsconfig.json --noEmit`: exit 0.
- Not run: the full `pnpm db:test` (about 7 minutes) and the office Playwright job; no hosted or production database was contacted, no migration was applied anywhere but the throwaway embedded Postgres.

**Next / needs:** the remaining three database failures on this branch are untouched and still need a decision: `function-gates.test.ts` wants `vault_api` added to the callable-schema list, `reverify2-attacks.test.ts §7.2` still asserts that `vault_api` holds no functions, and `launch-acceptance.test.ts` matches criterion 06.10.4 against a test title that has changed. The Playwright job also still fails because `apps/web/lib/office-nav.ts` adds the grant-only `Classified` group while `apps/web/e2e-stack/rep-detail-documents.spec.ts:226` expects exactly six summaries; the sidebar expectation needs the new group and a no-grant case before that job can pass.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies and role x table tests added/updated (H-13) - the two new rows assert 42501 for all ten personas on SELECT, INSERT, UPDATE and DELETE
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) - asserted for supplier_vault.vault_access_log by the matrix write probes
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) - n/a, this change touches a test file only
[x] Audit trigger present; hash chain verifies (H-17) - n/a, no database object changed
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) - no fixture data added; the rows assert the compartment stays closed
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20) - two table names and two existing column names only
[x] Governance powers still owner-only + AAL2 (H-15) - n/a, no grant logic touched
[x] No control weakened, skipped or temporarily disabled (H-16) - the matrix gains rows, no expectation relaxed
[x] Docs match code; deviations logged (H-25) - the matrix now matches the schema the migration creates
[x] Tests actually run; real results recorded (H-23, H-24) - the two commands and their real output above, with the full suite listed as not run
