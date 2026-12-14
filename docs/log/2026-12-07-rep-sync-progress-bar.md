# 2026-12-07 03:30 PKT · CodingEngine · gemini · rep-sync-progress-bar · TASK
**Task:** P1-09 (NFR-01, NFR-02; add visual progress bar to Syncing indicator in Rep PWA layout and audit forward-only SQL migrations)

**What / why:**
1. Exposed per-item drain progress (`DrainProgress` with `completed`, `total`, `currentLabel`) from `drain()` in `apps/web/lib/outbox/drain.ts` without breaking existing `DrainDeps` callers.
2. Extended `SyncState` in `apps/web/lib/outbox/index.ts` with `syncing` and `progress`, notifying subscribers when a sync pass starts, as each queued item advances, and when the pass completes or pauses on transient/auth failures.
3. Added pure presentation model `buildSyncIndicatorView` in `apps/web/lib/outbox/sync-indicator.ts` and updated `apps/web/components/OfflineIndicator.tsx` (mounted in `apps/web/app/app/layout.tsx`) to render an accessible `role="progressbar"` track (`data-testid="sync-progress-bar"`) showing determinate transfer progress, an active compositor-only sweep indicator during slow/weak requests, clear weak-connection retry messaging, and reduced-motion fallbacks in `apps/web/app/globals.css`, while preserving existing offline E2E assertions.
4. Synced `apps/web/app/app/outbox/page.tsx` Send now state with live `state.syncing`.
5. Audited all 93 SQL files in `supabase/migrations/` and historical apply logs for the user's Supabase migration check (live remote query unavailable in container).

**Evidence:**
- `npm --workspace=@kiran/web run test`: passed (20 test files, 140 tests passed, including `lib/outbox/drain.test.ts` 5/5 and `lib/outbox/sync-indicator.test.ts` 6/6).
- `npm run typecheck`: passed (exit 0 across all workspaces and `supabase/tests`).
- `npm run lint`: passed (`biome ci` checked 428 files, 0 errors).
- `npm run build`: passed (Next.js 16.5.0 webpack + Serwist service worker).
- `node scripts/service-role-scan.mjs --bundle apps/web/.next/static`: passed (442 files scanned, 0 leaks).
- `node scripts/coverage/check.mjs`: passed (120 rows, 179 doc 03 ids, 77 routes covered, 0 uncovered).

**Rules touched:** H-18, H-19, H-20, H-23, H-24, H-25.

**Next / needs:** Query `supabase_migrations.schema_migrations` on target Supabase project before applying pending forward-only migrations and run Playwright E2E in CI / full stack.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13) (n/a, client UI/outbox only; no table or SQL changed)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) (n/a)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) (preserved; outbox continues routing writes through app.* RPCs)
[x] Audit trigger present; hash chain verifies (H-17) (n/a)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) (n/a)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15) (n/a)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
[x] Docs match code; deviations logged (H-25)
[x] Tests actually run; real results recorded (H-23, H-24)