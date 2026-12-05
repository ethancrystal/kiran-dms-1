# 2026-12-04 12:56 PKT · AutoClaw · model not recorded · chore/production-migrations-2026-12-04 · TASK

**Task:** Apply the pending Kiran DMS migrations to the production Supabase project, at MJ's explicit instruction, using the production database URL he supplied.

**What / why:** After the workspace was wiped and the repository re-cloned (`e73d924`, branch `main`), MJ instructed: delete everything, clone fresh, then apply the migrations to production, and supplied both the direct and the session-pooler connection URLs for `nwxidylbfeciungrqdkm`. The sanctioned route in `docs/deploy/supabase-production-migrations.md` (manual `production-migrations.yml` dispatch, one migration per run behind the `production` GitHub Environment) could not be used: the ledger holds 14 rows against 90 local files, so the gate — which refuses unless exactly one migration is pending — fails closed by design. MJ's instruction is the top-ranked authority in `docs/ACTIVITY.md` §1; this entry records the deviation from the H-19 default route, not a licence to repeat it casually.

**What was actually applied (29 migrations, ledger 14 → 43):**

- Applied above the `20261122120000` waterline, one transaction per file, `lock_timeout=15s`, `statement_timeout=300s`, stopping at the first error, with a `supabase_migrations.schema_migrations` row written in the same transaction as each file.
- `20261127100000_order_invoiced_enum` … `20261204003000_fix_office_order_builder_call`.
- Two seed migrations wrote real catalogue data: `20261130093000_seed_kh_enterprises_stock`, `20261201010000_seed_27_products_10_units`.

**Deviation recorded (one):** `20261201010000_seed_27_products_10_units.sql` used `on conflict (bucket_id, name) do nothing` against `storage.objects`. This project runs the versioned-objects storage schema: uniqueness there is `idx_objects_current_version (bucket_id, name) WHERE archived_at IS NULL`, `idx_objects_null_version … WHERE NOT is_versioned`, and `objects_bucket_id_name_version_key (bucket_id, name, version)` — all partial or three-column, so no arbiter can be inferred and the statement raised `42P10`. `storage.objects` is owned by `supabase_storage_admin`, so `postgres` cannot add an index (42501). The statement was applied as target-less `on conflict do nothing` (equivalent for a seed; the table was empty), and the repository file is patched to match with an explanatory comment so a fresh clone and `pnpm db:test` reproduce the applied result.

**Evidence:** commands and real results follow.

- `git clone https://github.com/ethancrystal/kiran-dms.git` → `main` at `e73d924`, clean worktree.
- `pnpm install --frozen-lockfile` → `Done in 38.4s using pnpm v10.33.4`.
- `pnpm typecheck` → exit 0 (3 workspace projects, `apps/web`, `packages/shared`, `packages/import`).
- `pnpm lint` → exit 0 with 93 warnings and 6 infos, 421 files checked; no format or lint errors.
- `pnpm agent:preflight` → BLOCKED on `main` ("Switch to an authorized feature branch before making changes"), which is why this work is surfaced on a branch and not committed to `main`.
- `pnpm activity:check` → FAILED: "`docs/log/archive.md` is new but the base holds no log to compare it with; refusing to pass (fails closed)". A fresh clone has no comparison base; this is pre-existing and unrelated to this entry.
- `pnpm db:test` → did not complete inside 15 minutes and produced no output in this WSL/UNC environment; no green full-suite evidence exists for this work, so the migration set is applied but not test-verified.
- Read-only ledger read before any write: 14 rows, latest `20261122120000`, two migrations recorded under shifted versions (`20261119062940` = `20261111020000_order_steps_reminders`, `20261119062947` = `20261111010000_storefront_catalogue`), one remote-only `enable_pg_cron`.
- Dry run of all 29 pending files in rolled-back transactions: 22 clean; the 7 failures were chain artifacts (`stock_return`, `bank_statement_line`, `control.notification_queue`, `control.order_action_token`, `app.office_find_reconciliation_candidates` absent because their creating migrations had been rolled back) plus the enum-use-in-same-transaction limitation that sequential per-file commits resolve.
- Apply run 1: 24 applied, stopped at `20261201010000` with `42P10`. Apply run 2 (after the storage fix): 5 applied, `ALL_CLEAN`, ledger 43.
- Idempotency re-run: `applied_now=0 ledger_rows=43 ALL_CLEAN`.
- Post-state verification on production: `order_status` = `draft,confirmed,partially_delivered,delivered,closed,cancelled,invoiced`; `public.stock_return`, `public.bank_statement_line`, `control.notification_queue`, `control.order_action_token` and `app.office_find_reconciliation_candidates(uuid)` all resolve; `sales_order.invoiced_at` present (1), `invoice.issue_client_id` present (1); rows: `product` 34 → 61, `sku` 58 → 77, `product_group` 6, `storage.objects` 27; 370 `SECURITY DEFINER` functions in `app`.
- No business rows were read. No statement was run against staging. The session-pooler URL was used; credentials were held in an environment variable only, never written to a file or committed.

**Next / needs:**

1. **Rotate the `postgres` password for `nwxidylbfeciungrqdkm`** — it was pasted in plain text in chat and should be treated as exposed.
2. **46 migrations below the `20261122120000` waterline remain unrecorded by name** (foundation, inventory, salons, visits, routes, orders, deliveries, payments, commission, and `20261121150000_vault_suppliers`). Their objects exist in production, so they must not be re-applied; the ledger still does not explain them, and `supabase db push` from a fresh clone will therefore still refuse. Ledger repair is an owner decision, and `20261121150000_vault_suppliers` stays blocked on B-63.
3. **No green full migration/RLS suite** backs this apply; `pnpm db:test` needs a working local stack before this can be called VERIFIED.
4. Run the app against the migrated database (rep PWA, office console, salon page) to confirm the newly applied office order-issuance and reconciliation paths behave as intended.

Security checklist (tick honestly):
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20) — the credential was supplied by MJ in chat and used from an environment variable; it is not in any file or commit.
[ ] RLS enabled+forced; policies + role×table tests added/updated (H-13) — migrations applied as written; no new RLS test run in this session.
[ ] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) — unchanged by this work, but also not re-tested here.
[ ] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) — applied definitions not re-audited beyond the reviewed migration text.
[ ] Audit trigger present; hash chain verifies (H-17) — not re-verified after apply.
[ ] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) — `20261121150000_vault_suppliers` deliberately not applied.
[ ] No control weakened, skipped or "temporarily" disabled (H-16) — **deviation:** the production write did not go through the protected CI workflow, on MJ's explicit instruction; recorded here.
[ ] Governance powers still owner-only + AAL2 (H-15) — not re-tested.
[ ] Docs match code; deviations logged (H-25) — this entry records the deviation and the seed fix.
[ ] Tests actually run; real results recorded (H-23, H-24) — typecheck, lint and the gate unit tests ran; the full migration/RLS suite did not complete.
