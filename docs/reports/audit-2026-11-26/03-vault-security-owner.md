# 分析师 — run 87e15de2 participant 2

A) P1-05 vault
- `supabase/migrations/20261121150000_vault_suppliers.sql`: `supplier_vault.supplier` (plaintext identity), `vault_access_log`; `vault_api.supplier_list`, `supplier_upsert`, `supplier_grant_set`, EXECUTE to authenticated only.
- Screen `apps/web/app/office/(shell)/vault/suppliers/page.tsx`; tests `supabase/tests/vault-suppliers.test.ts`.
- B-63 open: no `*_enc`/pgsodium (doc 07 line 23, §5.3), so dumps show plaintext. Board says NOT STARTED, but these files are here.

B) P1-12
- `docs/runbooks/launch-security-acceptance.md`: met 06.10.1–3, 07.5.1; partial 06.10.4–5, .8, 07.5.2/.6; blocked 06.10.6 (P1-08), .7, 07.5.3–5.
- Backup: only `scripts/backup/manifest.mjs`+`manifest.test.mjs` (9 tests); no dump/restore/rehearse, `backup.yml`, drill runbook or `pg_dump`; never run (no log, no `.zwork`).

C) Owner-only
- `docs/runbooks/owner-bootstrap.md`: dashboard schemas, providers, TOTP, SMTP, URLs; Railway env; Auth→Users owner+manager; `app.bootstrap_owner`; TOTP/password recovery; keys, data, gates (`docs/ACTIVITY.md` §10).
- `docs/runbooks/pilot-crimson-salon.md`: name staging, create salon, approve `apply-kiran-fresh`, catalogue/prices, accept pilot.
- Repo proves `bootstrap_owner` one-shot (`foundation.test.ts:150`), env names (`apps/web/lib/env.ts`); toggles, users/TOTP, Railway, drill are dashboard-only.
- Defect: step 1 omits `storefront` (config.toml:13).