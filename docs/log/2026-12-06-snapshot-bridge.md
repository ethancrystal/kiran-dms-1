# 2026-12-06 02:50 PKT · Grok Bot Leader · executor · feat/snapshot-bridge-2026-12-05 · TASK
**Task:** Compare MJ's AI Studio snapshot zip of Kiran DMS with origin/main (8cf02b5) and port what the snapshot has that main lacks, without reverting newer main work.

**What / why:**
1. The snapshot has no .git. It is a Google AI Studio export (metadata.json, .aistudio/) converted to npm workspaces. Its tree matches main's ca62330 (PR 178 merge, 2026-12-03) closest, plus three AI Studio sessions dated 2026-12-04 to 2026-12-05 (clickable logo, npm CI conversion with a Karachi timezone migration, and an audit-docs pass).
2. Ported in small commits: clickable home logo (158b1b4); Supabase-not-configured office guard (3b929a4); credit-notes and returns pickers read RLS tables instead of three app.office_list_* RPCs that no migration defines (06de69b); auth callback origin from NEXT_PUBLIC_APP_URL (f2162df); reminders cron returns 503 on DB connect failure (6e4d23c); Karachi-timezone cycle estimate migration, renumbered from 20261204000000 to 20261205210000 so it sorts after main and the in-flight 20261205194500 and 20261205200000 files (061f606); fail-closed dependency audit with npm v2 parsing and two tests (ce0dc2c); embedded Postgres createPostgresUser when run as root (e384024).
3. Not ported: the npm conversion (package.json, apps/web/package.json, ci.yml, playwright configs, e2e-stack-run.mjs, package-lock.json, deletion of pnpm-lock.yaml and pnpm-workspace.yaml), because the repo is pnpm. The edit to the merged migration 20261203090000 is superseded on main by 20261204003000. Also not ported: the edit to the merged 2026-12-03 log, the snapshot's older supabase/tests/vitest.config.ts (it drops the ByName sequencer), the loosened route-cycle-engine assertion, the deletions of visits.test.ts, Dockerfile, apps/web/.env.example and a log file, the AI Studio iframe CSP relaxation and output: standalone in next.config.ts, redundant .gitignore patterns, and AI Studio artifacts. The snapshot's page-title entries for /forgot-password and /change-password were dropped because this repo's H-20 secret heuristic (activity-log-check) flags a long value under a key containing "password"; the check was not changed. docs/audit/*.md (4 files) and the .env.example rewrite need MJ's decision; see /workspace/kiran-dms-handoff/snapshot-gap-2026-12-05.md.
4. Nothing was pushed to main, merged, deployed or applied to any Supabase project. The migration needs MJ's own words and a backup before it goes to production.

**Evidence:**
- pnpm install --frozen-lockfile: passed.
- pnpm typecheck: exit 0 (supabase/tests, shared, import, web).
- pnpm lint (biome ci): exit 0, 423 files, 93 warnings, 6 infos, 0 errors.
- pnpm -r --if-present test: apps/web 17 files / 116 passed; packages/import 4 files / 59 passed, 5 expected fail.
- pnpm -C apps/web build: exit 0.
- pnpm db:test (embedded Postgres, all migrations incl. 20261205210000): 85 files passed; 5,990 passed, 6 expected fail, 10 todo.
- Not run: Playwright browser suites (ux-basics logo test and e2e-stack); CI will run them.

**Next / needs:** Code Reviewer review of the branch. MJ to decide on docs/audit/*.md, the .env.example rewrite, and whether the AI Studio CSP relaxation is wanted at all. The 20261205210000 migration goes to production only on MJ's own words after a backup.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13) (no table added; new reads use existing salon/stock_location/sku/area/product select policies)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) (migration keeps SECURITY DEFINER and search_path = '')
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16) (CSP framing relaxation deliberately not ported)
[x] Docs match code; deviations logged (H-25)
[x] Tests actually run; real results recorded (H-23, H-24)
