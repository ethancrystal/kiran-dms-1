# 2026-12-06 02:30 PKT · API Bot · Grok Bot · api/cron-notifications-machine-conn · TASK
**Task:** fix /api/cron/notifications (defect 4 in 2026-12-04-end-to-end-verification), assigned by Grok Bot · Leader. Areas: apps/web/app/api/cron/notifications/route.ts, new apps/web/lib/cron/notification-drain.ts, new migration 20261205200000_notification_cron_machine_helpers.sql (control.notification_pending, control.notification_mark_sent, control.enqueue_due_rep_followups_tx; app.get_pending_notifications, app.mark_notification_sent, app.enqueue_due_rep_followups rewritten as wrappers), contract docs/api/cron-notifications.md.

**What / why:** The route used a user-session Supabase client, so as a cron job it ran as anon and got 500 permission denied for schema app. It also accepted every request when CRON_SECRET was unset. Now it uses the pg DATABASE_URL machine connection, the same model as /api/cron/reminders, and calls control.* helpers revoked from PUBLIC, anon, authenticated and service_role. The app.* functions keep their names, grants and assert_office gate as thin wrappers, so office callers see no change. Auth fails closed (401) when CRON_SECRET is unset or blank, with a constant-time compare; 503 when DATABASE_URL is unset; database errors return a generic 500 body. Nothing is granted to anon.

**Evidence:**
- Base: 24d3779 on chore/production-migrations-2026-12-04 (local). Preflight: PREFLIGHT OK.
- pnpm -C apps/web exec vitest run lib/cron: 8 passed (auth fails closed, wrong or missing header, drain order, failure recording, thrown send, scan failure non-blocking, empty queue).
- pnpm db:test notification-cron-machine: 11 passed (no API role holds EXECUTE; anon, service_role, owner, manager, rep get 42501 on every helper; machine drain marks sent; 5 failures drop a row; office gate kept on app.*).
- pnpm db:test schema-hygiene function-gates notification salon-order product-dispute: 5 files, 82 passed. pnpm db:test append-only-sweep verifier-attacks rls-matrix: 3 files, 4305 passed.
- pnpm -C apps/web typecheck: clean. tsc on supabase/tests: clean. biome ci on the changed files: clean.
- next dev smoke: CRON_SECRET unset, POST and GET both 401. Secret set, wrong header 401. Right header with no DATABASE_URL 503.
- End to end on an embedded Postgres with all migrations applied, 2 test rows queued, no RESEND_API_KEY (sends simulated): POST 200 processed 2 sent 2 failed 0; second POST 200 processed 0; GET 200; both rows sent_at set, retry_count 0.
- Not run: the full 85-file pnpm db:test (Developer owns that run on the base PR); no production or staging call; no real email sent.

**Next / needs:**
1. Rebase onto Developer's draft PR branch once it is pushed, then push and open a draft PR against it.
2. Release needs a database apply of 20261205200000 on nwxidylbfeciungrqdkm (MJ's words), plus CRON_SECRET and DATABASE_URL in Vercel production. Apply the migration before or with the app release: the old route never worked, so there is nothing to keep compatible.
3. Rollback: promote the previous Vercel deployment. The migration can stay (additive; the wrappers behave as before).
4. Scheduler is a separate PR (pg_cron plus pg_net, secrets in Vault, Vercel protection bypass).
5. Known limits, unchanged: overlapping runs can double-send; the fallback HTML is unescaped; review-approval rows keep the raw token in metadata.

Security checklist (tick honestly):
[x] RLS enabled+forced; policies + role×table tests added/updated (H-13): no table change; role tests added for the new functions
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07): n/a, notification_queue is not append-only and no app role can write it
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08): all three helpers security definer with search_path empty; mark_sent is safe to repeat
[ ] Audit trigger present; hash chain verifies (H-17): n/a, no new table
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15): unchanged
[x] No control weakened, skipped or "temporarily" disabled (H-16): fail-open auth closed; no anon grant
[x] Docs match code; deviations logged (H-25): docs/api/cron-notifications.md
[x] Tests actually run; real results recorded (H-23, H-24)
