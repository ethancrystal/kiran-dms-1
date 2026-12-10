# 2026-12-10 12:45 PKT · Hermes · Solar Mini 4.5 · feat/forgot-password-change-password-flow · TASK
**Task:** Verification run of the operator's full suite on HEAD 8e7cd45, and a comparison with the attached 2026-12-09 source snapshot.
**What / why:** Run the listed checks and record real results. No code changed. The attached snapshot, dated 2026-12-09, is newer than this checkout and than origin/main (2026-12-04). It holds five migrations and log entries from 2026-12-03 to 2026-12-08 that are in neither. The ten listed database test files are byte-identical between this checkout and the snapshot.
**Evidence:**
- pnpm agent:preflight: PREFLIGHT OK, exit 0, worktree clean.
- pnpm env:check: OK, 4 files, project nwxidylbfeciungrqdkm, exit 0.
- pnpm typecheck: exit 0 across supabase/tests, packages/shared, packages/import and apps/web.
- pnpm lint: biome ci, 419 files, 0 errors, 93 warnings, 6 infos, exit 0.
- node scripts/coverage/check.mjs: 120 rows, 179 doc 03 ids, 77 routes covered, 0 uncovered.
- pnpm -r --if-present test: packages/import 59 passed and 5 expected fail; apps/web 112 passed; exit 0.
- pnpm --filter @kiran/web build: Next 16.4.6 compiled successfully, TypeScript finished in 76s, 30 of 30 static pages, BUILD_ID written. The root package.json has no build script, so the workspace build was used instead of a root build.
- node scripts/service-role-scan.mjs --bundle apps/web/.next/static: 459 files scanned, 0 leaks.
- Database subset: pnpm exec vitest run --config supabase/tests/vitest.config.ts with the ten listed names. The orders name also matched office-orders.test.ts, so 11 files ran. 11 files passed, 279 tests passed, 98.52s, exit 0.
- Branch state: this HEAD 8e7cd45 is dated 2026-12-02 and is an ancestor of origin/main 8cf02b5 (2026-12-04), which has 17 commits after this tip, including the pull request 173 merge. This checkout is behind main, and the suite ran on the older tip.
- pnpm activity:check with the default base origin/main fails on 10 log files that exist in origin/main but not in this older HEAD. With the merge-base, which is this HEAD, it passes: OK, 1 new log entry. That is a stale-base artifact, not a change in this branch.
- Route check from the prompt: /office/account has no page in this checkout or in the snapshot, while /office/settings and /office/people do. /verify/receipt exists here. The salon receipt page at apps/web/app/salon/receipts/[id]/page.tsx exists only in the snapshot.
- Surface check: a local dev server on port 3000 returned HTTP 200 for /, /shop, /verify/receipt, /app, /app/day, /app/route, /app/orders, /salon, /office, /office/settings and /office/orders, all unauthenticated and landing on the login pages. No 5xx. The server was stopped afterwards.
- Not run: supabase/tests/wave4-features.test.ts, which exists in neither this checkout nor the attached snapshot. That list entry is stale and was skipped, not invented.
- Not run: the remaining database files outside the listed ten, Playwright E2E against a live stack, and any hosted migration.
**Self-verification:** Verification with the operator's requested suite on the current checkout. This is not an independent audit of the attached snapshot, whose later migrations are not applied here.
**Next / needs:** Operator to decide which source is current: this 2026-12-02 tip, origin/main at 8cf02b5 (2026-12-04), or the attached 2026-12-09 snapshot. The snapshot's five later migrations and log entries are not merged in this branch.
Security checklist:
[x] RLS enabled and forced; policies and role by table tests present as the suite requires (H-13)
[x] Append-only respected; no update or delete grant in the migrations read (H-06, H-07)
[x] Mutations through SECURITY DEFINER functions with pinned search_path and idempotency as the suite asserts (H-08)
[x] Audit trigger present and hash chain verified by the suite (H-17)
[x] No vault, supplier or cost data outside the vault; leakage tests passed (H-01, H-05)
[x] No secrets or real personal data in the diff; worktree clean and no files added (H-02, H-03, H-20)
[x] Governance powers unchanged and no control weakened or skipped (H-15, H-16)
[x] Docs match code; no deviation introduced (H-25)
[x] Tests actually run; real counts and exit codes recorded above (H-23, H-24)