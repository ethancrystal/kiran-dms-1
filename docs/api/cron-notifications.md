# Contract: `/api/cron/notifications`

Machine job that drains `control.notification_queue` and sends each queued email through Resend.
No user session. Owner: API Bot. Migration: `20261205200000_notification_cron_machine_helpers.sql`.

## Request

| | |
|---|---|
| Methods | `POST` (and `GET`, same handler, for schedulers that only issue GET) |
| Auth | `Authorization: Bearer <CRON_SECRET>`, compared in constant time |
| Body | none |
| Runtime | Node.js (`pg`), `force-dynamic` |

## Responses

| Status | When | Body |
|---|---|---|
| 200 | drained one batch | `{"ok":true,"enqueued":n or null,"processed":n,"sent":n,"failed":n}` |
| 401 | `CRON_SECRET` unset or blank (fails closed), header missing or wrong | `{"error":"Unauthorized"}` |
| 503 | authorised but `DATABASE_URL` unset | `{"error":"DATABASE_URL is required for the notification cron."}` |
| 500 | database or connection error | `{"error":"Notification drain failed."}` (raw error only in server logs) |

`enqueued` is null when the rep follow-up scan failed; the drain still runs (unchanged behaviour).

## Behaviour

1. `control.enqueue_due_rep_followups_tx()` queues due rep follow-up reminders (non-blocking).
2. `control.notification_pending(25)` returns the oldest unsent rows with `retry_count < 5`.
3. Each row is rendered (template by `event_kind`, else the queued subject and body) and sent.
4. `control.notification_mark_sent(id, null)` on success; on failure `(id, error)` bumps `retry_count` and stores `last_error`. After 5 failures the row leaves the batch.

## Data access

- Machine connection: `pg` over `DATABASE_URL` (table owner), the same model as `/api/cron/reminders`.
- The three `control.*` helpers are revoked from `PUBLIC`, `anon`, `authenticated` and `service_role`.
- `app.get_pending_notifications`, `app.mark_notification_sent`, `app.enqueue_due_rep_followups` keep their names, grants and `app.assert_office()` gate; they are now thin wrappers over the helpers.
- Nothing is granted to `anon`.

## Environment

`CRON_SECRET` (required), `DATABASE_URL` (required), `RESEND_API_KEY` and `RESEND_FROM_EMAIL` (without the key, sends are simulated and rows are marked sent).

## Known limits (not changed here)

- Two overlapping runs can send the same row twice; the batch is not locked. Keep one schedule.
- The fallback template puts `body_text` into HTML unescaped.
- `order_in_review_owner_approval_needed` rows carry the raw approval token in `metadata`.

## Changelog

- 2026-12-06: switched from a session client (500 `permission denied for schema app`) to the machine connection; 401 when `CRON_SECRET` is unset (was open); generic 500 body.
