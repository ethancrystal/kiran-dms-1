# env-local checklist — every variable the repo actually consumes

**Date:** 2026-11-28 · **Scope:** `apps/web/.env.local` (Next app) and root `.env.local` (repo scripts), both git-ignored · **Companion:** [decision record](<docs/decisions/2026-11-28-supabase-single-project-env.md>) — one Supabase project (`nwxidylbfeciungrqdkm`) everywhere.

Method: swept every `process.env.*`, `process.env["…"]` and `supabase/config.toml` `env()` reference in the repo (excluding `.skills`, `.worktrees`, docs), then diffed against the two local files.

## A. The Next app — `apps/web/.env.local`

| Variable | Consumer | Required? | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | [apps/web/lib/env.ts](<apps/web/lib/env.ts>) | **required** | The one project; placeholder `<>` values are detected and fall back to `not-configured.invalid` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | apps/web/lib/env.ts | **required** | Anon/publishable key only — never a service key (H-18) |
| `DATABASE_URL` | [apps/web/app/api/cron/reminders/route.ts](<apps/web/app/api/cron/reminders/route.ts>) (direct pg for the reminders job) | **required** | Postgres connection string of the same project |
| `MAIL_PROVIDER_TOKEN` | cron reminders route | optional | Sending is MJ-gated on B-61; empty = route refuses to send |
| `REMINDER_FROM_EMAIL` | cron reminders route | optional | Same gate |
| `CRON_BEARER_TOKEN` | cron reminders route | optional (safe default) | Empty/absent = the cron route rejects every caller — the safe local default |

Currently **dead** in `apps/web/.env.local` and removed in the alignment below: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWKS_URL` (nothing reads them), and **`SUPABASE_SECRET_KEY`** — a service key must never sit in the app's env (H-18); only [supabase/tests/service-role-scan.test.ts](<supabase/tests/service-role-scan.test.ts>) touches that name, and it deliberately blanks it.

## B. Repo scripts — root `.env.local` (run from the workspace root)

| Variable | Consumer | Required? | Notes |
|---|---|---|---|
| `KIRAN_DB_URL` | [scripts/apply-kiran-migrations.mjs](<scripts/apply-kiran-migrations.mjs>) | only when applying migrations | Hard-guarded: refuses a connection string that is not the canonical project, and refuses to run ahead of the last applied migration |
| `KIRAN_TEST_DATABASE_URL` | db:test override | optional | Overrides the embedded Postgres; tests share the DB and run in file order |
| `KIRAN_STAGING_URL`, `KIRAN_STAGING_ANON_KEY` | [scripts/staging-smoke.mjs](<scripts/staging-smoke.mjs>) | only for a staging smoke | Exits 2 with instructions if missing; staging stays read-only (H-19) |
| `KIRAN_SENSITIVE_TERMS` | [scripts/activity-log-check.mjs](<scripts/activity-log-check.mjs>) | optional | Currently empty → "supplier names are not being blocked"; set it when MJ supplies the terms |
| `DATABASE_URL`, `SUPABASE_SESSION_POOLER` | conventions for ad-hoc probes | optional | Kept for convenience; no script requires them |
| `KIRAN_STACK_DB_URL`, `KIRAN_STACK_MAILPIT_URL` | **not user config** | — | `scripts/e2e-stack-run.mjs` computes and injects them for its children |
| `CI`, `INIT_CWD`, `NODE_ENV` | framework/tooling | — | Provided by the environment, never set by hand |

## C. Supabase platform secrets (from `supabase/config.toml` `env()`)

`OPENAI_API_KEY`, `S3_HOST`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `SENDGRID_API_KEY`, `SECRET_VALUE`, `SUPABASE_AUTH_EXTERNAL_APPLE_SECRET`, `SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN` — these live in the Supabase dashboard / `supabase secrets set`, never in a repo env file.

## D. Never put in any env file

- Any service-role key under `apps/web/` (H-18; the bundle scan looks for the value).
- Per-surface Supabase variables (`NEXT_PUBLIC_FIELD_SUPABASE_URL`, `NEXT_PUBLIC_OFFICE_SUPABASE_URL`) — retired with the one-project ruling.
- Refs `mbtrgtacikkqfyffbgbb`, `iurvazdyxzlspegygldo`, `jlanskjgpuyycarwjafn`, `rcwoiwtcjyikqvtdjulq`, `ffccrpejbkmmjgtekaql`, `gurhodiindpufrdzxcdm` — `pnpm env:check` names and refuses each.

## E. Skeletons after the alignment (placeholders only — real values stay local)

`apps/web/.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=https://nwxidylbfeciungrqdkm.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
DATABASE_URL=postgresql://postgres:<password>@db.nwxidylbfeciungrqdkm.supabase.co:5432/postgres
# optional — cron reminders (sending waits on B-61):
# MAIL_PROVIDER_TOKEN=
# REMINDER_FROM_EMAIL=
# CRON_BEARER_TOKEN=
```

root `.env.local`:

```
DATABASE_URL=postgresql://postgres:<password>@db.nwxidylbfeciungrqdkm.supabase.co:5432/postgres
SUPABASE_SESSION_POOLER=postgresql://postgres.nwxidylbfeciungrqdkm:<password>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres
# script vars — uncomment when needed:
# KIRAN_DB_URL=postgresql://...            (migrations; must contain nwxidylbfeciungrqdkm)
# KIRAN_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
# KIRAN_STAGING_URL=https://<ref>.supabase.co
# KIRAN_STAGING_ANON_KEY=<anon key>
# KIRAN_SENSITIVE_TERMS=
```

**Verify after any edit:** `pnpm env:check` — it fails on duplicate keys, a non-canonical project ref, files disagreeing, or a `DATABASE_URL` that resolves elsewhere than the app's project.
