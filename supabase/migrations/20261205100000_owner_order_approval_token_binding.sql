-- Keep approval tokens available only to their designated AAL2 owner.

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
declare
  v_role public.app_role;
begin
  v_role := app.assert_office();
  return query
  select q.id, q.event_kind, q.recipient_role, q.recipient_email, q.subject, q.body_text, q.metadata, q.created_at
  from control.notification_queue q
  where q.sent_at is null
    and q.retry_count < 5
    and (
      q.event_kind <> 'order_in_review_owner_approval_needed'
      or (v_role = 'owner' and q.recipient_id = auth.uid())
    )
  order by q.created_at asc
  limit coalesce(p_batch_size, 25);
end $$;

create or replace function app.mark_notification_sent(
  p_notification_id uuid,
  p_error           text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role;
begin
  v_role := app.assert_office();

  if exists (
    select 1
    from control.notification_queue q
    where q.id = p_notification_id
      and q.event_kind = 'order_in_review_owner_approval_needed'
      and not (v_role = 'owner' and q.recipient_id = auth.uid())
  ) then
    raise exception using errcode = '42501', message = 'owner approval notifications are restricted to their recipient';
  end if;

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

create or replace function app.owner_approve_order_via_token(
  p_client_id  uuid,
  p_raw_token  text,
  p_plan       public.plan_code default 'CASH',
  p_rep_id     uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_hash       text := encode(sha256(convert_to(btrim(p_raw_token), 'UTF8')), 'hex');
  t            control.order_action_token;
  k            public.order_intake_card;
  o            public.sales_order;
  v_salon_mail text;
  v_lines      jsonb;
begin
  perform app.assert_owner();

  if p_client_id is null then
    raise exception using errcode = '22023', message = 'approval needs a client_id (idempotency key, H-08)';
  end if;

  select * into t from control.order_action_token where token_hash = v_hash for update;
  if t.id is null or t.expires_at <= now() or t.used_at is not null then
    raise exception using errcode = '42501', message = 'invalid, expired, or already used approval token';
  end if;

  if t.created_for_user_id is distinct from auth.uid() then
    raise exception using errcode = '42501', message = 'approval token belongs to another owner';
  end if;

  select * into k from public.order_intake_card where id = t.subject_id for update;
  if k.id is null then
    raise exception using errcode = '22023', message = 'order request not found';
  end if;

  if exists (select 1 from public.order_intake_card_close x where x.card_id = k.id) then
    raise exception using errcode = '55000', message = 'this order request is already closed';
  end if;

  v_lines := app.card_order_lines(k.id, app.card_version(k.id));

  perform app.set_purpose('order approved via owner token');
  perform set_config('app.order_token_creator_id', auth.uid()::text, true);

  o := app.build_order(
    p_client_id => p_client_id,
    p_salon_id => k.salon_id,
    p_plan => coalesce(p_plan, 'CASH'::public.plan_code),
    p_delivery_mode => case when p_rep_id is null then 'warehouse' else 'bag_now' end::public.delivery_mode,
    p_lines => v_lines,
    p_channel => 'salon_portal'::public.order_channel,
    p_rep_id => null,
    p_rep_day_id => null,
    p_visit_id => null,
    p_assigned_rep_id => p_rep_id,
    p_intake_card_id => k.id,
    p_created_at_client => now()
  );

  perform set_config('app.order_token_creator_id', '', true);

  insert into public.order_intake_card_close (card_id, outcome, order_id, closed_by)
  values (k.id, 'converted', o.id, auth.uid());

  update control.order_action_token
  set used_at = now(), used_by = auth.uid()
  where id = t.id;

  select u.email into v_salon_mail from auth.users u where u.id = k.salon_user_id;
  if v_salon_mail is not null then
    insert into control.notification_queue (
      event_kind, recipient_role, recipient_id, recipient_email, subject, body_text, metadata
    ) values (
      'order_approved_in_progress', 'salon', k.salon_user_id, v_salon_mail,
      format('Order Update: Your order #%s is approved!', upper(left(o.id::text, 8))),
      'We are in the process of sending this product to you.',
      jsonb_build_object('order_id', o.id, 'status', 'in_progress', 'total_paisa', o.total_paisa)
    );
  end if;

  return jsonb_build_object(
    'order_id', o.id,
    'status', 'in_progress',
    'message', 'Order approved and in progress'
  );
end $$;

revoke all on function app.owner_approve_order_via_token(uuid, text, public.plan_code, uuid) from public, anon;
grant execute on function app.owner_approve_order_via_token(uuid, text, public.plan_code, uuid) to authenticated;