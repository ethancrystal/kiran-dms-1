-- Notification queue drain: machine-side helpers for /api/cron/notifications.
--
-- Why: the cron route had no user session, so its calls to app.get_pending_notifications,
-- app.mark_notification_sent and app.enqueue_due_rep_followups ran as anon and failed with
-- "permission denied for schema app" (docs/log/2026-12-04-end-to-end-verification.md, item 4).
-- The route now uses the same machine connection as /api/cron/reminders (pg over DATABASE_URL,
-- table owner, no PostgREST role), and calls these control.* helpers.
--
-- Pattern copied from control.due_approval_reminders / app.owner_due_reminders
-- (20261122020000_operational_completion.sql): the logic lives in control.*, revoked from every
-- API role; the app.* functions keep their names, signatures, grants and assert_office gate and
-- become thin wrappers, so office callers see no change. Nothing is granted to anon.
--
-- Forward-only, additive: three new functions; three app.* bodies replaced, behaviour unchanged
-- (same queries, same writes, same gate). No table, policy or grant on an existing object changes.

-- ------------------------------------------------------- control helpers ----

create function control.notification_pending(p_batch_size integer default 25)
returns table (
  id              uuid,
  event_kind      text,
  recipient_role  text,
  recipient_email text,
  subject         text,
  body_text       text,
  metadata        jsonb,
  created_at      timestamptz
)
language sql stable security definer set search_path = '' as $$
  select q.id, q.event_kind, q.recipient_role, q.recipient_email, q.subject, q.body_text, q.metadata, q.created_at
  from control.notification_queue q
  where q.sent_at is null and q.retry_count < 5
  order by q.created_at asc
  limit coalesce(p_batch_size, 25);
$$;

create function control.notification_mark_sent(
  p_notification_id uuid,
  p_error           text default null
) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_error is null then
    update control.notification_queue
    set sent_at = now()
    where id = p_notification_id;
  else
    update control.notification_queue
    set retry_count = retry_count + 1,
        last_error = p_error
    where id = p_notification_id;
  end if;
end $$;

create function control.enqueue_due_rep_followups_tx()
returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_count integer := 0;
  v_rec record;
begin
  for v_rec in
    select
      f.id as followup_id,
      f.rep_id,
      u.full_name as rep_name,
      au.email as rep_email,
      s.id as salon_id,
      s.name as salon_name,
      s.address as salon_address,
      f.followup_due_at,
      f.context_notes
    from public.rep_visit_followup f
    join public.user_profile u on u.id = f.rep_id
    left join auth.users au on au.id = f.rep_id
    join public.salon s on s.id = f.salon_id
    where f.status = 'scheduled'
      and f.followup_due_at <= now()
      and not exists (
        select 1 from control.notification_queue q
        where q.event_kind = 'rep_followup_reminder'
          and (q.metadata->>'followup_id')::uuid = f.id
      )
  loop
    if v_rec.rep_email is not null then
      insert into control.notification_queue (
        event_kind, recipient_role, recipient_id, recipient_email, subject, body_text, metadata
      ) values (
        'rep_followup_reminder',
        'rep',
        v_rec.rep_id,
        v_rec.rep_email,
        'Reminder: Follow-up visit due for ' || v_rec.salon_name,
        'You have a scheduled follow-up visit for ' || v_rec.salon_name || ' scheduled for ' || to_char(v_rec.followup_due_at, 'YYYY-MM-DD HH24:MI') || '. Notes: ' || coalesce(v_rec.context_notes, 'None'),
        jsonb_build_object(
          'followup_id', v_rec.followup_id,
          'rep_name', v_rec.rep_name,
          'salon_id', v_rec.salon_id,
          'salon_name', v_rec.salon_name,
          'salon_address', v_rec.salon_address,
          'due_at', v_rec.followup_due_at,
          'notes', v_rec.context_notes
        )
      );
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end $$;

-- ------------------------------------------- app wrappers (office callers) --

create or replace function app.get_pending_notifications(p_batch_size integer default 25)
returns table (
  id              uuid,
  event_kind      text,
  recipient_role  text,
  recipient_email text,
  subject         text,
  body_text       text,
  metadata        jsonb,
  created_at      timestamptz
)
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_office();
  return query select * from control.notification_pending(p_batch_size);
end $$;

create or replace function app.mark_notification_sent(
  p_notification_id uuid,
  p_error           text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_office();
  perform control.notification_mark_sent(p_notification_id, p_error);
end $$;

create or replace function app.enqueue_due_rep_followups()
returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_office();
  return control.enqueue_due_rep_followups_tx();
end $$;

-- ------------------------------------------------------------ privileges ----

revoke all on function
  control.notification_pending(integer),
  control.notification_mark_sent(uuid, text),
  control.enqueue_due_rep_followups_tx()
from public, anon, authenticated, service_role;
