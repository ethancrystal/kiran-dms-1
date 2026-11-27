# 2026-11-28 02:08 PKT · AutoClaw · claude-sonnet-4.5 · fix/outbox-tried-assertion · TASK

**Task:** Align the environment files to the single-Supabase-project architecture and add enforcement. Areas: `scripts/env-check.mjs` (new), `package.json` (script), `.env.example`, `apps/web/.env.example`, `.env.local` (local, git-ignored), `docs/decisions/2026-11-28-supabase-single-project-env.md`, this entry. No migration, schema, policy or application code changed.

**What / why:** Two hosted Supabase projects were wired into the workspace. `apps/web/.env.local` and the first block of the root `.env.local` pointed at `nwxidylbfeciungrqdkm` (the app's database per `docs/deploy/railway-kiran-dms.md` §6 and MJ's 2026-11-25 ruling recorded in `docs/reports/2026-11-26-blocker-review.md` #149). A second block in the root `.env.local` pointed at `mbtrgtacikkqfyffbgbb`, documented there as the MCP project-1 target. Because dotenv keeps the last value, any script loading the root file silently targeted the MCP project while the Next app targeted the canonical one. The root `.env.example` also still advertised split-surface projects (`NEXT_PUBLIC_FIELD_SUPABASE_URL`, `NEXT_PUBLIC_OFFICE_SUPABASE_URL`) that were parked on 2026-11-22.

Fixes: (1) root `.env.local` deduplicated to the canonical block, original preserved as `.env.local.bak-2026-11-28`; (2) `scripts/env-check.mjs` + `pnpm env:check` fail on duplicate keys (R1), any non-canonical ref with the reason it is refused (R2), files disagreeing (R3), and `DATABASE_URL`/pooler resolving a different database than the app (R4); (3) both `.env.example` files rewritten to the one-project shape; (4) decision record added. Data mapping is by schema (`public`, `control`, `supplier_vault`, `vault_api`, `app`) inside the one project, not by project per surface.

**Evidence:**
- Probe (read-only, keys never printed): both projects answered `42501` on `GET /rest/v1/salon` with the publishable key — schema present in both, RLS denying anon as designed. Service-key counts: `salon` 0, `sales_order` 0, `rep_day` 0, `visit` 0, `invoice` 0 on both projects, so no data was moved away from the canonical project by this change.
- `pnpm env:check` before the fix would have failed: the root env named two projects. After dedupe: `env:check — OK (4 file(s), one project: nwxidylbfeciungrqdkm).`
- Negative test (temporary extra line in the local env, then reverted): exit 1 with `R2 .env.local:11 NEXT_PUBLIC_FIELD_SUPABASE_URL points at mbtrgtacikkqfyffbgbb ... — MCP project-1 target ... not an app database` and `R3 environment files disagree about the project`.
- Root `.env.local` went from 18 lines (two project blocks) to 9 (one); `DATABASE_URL` now resolves `db.nwxidylbfeciungrqdkm.supabase.co`.

Security checklist (tick honestly): no RLS/policy/grant/trigger touched; no secrets committed (env files are git-ignored; the example files carry placeholders only); no production action — the retired project is left untouched in the dashboard (cleanup is MJ's). No test suite was weakened or skipped.

**Not run:** `pnpm db:test`, `pnpm typecheck` (no TypeScript or SQL changed), Playwright (no UI change). `pnpm lint` run over the changed files only.

**Next / needs:** Wire `pnpm env:check` into preflight if MJ wants it to block work (not done here — it would need env files present, so CI without secrets must skip). Dashboard-side deletion of `mbtrgtacikkqfyffbgbb` is MJ's decision and action.

**Self-verification:** I ran `pnpm env:check` (clean pass), the negative test above (exit 1 with the two findings, then reverted), `pnpm activity:check`, and read the diff of every changed file. Merge remains MJ-only.

**Continuation (same session):** the first activity:check run failed on two main-side log entries absent from this branch (2026-11-19-claude-p1-09-outbox-wiring.md, 2026-11-26-p1-09-visit-wiring.md) because the branch was 7 commits behind origin/main. origin/main was merged into the branch (clean, no conflicts) and activity:check now passes. The merge also brought PR 162's apps/web/lib/outbox/actions.ts into the branch; the env-alignment commit does not touch it.
