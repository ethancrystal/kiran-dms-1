-- ============================================================================
-- Migration: 20261128200000_salon_order_review_token_flow.sql
-- Slice: Salon Client Portal & 4-Stage Order Lifecycle (ORD-11, D-34, D-41, D-49)
-- ============================================================================
-- 1. Tables:
--    - control.order_action_token: tokenized one-click email actions for Owner review/approval
--    - control.notification_queue: transactional notification queue for Resend email delivery
-- 2. Append-Only Invariants & Audit Triggers:
--    - control.order_action_token_guard (token usage transition once; no deletes)
--    - control.notification_queue_guard (append-only dispatch queue; no deletes)
--    - control.audit_row() triggers attached for hash-chain integrity
-- 3. App RPCs:
--    - app.salon_submit_order_request(client_id, lines, note) -> Stage 1: 'in_review'
--    - app.owner_approve_order_via_token(client_id, raw_token, plan, rep_id) -> Stage 2: 'in_progress'
--    - app.salon_order_lifecycle_steps(order_id) -> 4-stage bilingual timeline
--    - app.get_pending_notifications(batch_size) -> for Resend background dispatcher
--    - app.mark_notification_sent(notification_id, error) -> worker status update
-- ============================================================================

-- ----------------------------------------------------------------- tables ----

create table if not exists control.order_action_token (
  id                   uuid primary key default gen_random_uuid(),
  client_id            uuid not null unique,                             -- idempotency key (H-08)
  token_hash           text not null unique check (token_hash ~ '^[0-9a-f]{64}$'), -- SHA-256 hash of secret token
  subject_kind         text not null check (subject_kind in ('order_intake_card', 'sales_order')),
  subject_id           uuid not null,
  action               text not null check (action in ('approve_order', 'reject_order')),
  created_for_user_id  uuid not null references public.user_profile (id),
  expires_at           timestamptz not null,
  used_at              timestamptz,
  used_by              uuid references auth.users (id),
  created_at           timestamptz not null default now(),
  constraint order_action_token_expiration check (expires_at > created_at),
  constraint order_action_token_used_shape check ((used_at is null) = (used_by is null))
);

comment on table control.order_action_token is
  'Single-use, time-bounded secure action tokens for Owner one-click approvals from Resend transactional emails.';

create index if not exists order_action_token_hash_idx on control.order_action_token (token_hash) where used_at is null;
create index if not exists order_action_token_subject_idx on control.order_action_token (subject_kind, subject_id);

create table if not exists control.notification_queue (
  id               uuid primary key default gen_random_uuid(),
  event_kind       text not null check (event_kind in (
    'order_in_review_owner_approval_needed',
    'order_received_manager_alert',
    'order_approved_in_progress',
    'order_dispatched_in_transit',
    'order_delivered_confirmation',
    'statement_dispute_alert'
  )),
  recipient_role   text not null check (recipient_role in ('owner', 'manager', 'salon', 'rep')),
  recipient_id     uuid references auth.users (id),
  recipient_email  text not null check (recipient_email ~ '^.+@.+$'),
  subject          text not null check (length(btrim(subject)) between 3 and 250),
  body_text        text not null check (length(btrim(body_text)) >= 3),
  metadata         jsonb not null default '{}'::jsonb,
  sent_at          timestamptz,
  retry_count      integer not null default 0 check (retry_count >= 0),
  last_error       text,
  created_at       timestamptz not null default now()
);

comment on table control.notification_queue is
  'Transactional notification queue processed by the Resend email integration worker.';

create index if not exists notification_queue_pending_idx on control.notification_queue (created_at) where sent_at is null;

-- ------------------------------------------------------------- RLS policies --

alter table control.order_action_token enable row level security;
alter table control.order_action_token force row level security;

alter table control.notification_queue enable row level security;
alter table control.notification_queue force row level security;

-- Deny by default for application roles (mutations via security definer app.* RPCs)
create policy order_action_token_deny on control.order_action_token
  for all to public using (false) with check (false);

create policy notification_queue_deny on control.notification_queue
  for all to public using (false) with check (false);

