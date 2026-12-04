# 2026-12-04 13:29 PKT · Copilot · Auto · ethancrystal-catalogue-seed-corrections · TASK
**Task:** — (catalogue seed correction; goods-in quantity confirmation and product-image paths)
**What / why:** Preserve the production-recorded seed migration and append-only stock and price history while correcting safe repository behavior. Goods-in now defaults to 10 but requires explicit confirmation of actual quantities, and edits invalidate confirmation. Product images are shown only through successful signed Storage URLs. A forward-only migration clears only deterministic seed image paths; it does not change Storage records. B-67 was added to the ACTIVITY blocker board because existing stock, price-history, and Storage records cannot be safely reconciled without an owner decision.
**Evidence:**
- Branch `ethancrystal-catalogue-seed-corrections`, base `e73d924561527ba1a85336f6f752e5f9050973da`, implementation commit `4999731bc0a106799486acff772f30eb1b2a8440`.
- `pnpm agent:preflight`: passed before implementation and after the repository changes.
- `pnpm -C apps/web exec vitest run lib/product-images.test.ts`: 1 file passed, 4 tests passed. The first run exposed the missing Vitest `@` alias; `apps/web/vitest.config.ts` now matches the application alias and the rerun passed.
- Database test command:
```text
pnpm db:test -- -t "KH Enterprises Catalogue & Inventory Stock Verification"
```
  Result: 1 file passed, 8 tests passed, 5996 skipped.
- `pnpm typecheck`: passed for Supabase tests and all workspace packages.
- `pnpm lint`: passed, 422 files checked, no fixes applied. `pnpm exec biome check` on the six changed TypeScript files also passed; it reported four existing warnings in `apps/web/e2e-stack/office.spec.ts`.
- `pnpm exec node scripts/activity-log-check.mjs origin/main HEAD`: passed for the committed revision, 2 new log entries and 10 changed files. `pnpm activity:check` on the dirty worktree fails because the pre-existing mode-only change to `docs/log/2026-11-24-frontend-robustness-audit.md` appears to modify a merged log; that unrelated change was preserved.
- E2E stack test not run: Docker was unavailable and no local Supabase listeners were present on ports 54321 through 54324. The changed browser journey is typechecked but not runtime-verified.
- No production access, query, migration, or deployment was performed. The applied migration `20261201010000_seed_27_products_10_units.sql` and existing stock, price-history, and Storage records were not changed.
**Next / needs:** Run the goods-in browser journey against the real local stack when available. MJ must resolve B-67 before any correction to existing stock movements, price history, or Storage records. No PR was opened.

Security checklist:
[ ] RLS enabled and forced; policies and role tests (n/a: no table or policy changes)
[x] Append-only respected; no historical stock or price rows changed
[ ] Mutations via SECURITY DEFINER function, pinned search_path, and idempotent (n/a: no money or stock mutation added)
[ ] Audit trigger present and hash chain verifies (not separately verified in this task)
[x] No vault, supplier, or cost data outside vault
[x] No secrets, real personal data, or real supplier data in the diff
[x] Governance powers remain unchanged
[x] No control weakened or skipped
[x] Docs match code; blocker recorded
[x] Tests run and results recorded; E2E limitation stated
