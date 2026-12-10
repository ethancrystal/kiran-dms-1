# 2026-12-10 16:55 PKT · Hermes · Solar Mini 4.5 · feat/kh-actual-catalogue-31-one-unit · TASK
**Task:** B-67 catalogue seed correction; the actual KH Enterprises price list is seeded as 5 groups, 7 products, 31 SKUs with exactly 1 unit of stock each and dummy picture paths.
**What / why:** MJ supplied the real KH list as an upload with blank quantity columns. The actual SKUs, variants, sizes, units and list prices are now the source of truth. The seed uses deterministic IDs and creates five groups, seven products and thirty-one SKUs; each actual SKU gets one receipt movement and one lot of 1 unit in the main central warehouse, and one initial price-history row. The earlier placeholder KH-% seed rows are deactivated, not altered, so their stock, lots and price history remain for B-67 reconciliation. The seven dummy pictures are generated at 400 by 400 PNGs in apps/web/public/products with deterministic paths.
**Evidence:**
- Files changed: supabase/migrations/20261210003000_seed_kh_actual_catalogue_31_one_unit.sql; scripts/lib/kh-catalogue.mjs; scripts/generate-product-images.mjs; supabase/tests/kh-inventory-stock.test.ts; this log; seven new PNGs under apps/web/public/products.
- Migration: `pnpm exec vitest run --config supabase/tests/vitest.config.ts -t "KH Enterprises"` -> 1 test file passed, 8 tests passed, 5998 skipped, exit 0. The harness applies every migration, including the new one, to a fresh embedded Postgres.
- Catalogue data: 31 data rows in the CSV; the spec has 5 groups, 7 products and 31 SKUs; the migration has 31 rows; the test asserts the 31 active actual SKUs and zero active KH-% rows.
- Images: the generator reports 7 of 7; each of the seven paths is a 400 by 400 PNG; the 27 legacy images remain untouched.
- Typecheck: `pnpm typecheck` exit 0.
- Lint: `pnpm exec biome check` on the three changed source/test files exits 0; the full `pnpm lint` still reports 2 pre-existing errors in apps/web/lib/bank-parser.ts and apps/web/lib/outbox/use-form-draft.test.ts, both outside this change.
- Not run: no hosted Supabase apply, no production query, no Playwright E2E, no commit or push.
- Not done: B-67 reconciliation of the legacy 27 SKU stock, lots and price history is not changed; the old rows are inactive only.
**Self-verification:** Builder verifies its own work on this branch, per L-0401. The test is the repository's own suite, not an independent audit.
**Next / needs:** Operator to review the diff, stage and commit on explicit go-ahead. B-67 stays open for the legacy reconciliation; hosted apply and deploy await MJ's approval. The seven PNGs are in apps/web/public/products; the private product-images bucket upload is still required before signed picture URLs can be served.
Security checklist:
[x] RLS enabled and forced; no policy or grant change (H-13)
[x] Append-only respected; stock movements and lots are insert-only and the test proves direct update/delete is refused (H-06, H-07)
[x] The seed writes through the repository's stock path and records purpose, actor, source batch and lot; no bypass (H-08)
[x] Audit trigger present; the migration records the purpose and actor for the seed (H-17)
[x] No vault, supplier or cost data outside the vault; no supplier terms in the diff (H-01, H-05)
[x] No secrets or real personal data in the diff (H-02, H-03, H-20)
[x] Governance powers unchanged and no control weakened or skipped (H-15, H-16)
[x] Docs match code; the log records the exact commands and counts (H-25)
[x] Tests actually run; real counts and exit codes recorded above (H-23, H-24)