-- -------------------------------------------------------- append-only guards --

create or replace function control.order_action_token_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '55000', message = 'control.order_action_token is append-only: tokens cannot be deleted';
  elsif tg_op = 'UPDATE' then
    if old.used_at is not null then
      raise exception using errcode = '55000', message = 'control.order_action_token: token was already used and cannot be updated';
    end if;
    if new.used_at is null or new.used_by is null then
      raise exception using errcode = '55000', message = 'control.order_action_token: updates may only record token usage (used_at, used_by)';
    end if;
    if new.id <> old.id or new.client_id <> old.client_id or new.token_hash <> old.token_hash or
       new.subject_kind <> old.subject_kind or new.subject_id <> old.subject_id or
       new.action <> old.action or new.created_for_user_id <> old.created_for_user_id or
       new.expires_at <> old.expires_at or new.created_at <> old.created_at then
      raise exception using errcode = '55000', message = 'control.order_action_token: immutable fields cannot be modified';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists order_action_token_guard_trg on control.order_action_token;
create trigger order_action_token_guard_trg
  before update or delete on control.order_action_token
  for each row execute function control.order_action_token_guard();

create or replace function control.notification_queue_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '55000', message = 'control.notification_queue is append-only: notification records cannot be deleted';
  elsif tg_op = 'UPDATE' then
    if new.id <> old.id or new.event_kind <> old.event_kind or new.recipient_role <> old.recipient_role or
       new.recipient_id is distinct from old.recipient_id or new.recipient_email <> old.recipient_email or
       new.subject <> old.subject or new.body_text <> old.body_text or
       new.metadata <> old.metadata or new.created_at <> old.created_at then
      raise exception using errcode = '55000', message = 'control.notification_queue: notification payload is immutable; only sent_at/retry_count can change';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists notification_queue_guard_trg on control.notification_queue;
create trigger notification_queue_guard_trg
  before update or delete on control.notification_queue
  for each row execute function control.notification_queue_guard();

-- Audit triggers for unbroken hash chain
drop trigger if exists order_action_token_audit_trg on control.order_action_token;
create trigger order_action_token_audit_trg
  after insert or update on control.order_action_token
  for each row execute function control.audit_row();

drop trigger if exists notification_queue_audit_trg on control.notification_queue;
create trigger notification_queue_audit_trg
  after insert or update on control.notification_queue
  for each row execute function control.audit_row();

-- ------------------------------------------------------------- app RPCs -----

create or replace function app.build_order(
  p_client_id uuid, p_salon_id uuid, p_plan public.plan_code, p_delivery_mode public.delivery_mode, p_lines jsonb,
  p_channel public.order_channel, p_rep_id uuid, p_rep_day_id uuid, p_visit_id uuid, p_assigned_rep_id uuid,
  p_intake_card_id uuid, p_created_at_client timestamptz, p_created_by uuid default null)
returns public.sales_order
language plpgsql security definer set search_path = '' as $$
declare
  v_id    uuid := gen_random_uuid();
  v_sub   bigint;
  v_disc  bigint;
  v_n     integer;
  v_cnt   integer;
  v_thr   jsonb;
  v_owner boolean;
  v_stale text;
  v_creator uuid := coalesce(p_created_by, auth.uid());
  v_by_owner boolean := app.user_role() = 'owner' or (v_creator is not null and exists (select 1 from public.user_profile where id = v_creator and role = 'owner'));
  a       control.approval_request;
