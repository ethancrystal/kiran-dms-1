# 2026-11-28 02:15 PKT · AutoClaw · claude-sonnet-4.5 · fix/outbox-tried-assertion · TASK

**Task:** Rally every environment variable the repo consumes into a checklist, and align the two local env files to it. Areas: docs/reports/2026-11-28-env-local-checklist.md, this entry; local (git-ignored) apps/web/.env.local and .env.local with backups. No application code changed.

**What / why:** Swept every process.env.* / process.env["..."] reference and supabase/config.toml env() in the repo. App-side consumers: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, DATABASE_URL (apps/web/lib/env.ts and the cron reminders route) plus optional MAIL_PROVIDER_TOKEN, REMINDER_FROM_EMAIL, CRON_BEARER_TOKEN. Script-side: KIRAN_DB_URL, KIRAN_TEST_DATABASE_URL, KIRAN_STAGING_URL/KIRAN_STAGING_ANON_KEY, KIRAN_SENSITIVE_TERMS; KIRAN_STACK_* are computed by scripts/e2e-stack-run.mjs, not user config. apps/web/.env.local carried four dead variables including SUPABASE_SECRET_KEY, which H-18 forbids in the app env; they were removed (backup kept). Root .env.local gained a commented script-vars block. Two transient mistakes were made and fixed during the edit: one overwrite wrote placeholders over the real app values (restored from the backup taken one step earlier, verified 3 keys with no placeholder characters), and one early probe script was deleted after use.

**Evidence:** sweep counts (NEXT_PUBLIC_SUPABASE_URL x7, NEXT_PUBLIC_SUPABASE_ANON_KEY x6, KIRAN_STACK_DB_URL x11, and the rest per the checklist file); env:check OK (4 file(s), one project) after the edits; placeholder check returned 0 on the restored apps/web/.env.local; backups: .env.local.bak-2026-11-28, .env.local.bak2-2026-11-28, apps/web/.env.local.bak-2026-11-28 (all git-ignored).

Security checklist: no secrets committed (env files git-ignored; the committed checklist carries placeholders only); a service key was REMOVED from the app env, none added; no RLS/policy/trigger touched; no production action.

**Not run:** pnpm typecheck / db:test / Playwright (no code or schema changed); the app itself was not started to re-verify boot.

**Next / needs:** set MAIL_PROVIDER_TOKEN / REMINDER_FROM_EMAIL / CRON_BEARER_TOKEN only when MJ answers B-61; keep KIRAN_DB_URL commented until a migration apply is needed.

**Self-verification:** I re-ran pnpm env:check after every file edit, verified the restored file has exactly the three consumed keys and zero placeholder characters, and read the final content of both local env files.
