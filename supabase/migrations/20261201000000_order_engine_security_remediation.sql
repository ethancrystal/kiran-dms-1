-- -----------------------------------------------------------------------------
-- 20261201000000_order_engine_security_remediation.sql
-- Order engine security remediation & schema hygiene hardening
-- -----------------------------------------------------------------------------

-- 1. Dynamic revocation of execute from public, anon across all private schemas
--    and altering default privileges (H-08, D-52)
do $$
declare
  r record;
begin
  for r in
    select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'app', 'control', 'vault_api', 'supplier_vault')
      and not (n.nspname = 'storefront' and p.proname in ('catalogue', 'product'))
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke all on function %I.%I(%s) from public, anon;', r.nspname, r.proname, r.args);
  end loop;
end $$;

alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema app revoke execute on functions from public, anon;
alter default privileges in schema control revoke execute on functions from public, anon;
alter default privileges in schema vault_api revoke execute on functions from public, anon;
alter default privileges in schema supplier_vault revoke execute on functions from public, anon;

-- 2. Drop overloads of app.build_order
drop function if exists app.build_order(uuid, uuid, public.plan_code, public.delivery_mode, jsonb, public.order_channel, uuid, uuid, uuid, uuid, uuid, timestamptz, uuid);
drop function if exists app.build_order(uuid, uuid, public.plan_code, public.delivery_mode, jsonb, public.order_channel, uuid, uuid, uuid, uuid, uuid, timestamptz);

-- 3. Recreate canonical 12-argument app.build_order without p_created_by parameter
--    Derives creator from session config 'app.order_token_creator_id' or auth.uid()
create or replace function app.build_order(
  p_client_id uuid,
  p_salon_id uuid,
  p_plan public.plan_code,
  p_delivery_mode public.delivery_mode,
  p_lines jsonb,
  p_channel public.order_channel,
  p_rep_id uuid default null,
  p_rep_day_id uuid default null,
  p_visit_id uuid default null,
  p_assigned_rep_id uuid default null,
  p_intake_card_id uuid default null,
  p_created_at_client timestamptz default null
)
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
  v_created_by uuid := coalesce(nullif(current_setting('app.order_token_creator_id', true), '')::uuid, auth.uid());
  v_by_owner boolean := (app.user_role() = 'owner') or exists (
    select 1 from public.user_profile up where up.id = v_created_by and up.role = 'owner' and up.status = 'active'
  );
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
          p_channel, v_created_by, p_assigned_rep_id, p_intake_card_id, v_disc > 0 and v_by_owner);
  insert into public.sales_order_line (order_id, line_no, sku_id, qty, list_price_paisa, unit_price_paisa, line_total_paisa)
  select v_id, x.ord::integer, x.sku_id, x.qty, x.list_price, x.unit_price, x.qty * x.unit_price
  from (
    select e.ord, k.id as sku_id, (e.val ->> 'qty')::integer as qty, k.list_price_paisa as list_price,
           coalesce((e.val ->> 'unit_price_paisa')::bigint, app.salon_price(p_salon_id, k.id), k.list_price_paisa) as unit_price
    from jsonb_array_elements(p_lines) with ordinality as e(val, ord)
    join public.sku k on k.id = (e.val ->> 'sku_id')::uuid) x;
  return app.evaluate_order(v_id);
end $$;

-- 4. app.build_order is strictly internal — revoke all execution grants
revoke all on function app.build_order(uuid, uuid, public.plan_code, public.delivery_mode, jsonb, public.order_channel, uuid, uuid, uuid, uuid, uuid, timestamptz) from public, anon, authenticated;

-- 5. Recreate app.owner_approve_order_via_token using session config for creator identity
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
  perform set_config('app.order_token_creator_id', t.created_for_user_id::text, true);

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

revoke all on function app.owner_approve_order_via_token(uuid, text, public.plan_code, uuid) from public, anon;
grant execute on function app.owner_approve_order_via_token(uuid, text, public.plan_code, uuid) to authenticated;

-- 6. Ensure control.audit_epoch_seal uses canonical control.forbid_mutation
drop trigger if exists trg_audit_epoch_seal_immutable on control.audit_epoch_seal;
drop trigger if exists trg_audit_epoch_seal_forbid_mutation on control.audit_epoch_seal;
create trigger trg_audit_epoch_seal_forbid_mutation
  before update or delete on control.audit_epoch_seal
  for each row execute function control.forbid_mutation();
drop function if exists control.forbid_audit_epoch_mutation();

-- 7. Audit triggers on control.order_action_token, control.notification_queue, public.salon_group, control.audit_epoch_seal
drop trigger if exists order_action_token_audit_trg on control.order_action_token;
drop trigger if exists audit on control.order_action_token;
create trigger audit
  after insert or update or delete on control.order_action_token
  for each row execute function control.audit_row();

drop trigger if exists notification_queue_audit_trg on control.notification_queue;
drop trigger if exists audit on control.notification_queue;
create trigger audit
  after insert or update or delete on control.notification_queue
  for each row execute function control.audit_row();

drop trigger if exists salon_group_audit_trg on public.salon_group;
drop trigger if exists audit on public.salon_group;
create trigger audit
  after insert or update or delete on public.salon_group
  for each row execute function control.audit_row();

drop trigger if exists audit_epoch_seal_audit_trg on control.audit_epoch_seal;
drop trigger if exists audit on control.audit_epoch_seal;
create trigger audit
  after insert or update or delete on control.audit_epoch_seal
  for each row execute function control.audit_row();

-- 8. Revoke execute on trigger guards from all roles (public, anon, authenticated, service_role)
revoke execute on function control.notification_queue_guard() from public, anon, authenticated, service_role;
revoke execute on function control.order_action_token_guard() from public, anon, authenticated, service_role;
revoke execute on function control.product_dispute_guard() from public, anon, authenticated, service_role;
revoke execute on function control.product_dispute_line_guard() from public, anon, authenticated, service_role;
revoke execute on function control.rep_visit_followup_guard() from public, anon, authenticated, service_role;

-- 9. Table privileges for newly added tables (dispatch_manifest, dispatch_manifest_order, salon_group)
revoke all on public.dispatch_manifest, public.dispatch_manifest_order, public.salon_group from public, anon, authenticated, service_role;
grant select on public.dispatch_manifest, public.dispatch_manifest_order, public.salon_group to authenticated, service_role;