begin
  perform app.assert_salon_approved(p_salon_id);
  if p_plan is null or p_delivery_mode is null then
    raise exception using errcode = '22023', message = 'a plan and a delivery mode are required';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 50 then
    raise exception using errcode = '22023', message = 'an order has 1 to 50 lines';
  end if;
  select k.code into v_stale
  from jsonb_array_elements(p_lines) e(val)
  join public.sku k on k.id = (e.val ->> 'sku_id')::uuid
  where (e.val ->> 'unit_price_paisa') is null and k.list_price_paisa is not null
    and app.salon_price(p_salon_id, k.id) > k.list_price_paisa
  limit 1;
  if v_stale is not null then
    raise exception using errcode = '22023',
      message = format('this salon''s price for %s is above its list price: correct the salon price first', v_stale);
  end if;
  with x as (
    select e.ord, k.id as sku_id, (e.val ->> 'qty')::integer as qty, k.list_price_paisa as list_price,
           coalesce((e.val ->> 'unit_price_paisa')::bigint, app.salon_price(p_salon_id, k.id), k.list_price_paisa) as unit_price
    from jsonb_array_elements(p_lines) with ordinality as e(val, ord)
    left join public.sku k on k.id = (e.val ->> 'sku_id')::uuid)
  select count(*),
         count(distinct sku_id),
         coalesce(sum(qty * list_price), 0),
         coalesce(sum(qty * (list_price - unit_price)), 0)
  into v_n, v_cnt, v_sub, v_disc
  from x;
  if exists (
    select 1
    from jsonb_array_elements(p_lines) e(val)
    left join public.sku k on k.id = (e.val ->> 'sku_id')::uuid
    where k.id is null or not k.active or k.list_price_paisa is null
          or (e.val ->> 'qty') is null or (e.val ->> 'qty')::integer not between 1 and 10000
          or coalesce((e.val ->> 'unit_price_paisa')::bigint, app.salon_price(p_salon_id, k.id), k.list_price_paisa)
             not between 1 and k.list_price_paisa) then
    raise exception using errcode = '22023',
      message = 'every line needs an active, priced SKU, a quantity of 1 to 10000 and a unit price above 0 and at most the list price';
  end if;
  if v_n <> v_cnt then
    raise exception using errcode = '22023', message = 'a SKU appears once in an order';
  end if;
  perform app.set_purpose('order taken');
  if v_disc > 0 and not v_by_owner then
    v_thr :=(select c.value from public.app_config c where c.key = 'approval.discount.owner_above');
    v_owner := v_thr is null or jsonb_typeof(v_thr -> 'pct') <> 'number' or jsonb_typeof(v_thr -> 'paisa') <> 'number'
               or v_disc * 100 > v_sub * (v_thr ->> 'pct')::numeric or v_disc > (v_thr ->> 'paisa')::numeric;
    a := app.request_approval(gen_random_uuid(), 'discount', 'sales_order', v_id,
                              jsonb_build_object('salon_id', p_salon_id, 'subtotal_paisa', v_sub, 'discount_paisa', v_disc,
                                                 'total_paisa', v_sub - v_disc),
                              'discount below list price (CTL-07)',
                              case when v_owner then 'owner' else 'manager' end::public.app_role);
  end if;
  insert into public.sales_order (id, client_id, salon_id, rep_id, rep_day_id, visit_id, plan, delivery_mode,
                                  subtotal_paisa, discount_paisa, total_paisa, discount_approval_id, created_at_client,
                                  source_channel, created_by, assigned_rep_id, intake_card_id, discount_by_owner)
  values (v_id, p_client_id, p_salon_id, p_rep_id, p_rep_day_id, p_visit_id, p_plan, p_delivery_mode,
          v_sub, v_disc, v_sub - v_disc, a.id, p_created_at_client,
          p_channel, v_creator, p_assigned_rep_id, p_intake_card_id, v_disc > 0 and v_by_owner);
  insert into public.sales_order_line (order_id, line_no, sku_id, qty, list_price_paisa, unit_price_paisa, line_total_paisa)
  select v_id, x.ord::integer, x.sku_id, x.qty, x.list_price, x.unit_price, x.qty * x.unit_price
  from (
    select e.ord, k.id as sku_id, (e.val ->> 'qty')::integer as qty, k.list_price_paisa as list_price,
           coalesce((e.val ->> 'unit_price_paisa')::bigint, app.salon_price(p_salon_id, k.id), k.list_price_paisa) as unit_price
    from jsonb_array_elements(p_lines) with ordinality as e(val, ord)
    join public.sku k on k.id = (e.val ->> 'sku_id')::uuid) x;
  return app.evaluate_order(v_id);
