# 2026-11-25 22:06 PKT · AutoClaw · Claude · branch feat/p1-05-vault-foundation · CORRECTION
**Task:** P1-05 vault foundation. Re-verification of the §7.2 check written independently by re-verifier-2 (`supabase/tests/reverify2-attacks.test.ts`), which failed against a correct state once the vault existed. Scoped to that one check; no other §7 item touched.

**What / why:** the old form of §7.2 asserted `select count(*) from pg_proc where pronamespace = 'vault_api'` equals 0, under the title "vault_api has no functions". That was accurate while `vault_api` was an empty container created by the foundation; migration 20261121150000 creates three functions in it, so the assertion now fails on a state the design intends (`expected 3 to be +0`, CI job 139355327300). The invariant worth proving is the set and its gate, not emptiness, so the check now asserts: exactly `supplier_grant_set`, `supplier_list`, `supplier_upsert`; `anon` and `service_role` hold no EXECUTE on any of them and `authenticated` holds EXECUTE on all three; each function body calls a gate (`app.has_vault_grant` or `app.assert_owner`); `supplier_vault` still has no USAGE for anon, authenticated or service_role; and the grant matrix is unchanged (grant true only for the granted manager and owner, at AAL2).

**What this check does not prove, stated so it is not over-read:** the gate assertion is a text match on the function body, so a comment naming the gate would satisfy it. The call-level proof is `function-gates.test.ts`, which reads the catalog for a real call and now expects `vault_api` alongside `app` and `storefront`. Refusal behaviour for the three functions is proved by `vault-suppliers.test.ts` and `verifier-attacks.test.ts`, not here.

**Evidence:**
- The failure it corrects: CI job 139355327300 (head a343749), annotation `AssertionError: expected 3 to be +0` at reverify2-attacks.test.ts:239.
- The corrected check, run against the embedded Postgres with every migration applied: `pnpm db:test -- -t "§7.2 vault: no app role" --reporter=verbose` gives one passing test, "§7.2 vault: no app role can use supplier_vault; vault_api exposes only the three gated vault RPCs; only granted AAL2 office has the grant", 175ms.
- `pnpm exec tsc -p supabase/tests/tsconfig.json --noEmit`: exit 0.
- Not run: the office Playwright job (CI only on this host) and the full db suite.

**Next / needs:** MJ asked for this as a logged re-verification rather than a quiet edit; if a fresh independent verifier is preferred, the right move is to revert this file's change and hand §7.2 to them, and this entry records exactly what was rewritten so that is possible.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies and role x table tests added/updated (H-13) - unchanged; supplier_vault USAGE still asserted false for all three app roles
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) - unchanged; this entry touches no table privilege
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) - the three functions are SECURITY DEFINER with search_path = ''; the check does not weaken them
[x] Audit trigger present; hash chain verifies (H-17) - unchanged
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) - no fixture data added; the check only reads the catalog
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20) - function names and catalog queries only
[x] Governance powers still owner-only + AAL2 (H-15) - the grant matrix assertion is unchanged and still pins owner and granted manager at AAL2
[x] No control weakened, skipped or temporarily disabled (H-16) - the check moves from "nothing exists" to "exactly these three, gated, authenticated only"; it is not relaxed
[x] Docs match code; deviations logged (H-25) - the runbook citations to the verifier-attacks title are corrected in the closure entry, and the finding about refusals not being logged is recorded, not hidden
[x] Tests actually run; real results recorded (H-23, H-24) - the commands and their real output above, with the browser suite listed as not run
