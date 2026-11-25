# 2026-11-25 19:10 PKT · AutoClaw Agent · kiran-dms · feat/p1-05-vault-foundation · TASK

**Task:** clear the red `typecheck + service-role scan` job on PR #137 (P1-05 vault foundation), which failed with `TS2305: Module '"@/lib/rpc"' has no exported member 'vaultRpc'`.

**What / why:** the branch's earlier merge of `main` resolved `apps/web/lib/rpc.ts` in favour of main's copy. Main had renamed the storefront helper to `storefrontRpc` (B-62), and the merge dropped the branch's own `vaultRpc` wrapper that calls the `vault_api` schema. The vault suppliers page still imported and used it, so `tsc` failed and with it typecheck, both e2e jobs (the app could not build) and the docker smoke run on that head. The helper is restored verbatim from the pre-merge version (`a78ca67:apps/web/lib/rpc.ts`), next to `storefrontRpc`, with the same schema targeting and refusal message.

**Evidence:**

- Failing job read at the pull request head `6ff525d`: `apps/web typecheck: app/office/(shell)/vault/suppliers/page.tsx(4,31): error TS2305: Module '"@/lib/rpc"' has no exported member 'vaultRpc'.` (`gh run view --job 138748122785 --log-failed`)
- Confirmed by diff: `git show 6ff525d:apps/web/lib/rpc.ts` exports `rpc`, `storefrontRpc`, `rows`, `db`, `mySession` and no `vaultRpc`; `a78ca67:apps/web/lib/rpc.ts` did export it.
- After the edit, on this head: `pnpm install --frozen-lockfile` then `pnpm typecheck` → `packages/shared Done`, `packages/import Done`, `apps/web typecheck: Done`, exit 0.

**Not run here:** the RLS/invariant suite and the stack e2e jobs; this change touches one browser helper and no SQL. CI is the authority for both after the push.

**Security checklist:**
- [x] RLS/policies unchanged (H-13) — no migration touched
- [x] Append-only respected (H-06, H-07)
- [x] No mutation path touched (H-08): the helper already existed and is unchanged in behaviour; it calls the same grant- and AAL2-checked `vault_api` functions
- [x] Audit trigger/hash chain untouched (H-17)
- [x] No vault/supplier/cost data in the diff (H-01, H-05)
- [x] No secrets or real personal data in the diff (H-02, H-03, H-20)
- [x] Governance powers unchanged (H-15)
- [x] No control weakened or skipped (H-16)
- [x] Docs match code; deviations logged (H-25)
- [x] Evidence recorded from real commands (H-23, H-24)

**Next / needs:** CI re-run on the pushed head. PR #137 stays a snapshot awaiting MJ's encryption decision (B-63); this only removes the red check, it does not decide anything.