end $$;

-- Stage 1: Salon Submits Order Request (creates intake card, action token, enqueues Resend emails)
create or replace function app.salon_submit_order_request(
  p_client_id  uuid,
  p_lines      jsonb,
  p_note       text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_salon      uuid := app.assert_salon_member();
  v_note       text := app.card_note(p_note);
  k            public.order_intake_card;
  v_owner      public.user_profile;
  v_owner_mail text;
  v_mgr_mail   text;
  v_raw_token  text;
  v_token_hash text;
  v_est_paisa  bigint := 0;
  v_line       jsonb;
  v_price      bigint;
begin
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'a request needs a client_id (idempotency key, H-08)';
  end if;

  -- Replay check
  select * into k from public.order_intake_card c where c.client_id = p_client_id;
  if k.id is not null then
    if k.submitter_kind = 'salon' and k.salon_user_id = auth.uid() and k.salon_id = v_salon
       and k.body is not distinct from v_note and app.card_stored_key(k.id, 1) = app.card_lines_key(p_lines) then
      return jsonb_build_object(
        'request_id', k.id,
        'status', 'in_review',
        'version', app.card_version(k.id),
        'created_at', k.created_at,
        'message', 'Your order is in review'
      );
    end if;
    raise exception using errcode = '23505', message = 'client_id already used with different content';
  end if;

  perform app.assert_salon_approved(v_salon);
  perform app.assert_card_lines(p_lines);
  perform app.set_purpose('salon order request submitted');

  insert into public.order_intake_card (client_id, salon_id, submitter_kind, salon_user_id, body)
  values (p_client_id, v_salon, 'salon', auth.uid(), v_note)
  returning * into k;

  perform app.insert_card_lines(k.id, 1, p_lines);

  -- Calculate estimated order total in integer paisa
  for v_line in select jsonb_array_elements(p_lines) loop
    select coalesce(app.salon_price(v_salon, (v_line->>'sku_id')::uuid), list_price_paisa, 0)
    into v_price
    from public.sku
    where id = (v_line->>'sku_id')::uuid;

    v_est_paisa := v_est_paisa + (v_price * (v_line->>'qty')::integer);
  end loop;

  -- Locate active Owner for one-click approval token
  select * into v_owner
  from public.user_profile
  where role = 'owner' and status = 'active'
  order by created_at asc
  limit 1;

  if v_owner.id is not null then
    select u.email into v_owner_mail from auth.users u where u.id = v_owner.id;

    -- Generate 32-byte secure random hexadecimal token
    v_raw_token := encode(extensions.gen_random_bytes(32), 'hex');
    v_token_hash := encode(sha256(convert_to(v_raw_token, 'UTF8')), 'hex');

    insert into control.order_action_token (
      client_id, token_hash, subject_kind, subject_id, action,
      created_for_user_id, expires_at
    ) values (
      gen_random_uuid(), v_token_hash, 'order_intake_card', k.id, 'approve_order',
      v_owner.id, now() + interval '7 days'
    );

    if v_owner_mail is not null then
      insert into control.notification_queue (
        event_kind, recipient_role, recipient_id, recipient_email, subject, body_text, metadata
      ) values (
        'order_in_review_owner_approval_needed', 'owner', v_owner.id, v_owner_mail,
        format('Order Review Needed: Salon order request (%s lines)', jsonb_array_length(p_lines)),
        format('A new salon order request of estimated Rs %s is waiting for your review. Approve directly via the secure token link or in your Office Workspace.', (v_est_paisa / 100)::text),
        jsonb_build_object(
          'request_id', k.id,
          'salon_id', v_salon,
          'raw_token', v_raw_token,
          'estimate_paisa', v_est_paisa
        )
      );
    end if;
  end if;

  -- Alert active Manager
  select u.email into v_mgr_mail
  from public.user_profile p
  join auth.users u on u.id = p.id
  where p.role = 'manager' and p.status = 'active'
  order by p.created_at asc
  limit 1;

  if v_mgr_mail is not null then
    insert into control.notification_queue (
      event_kind, recipient_role, recipient_email, subject, body_text, metadata
    ) values (
      'order_received_manager_alert', 'manager', v_mgr_mail,
      format('New Salon Order Request: %s lines', jsonb_array_length(p_lines)),
      'A new salon order request was placed and is currently in review.',
      jsonb_build_object('request_id', k.id, 'salon_id', v_salon, 'estimate_paisa', v_est_paisa)
    );
  end if;

  return jsonb_build_object(
    'request_id', k.id,
    'status', 'in_review',
    'version', 1,
    'created_at', k.created_at,
    'message', 'Your order is in review',
    'estimate_paisa', v_est_paisa
  );
end $$;

comment on function app.salon_submit_order_request is
  'Salon order placement RPC (Stage 1). Creates intake card, action token for Owner, and enqueues Resend email notifications.';

-- Stage 2: Owner Tokenized Direct Approval (from email link or Office Workspace)
create or replace function app.owner_approve_order_via_token(
  p_client_id  uuid,
  p_raw_token  text,
  p_plan       public.plan_code default 'CASH',
  p_rep_id     uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_hash      text := encode(sha256(convert_to(btrim(p_raw_token), 'UTF8')), 'hex');
  t           control.order_action_token;
  k           public.order_intake_card;
  o           public.sales_order;
  v_salon_mail text;
  v_lines     jsonb;
begin
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'approval needs a client_id (idempotency key, H-08)';
  end if;

  -- Verify token existence, expiry, and un-used status
  select * into t from control.order_action_token where token_hash = v_hash for update;
  if t.id is null or t.expires_at <= now() or t.used_at is not null then
    raise exception using errcode = '42501', message = 'invalid, expired, or already used approval token';
  end if;

  select * into k from public.order_intake_card where id = t.subject_id for update;
  if k.id is null then
    raise exception using errcode = '22023', message = 'order request not found';
  end if;

  if exists (select 1 from public.order_intake_card_close x where x.card_id = k.id) then
    raise exception using errcode = '55000', message = 'this order request is already closed';
  end if;

  v_lines := app.card_order_lines(k.id, app.card_version(k.id));

  -- Build official sales order with plan & delivery parameters
  perform app.set_purpose('order approved via owner token');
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
    p_created_at_client => now(),
    p_created_by => t.created_for_user_id
  );

  insert into public.order_intake_card_close (card_id, outcome, order_id, closed_by)
  values (k.id, 'converted', o.id, t.created_for_user_id);

  update control.order_action_token
  set used_at = now(), used_by = t.created_for_user_id
  where id = t.id;

  -- Queue Notification to Salon Client: "We are in the process of sending this product to you"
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

comment on function app.owner_approve_order_via_token is
  'One-click Owner tokenized order approval RPC (Stage 2). Converts card to sales order and notifies salon client.';

-- 4-Stage Lifecycle Stepper for Salon UI
create or replace function app.salon_order_lifecycle_steps(p_order_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_salon uuid := app.assert_salon_member();
  o       public.sales_order;
  k       public.order_intake_card;
  v_steps jsonb;
begin
  select * into o from public.sales_order where id = p_order_id and salon_id = v_salon;
  if o.id is null then
    -- Check if it is an intake card request id
    select * into k from public.order_intake_card where id = p_order_id and salon_id = v_salon;
    if k.id is null then
      perform app.raise_denied('no such order or request for your salon');
    end if;

    return jsonb_build_array(
      jsonb_build_object(
        'step_key', 'in_review',
        'label', 'In Review',
        'label_ur', 'زیرِ جائزہ',
        'label_roman', 'Jaanch mein hai',
        'status', 'current',
        'timestamp', k.created_at
      ),
      jsonb_build_object(
        'step_key', 'in_progress',
        'label', 'In Progress',
        'label_ur', 'تیاری میں',
        'label_roman', 'Tayyari ho rahi hai',
        'status', 'pending',
        'timestamp', null
      ),
      jsonb_build_object(
        'step_key', 'in_transit',
        'label', 'In Transit',
        'label_ur', 'راستے میں',
        'label_roman', 'Raste mein hai',
        'status', 'pending',
        'timestamp', null
      ),
      jsonb_build_object(
        'step_key', 'delivered',
        'label', 'Delivered',
        'label_ur', 'پہنچ گیا',
        'label_roman', 'Pohanch gaya',
        'status', 'pending',
        'timestamp', null
      )
    );
  end if;

  -- For confirmed sales order, evaluate current stage
  return jsonb_build_array(
    jsonb_build_object(
      'step_key', 'in_review',
      'label', 'In Review',
      'label_ur', 'زیرِ جائزہ',
      'label_roman', 'Jaanch mein hai',
      'status', 'completed',
      'timestamp', o.created_at
    ),
    jsonb_build_object(
      'step_key', 'in_progress',
      'label', 'In Progress',
      'label_ur', 'تیاری میں',
      'label_roman', 'Tayyari ho rahi hai',
      'status', case when o.status in ('confirmed', 'draft') then 'current' else 'completed' end,
      'timestamp', o.created_at
    ),
    jsonb_build_object(
      'step_key', 'in_transit',
      'label', 'In Transit',
      'label_ur', 'راستے میں',
      'label_roman', 'Raste mein hai',
      'status', case when o.status = 'partially_delivered' then 'current' when o.status = 'delivered' then 'completed' else 'pending' end,
      'timestamp', null
    ),
    jsonb_build_object(
      'step_key', 'delivered',
      'label', 'Delivered',
      'label_ur', 'پہنچ گیا',
      'label_roman', 'Pohanch gaya',
      'status', case when o.status = 'delivered' then 'completed' else 'pending' end,
      'timestamp', null
    )
  );
end $$;

-- Background Worker Notification Drain RPC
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
  return query
  select q.id, q.event_kind, q.recipient_role, q.recipient_email, q.subject, q.body_text, q.metadata, q.created_at
  from control.notification_queue q
  where q.sent_at is null and q.retry_count < 5
  order by q.created_at asc
  limit coalesce(p_batch_size, 25);
end $$;

-- Background Worker Mark Notification Sent
create or replace function app.mark_notification_sent(
  p_notification_id uuid,
  p_error           text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_office();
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

-- ------------------------------------------------- invoice delivery trigger --

create or replace function control.invoice_notification_queue()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Stage 4: Order Delivered & Invoiced Notification to Salon Members
  insert into control.notification_queue (
    event_kind, recipient_role, recipient_id, recipient_email, subject, body_text, metadata
  )
  select
    'order_delivered_confirmation',
    'salon',
    m.user_id,
    m.email,
    format('Order Delivered: Invoice %s', new.number),
    format('Your order #%s has been delivered. Invoice #%s (Rs %s) is available on your portal.', upper(left(new.order_id::text, 8)), new.number, (new.total_paisa / 100)::text),
    jsonb_build_object(
      'order_id', new.order_id,
      'invoice_id', new.id,
      'invoice_number', new.number,
      'total_paisa', new.total_paisa,
      'salon_id', new.salon_id
    )
  from public.salon_membership m
  where m.salon_id = new.salon_id and m.status <> 'revoked';

  return new;
end $$;

drop trigger if exists invoice_notification_queue_trg on public.invoice;
create trigger invoice_notification_queue_trg
  after insert on public.invoice
  for each row execute function control.invoice_notification_queue();

revoke execute on function control.invoice_notification_queue()
  from public, anon, authenticated, service_role;

-- ------------------------------------------------------------- grants -------

revoke all on table control.order_action_token from public, anon, authenticated;
revoke all on table control.notification_queue from public, anon, authenticated;

grant execute on function app.salon_submit_order_request(uuid, jsonb, text) to authenticated;
grant execute on function app.owner_approve_order_via_token(uuid, text, public.plan_code, uuid) to authenticated, anon;
grant execute on function app.salon_order_lifecycle_steps(uuid) to authenticated;
grant execute on function app.get_pending_notifications(integer) to authenticated;
grant execute on function app.mark_notification_sent(uuid, text) to authenticated;
