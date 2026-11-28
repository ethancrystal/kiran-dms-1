# Preserved local files — 2026-11-26

Canonical in-`K` copy of the eight paths that existed only in the old local clone `C:\Users\moizjmj\kiran-dms` and were **absent from `origin/main`** (`805ba2a`) when checked on 2026-11-26.

**Provenance.** That clone's branch `claude/p1-09-outbox-wiring` is based on `145e3a2` (2026-11-18, message `delete`), **298 commits behind** current `main`. Its other 397 changed paths were older copies of files main already has, so they were deliberately not committed. These eight were the only paths main lacks.

**Where they also exist.** Branch `preserve/kiran-dms-local-2026-11-26`, commit `ab98c14`, pushed to `origin`. PR #160 was opened from it but is `CONFLICTING` and shows 429 files, because its base is the old commit; merging it would delete what main gained since. This folder is the readable copy; that PR should be closed.

**Compile status — important.** Nothing here is wired into the application; these are preserved copies, not active source.

| File | Status against today's main |
|---|---|
| `apps/web/components/feedback.tsx` | Self-contained (React only); compiles |
| `apps/web/lib/rpc-availability.ts` | Self-contained (no imports); compiles |
| `metadata.json` | Data file; harmless |
| `docs/log/2026-11-19-claude-p1-09-outbox-wiring.md` | Record of the branch's conflict cleanup |
| `docs/plans/will-be-implemented/2026-11-10-khsalon-storefront-plan-a-decisions.md` | Plan doc |
| `docs/plans/will-be-implemented/2026-11-10-khsalon-storefront-plan-g-timeline-reminders.md` | Plan doc |
| `apps/web/app/unavailable/page.tsx` | **Will not typecheck**: imports `fieldAppHref`, `officeConsoleHref` from `@/lib/env`, which main does not export |
| `apps/web/lib/storefront-public.ts` | **Will not typecheck**: imports `supabaseConfigFor` from `@/lib/env`, which main does not export |

The two failing files are kept here as drafts. To revive them, port the missing helpers into `apps/web/lib/env.ts` first, then move the file into place on a branch cut from current `main`.

**Not preserved here, intentionally:** the 397 stale copies, the 51 byte-identical-to-main files, `clean-checkout/` (a nested working copy, not source), and scratch files (`.pid`, `.start`, `.exit`, `.tmp-dbtest/`, `.probe.cjs`).
