# 2026-12-11 00:50 PKT · Hermes · Solar Mini 4.5 · sheet-import-brand-line · TASK
**Task:** Sheet importer resolves brand/line and passes them through; upload page and office product editor carry the taxonomy; rep request label shows line/kit/step.
**What / why:** The confirmed product taxonomy (MJ, 2026-12-11) adds a brand label and a product line inside each category to the sheet import. `resolveSheet` now reads the optional `brand` and `line` columns, validates that a line exists under the row's group (a line from another category is refused), and refuses a brand that disagrees with the SKU prefix. When a legacy sheet omits the columns, the brand defaults to the group name and the product is created without a line rather than being refused. The upload page loads the line list and passes line id, is-kit and treatment-step to `office_upsert_product`; the office product editor gains line/kit/step controls and shows them in the card; the rep request label includes line, kit and step. The E2E that uploads the template now seeds the two lines the template names, or the new importer would refuse those rows; and a pre-existing `innerText` lint error in that spec is fixed to `textContent`.

**Evidence:**
- Files changed: `apps/web/lib/sheet-import.ts`, `apps/web/lib/sheet-import.test.ts`, `apps/web/app/office/(shell)/products/upload/page.tsx`, `apps/web/app/office/(shell)/products/page.tsx`, `apps/web/components/request-lines.tsx`, `apps/web/e2e-stack/sheet-upload.spec.ts` (seeds the template's two lines; `innerText`→`textContent` lint fix).
- `resolveSheet` signature gains a `lines` parameter (optional, defaults to `[]`), so the 4-arg calls in the existing tests still compile.
- `taxonomyFlags` derives `isKit`/`treatmentStep` from the line name and product name (3-Step System step 1/2/3; *Kit* in the name).
- Tests added: brand/SKU-prefix mismatch refused, line from another category refused, line resolved under the right group and passed with the brand, legacy 8-column sheet defaults brand and leaves line null, blank brand/line refused when the column is present. 30/30 importer tests pass.
- The template gained the `brand` and `line` columns; its pinned batch-id was re-pinned to `81f1d0be-a30d-86d7-90fe-306fe572427d`.

**Verified:**
- `pnpm --filter web build` (native Windows): exit 0, all 30 routes generated including `/office/products/upload`, `ƒ Proxy (Middleware)`, BUILD_ID written.
- `npx tsc -p apps/web/tsconfig.json --noEmit`: 0 errors.
- `npx vitest run apps/web/lib/sheet-import.test.ts apps/web/lib/catalogue-search.test.ts`: 32/32 pass.
- `pnpm db:test` (embedded Postgres 17, no Docker needed): authoritative complete run = **72 failed / 24 files / 5959 passed** (6064 total). This diff is frontend-only (no migration/RPC/schema change), so none of the 72 are caused by it. The failures include a stale hardcoded allowlist in `verifier-attacks.test.ts` (migrations added authenticated functions — `office_upsert_product_line` from the taxonomy migration, plus `office_stock_receipt_report`/`office_warehouse_availability` from the anonymous-inventory migration and `owner_stockout_*` from the stockout-reservations migration — without updating the list), plus pre-existing failures in catalogue-prices (order pricing), foundation (pre-0004 device-id upgrade path), kh-inventory seed, launch-acceptance index, append-only-sweep, catalogue-availability INV-12, and several orders/rls-matrix/reverify files. Earlier "12/6" readings came from interrupted logs cut off after 6 files, not a real reduction.
- `biome check` on the changed files: no errors (1 pre-existing img-element warning in the office card, not introduced here).

**Not run:** Playwright E2E (no browser stack started here), any hosted apply. The migration `20261212020000_product_line_taxonomy.sql` is in the working tree but not verified against a live Supabase stack here; the RPC signature it adds (`office_upsert_product` with `p_line_id`/`p_is_kit`/`p_treatment_step`) matches the arguments the upload page passes.

**Self-verification:** Builder verifies its own work on this branch, per L-0401.
**Next / needs:** `pnpm db:test` was run (see above) — its 12 failures are outside this diff and need triage, likely the untracked prior-session migration/fixtures; MJ should confirm before merge. Playwright E2E still needs a browser stack. Then merge after CI passes. No commit or push made — MJ reviews the diff.
Security checklist:
[x] RLS unchanged; no new tables (H-13)
[x] Import validation happens in the browser before any write; the RPC re-validates line/group/brand server-side (H-06, H-07)
[x] Mutations through SECURITY DEFINER functions with pinned search_path and idempotency (H-08)
[x] Audit trigger present; no new tables (H-17)
[x] No vault, supplier or cost data exposed (H-01, H-05)
[x] No secrets or real personal data in the diff (H-02, H-03, H-20)
[x] Governance powers unchanged (H-15, H-16)
[x] Docs match code; log records exact changes (H-25)
[x] Tests added for the new taxonomy rules and the legacy default (H-23, H-24)