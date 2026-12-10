-- Stockout capture, derived order reservations, and office reconciliation.
-- Reservations are derived from confirmed sales_order lines less delivery_line
-- quantities; stock_movement remains the sole physical-balance ledger.

alter table public.demand_signal
  add column capture_channel public.order_channel,
  add column captured_salon_member_id uuid references public.salon_membership(id);

alter table public.demand_signal
  alter column captured_by drop not null,
  add constraint demand_signal_captured_actor
    check ((captured_by is not null) <> (captured_salon_member_id is not null));

alter table public.sales_order
  add column stock_hold text;

alter table public.sales_order
  add constraint sales_order_stock_hold_shape
  check (stock_hold is null or (stock_hold = 'insufficient_stock' and status = 'draft'));

create table control.owner_stockout_notification (
  demand_signal_id uuid primary key references public.demand_signal(id),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  read_by uuid references public.user_profile(id),
  constraint owner_stockout_notification_read_shape
    check ((read_at is null) = (read_by is null))
);

alter table control.owner_stockout_notification enable row level security;
alter table control.owner_stockout_notification force row level security;
create policy owner_stockout_notification_deny
  on control.owner_stockout_notification for all to authenticated using (false) with check (false);
revoke all on control.owner_stockout_notification from public, anon, authenticated, service_role;

create function control.owner_stockout_notification_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '42501', message = 'stockout notifications cannot be deleted';
  end if;
  if tg_op = 'UPDATE' then
    if new.demand_signal_id is distinct from old.demand_signal_id
       or new.created_at is distinct from old.created_at
       or old.read_at is not null
       or new.read_at is null
       or new.read_by is distinct from auth.uid() then
      raise exception using errcode = '42501', message = 'stockout notification identity is immutable and read state changes once';
    end if;
  elsif new.read_at is not null or new.read_by is not null then
    raise exception using errcode = '42501', message = 'new stockout notifications are unread';
  end if;
  return new;
end
$$;

create trigger owner_stockout_notification_guard
  before insert or update or delete on control.owner_stockout_notification
  for each row execute function control.owner_stockout_notification_guard();
create trigger owner_stockout_notification_no_truncate
  before truncate on control.owner_stockout_notification
  for each statement execute function control.forbid_mutation();
create trigger owner_stockout_notification_audit
  after insert or update or delete on control.owner_stockout_notification
  for each row execute function control.audit_row();

create function app.stockout_key(p_request_id uuid, p_sku_id uuid)
returns uuid
language sql
immutable
set search_path = ''
as $$
  with h as (
    select md5(p_request_id::text || ':' || p_sku_id::text) as value
  )
  select (substr(value, 1, 8) || '-' || substr(value, 9, 4) || '-' || substr(value, 13, 4)
          || '-' || substr(value, 17, 4) || '-' || substr(value, 21, 12))::uuid
  from h
$$;

create function app.lock_inventory_sku(p_sku_id uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('inventory-sku:' || p_sku_id::text, 0))
$$;

create function app.pending_out_excluding_issue(p_location uuid, p_sku uuid, p_issue_id uuid default null)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum((e ->> 'qty')::bigint), 0)
  from public.stock_issue i, jsonb_array_elements(i.lines) e
  where i.status = 'pending'
    and (p_issue_id is null or i.id <> p_issue_id)
    and (e ->> 'sku_id')::uuid = p_sku
    and ((i.direction = 'to_rep' and i.warehouse_id = p_location)
      or (i.direction = 'to_warehouse' and i.bag_id = p_location))
$$;

create function app.reserved_order_qty(p_sku_id uuid, p_exclude_order_id uuid default null)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(greatest(0, l.qty::bigint - coalesce(d.delivered, 0))), 0)
  from public.sales_order o
  join public.sales_order_line l on l.order_id = o.id
  left join lateral (
    select sum(dl.qty)::bigint as delivered
    from public.delivery_line dl
    where dl.order_line_id = l.id
  ) d on true
  where l.sku_id = p_sku_id
    and o.status in ('confirmed', 'partially_delivered')
    and (p_exclude_order_id is null or o.id <> p_exclude_order_id)
$$;

create function app.warehouse_atp(
  p_sku_id uuid,
  p_exclude_order_id uuid default null,
  p_exclude_issue_id uuid default null
)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(
    0,
    coalesce(sum(app.on_hand(l.id, p_sku_id)
                 - app.pending_out_excluding_issue(l.id, p_sku_id, p_exclude_issue_id)), 0)
      - app.reserved_order_qty(p_sku_id, p_exclude_order_id)
  )
  from public.stock_location l
  where l.kind = 'warehouse' and l.active
$$;

create function app.capture_stockout_demand(
  p_client_id uuid,
  p_sku_id uuid,
  p_qty integer,
  p_channel public.order_channel,
  p_salon_id uuid,
  p_source public.demand_source,
  p_source_id uuid
)
returns public.demand_signal
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.demand_signal;
  v_staff_id uuid;
  v_member_id uuid;
begin
  if p_client_id is null or p_sku_id is null or p_qty not between 1 and 10000
     or p_channel is null or p_source is null then
    raise exception using errcode = '22023', message = 'invalid stock availability request';
  end if;

  select * into v from public.demand_signal where client_id = p_client_id;
  if v.id is not null then
    if (v.captured_by = auth.uid() or exists (
          select 1 from public.salon_membership m
          where m.id = v.captured_salon_member_id and m.user_id = auth.uid()
        ))
       and v.sku_id = p_sku_id and v.qty = p_qty
       and v.reason = 'out_of_stock' and v.capture_channel = p_channel
       and v.salon_id is not distinct from p_salon_id
       and v.source = p_source and v.source_id is not distinct from p_source_id then
      return v;
    end if;
    raise exception using errcode = '23505', message = 'client_id already used with different content';
  end if;

  perform app.set_purpose('stockout demand captured');
  select p.id into v_staff_id
  from public.user_profile p
  where p.id = auth.uid();
  if v_staff_id is null then
    select m.id into v_member_id
    from public.salon_membership m
    where m.user_id = auth.uid() and m.salon_id = p_salon_id and m.status = 'active';
    if v_member_id is null then
      perform app.raise_denied('stockout attempt has no active actor membership');
    end if;
  end if;
  insert into public.demand_signal (
    client_id, sku_id, qty, reason, source, outcome, salon_id, source_id,
    captured_by, captured_salon_member_id, capture_channel
  )
  values (
    p_client_id, p_sku_id, p_qty, 'out_of_stock', p_source, 'lost', p_salon_id,
    p_source_id, v_staff_id, v_member_id, p_channel
  )
  returning * into v;

  insert into control.owner_stockout_notification (demand_signal_id)
  values (v.id)
  on conflict (demand_signal_id) do nothing;
  return v;
end
$$;

create function app.request_lines_available(
  p_request_id uuid,
  p_lines jsonb,
  p_channel public.order_channel,
  p_salon_id uuid,
  p_source public.demand_source default 'catalogue_attempt'
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_ok boolean := true;
begin
  if p_request_id is null or p_channel is null or p_source is null then
    raise exception using errcode = '22023', message = 'an availability check needs a request key and channel';
  end if;
  perform app.assert_card_lines(p_lines);
  for r in select * from app.parse_lines(p_lines) order by sku_id loop
    perform app.lock_inventory_sku(r.sku_id);
  end loop;
  for r in select * from app.parse_lines(p_lines) order by sku_id loop
    if app.warehouse_atp(r.sku_id) < r.qty then
      perform app.capture_stockout_demand(
        app.stockout_key(p_request_id, r.sku_id), r.sku_id, r.qty::integer,
        p_channel, p_salon_id, p_source, p_request_id
      );
      v_ok := false;
    end if;
  end loop;
  return v_ok;
end
$$;

create or replace function app.office_list_demand_signals(
  p_limit integer default 100,
  p_offset integer default 0,
  p_reason public.demand_reason default null,
  p_source public.demand_source default null,
  p_sku_id uuid default null,
  p_salon_id uuid default null
)
returns table (
  id uuid,
  client_id uuid,
  sku_id uuid,
  sku_code text,
  variant text,
  product_name text,
  product_group_name text,
  qty integer,
  reason public.demand_reason,
  source public.demand_source,
  outcome public.demand_outcome,
  salon_id uuid,
  salon_name text,
  territory_name text,
  captured_by_name text,
  captured_at_client timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.assert_office();
  return query
  select d.id, d.client_id, d.sku_id, s.code, s.variant, p.name,
         coalesce(pg.name, pg_direct.name), d.qty, d.reason, d.source, d.outcome,
         d.salon_id, sal.name, t.name, coalesce(u.full_name, sm.full_name),
         d.captured_at_client, d.created_at
  from public.demand_signal d
  left join public.sku s on s.id = d.sku_id
  left join public.product p on p.id = s.product_id
  left join public.product_group pg on pg.id = p.product_group_id
  left join public.product_group pg_direct on pg_direct.id = d.product_group_id
  left join public.salon sal on sal.id = d.salon_id
  left join public.area a on a.id = sal.area_id
  left join public.territory t on t.id = a.territory_id
  left join public.user_profile u on u.id = d.captured_by
  left join public.salon_membership sm on sm.id = d.captured_salon_member_id
  where (p_reason is null or d.reason = p_reason)
    and (p_source is null or d.source = p_source)
    and (p_sku_id is null or d.sku_id = p_sku_id)
    and (p_salon_id is null or d.salon_id = p_salon_id)
  order by d.created_at desc
  limit least(coalesce(p_limit, 100), 500)
  offset greatest(coalesce(p_offset, 0), 0);
end
$$;

create function app.check_stock_request(
  p_client_id uuid,
  p_sku_id uuid,
  p_qty integer,
  p_channel public.order_channel,
  p_salon_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
  v_salon_id uuid := p_salon_id;
  v_product_id uuid;
  v_key uuid;
  v_existing public.demand_signal;
begin
  if p_client_id is null or p_sku_id is null or p_qty not between 1 and 10000 then
    raise exception using errcode = '22023', message = 'enter a valid product and whole quantity';
  end if;

  if p_channel = 'salon_portal' then
    v_salon_id := app.assert_salon_member();
    if p_salon_id is not null and p_salon_id <> v_salon_id then
      perform app.raise_denied('this request is for another salon');
    end if;
  elsif p_channel = 'rep_visit' then
    v_role := app.assert_actor_ready();
    if v_role <> 'rep' then perform app.raise_denied('only a rep checks field-order availability'); end if;
    if p_salon_id is not null and not app.rep_can_reach_salon(p_salon_id) then
      perform app.raise_denied('reps check availability only for salons in their own territories');
    end if;
  elsif p_channel = 'office' then
    perform app.assert_office();
  else
    perform app.raise_denied('unsupported order channel');
  end if;

  select k.product_id into v_product_id
  from public.sku k join public.product p on p.id = k.product_id
  where k.id = p_sku_id and k.active and p.active and k.list_price_paisa is not null;
  if v_product_id is null then
    raise exception using errcode = '22023', message = 'this product is not available in the active catalogue';
  end if;

  v_key := app.stockout_key(p_client_id, p_sku_id);
  select * into v_existing from public.demand_signal d where d.client_id = v_key;
  if v_existing.id is not null then
    if (v_existing.captured_by = auth.uid() or exists (
          select 1 from public.salon_membership m
          where m.id = v_existing.captured_salon_member_id and m.user_id = auth.uid()
        ))
       and v_existing.sku_id = p_sku_id and v_existing.qty = p_qty
       and v_existing.capture_channel = p_channel
       and v_existing.salon_id is not distinct from v_salon_id
       and v_existing.source in ('catalogue_attempt', 'order_shortfall')
       and v_existing.source_id is not distinct from p_client_id then
      return jsonb_build_object('available', false, 'message', 'This product is not available in the requested quantity.');
    end if;
    raise exception using errcode = '23505', message = 'client_id already used with different content';
  end if;

  perform app.lock_inventory_sku(p_sku_id);
  if app.warehouse_atp(p_sku_id) < p_qty then
    perform app.capture_stockout_demand(
      v_key, p_sku_id, p_qty, p_channel, v_salon_id, 'catalogue_attempt', p_client_id
    );
    return jsonb_build_object('available', false, 'message', 'This product is not available in the requested quantity.');
  end if;

  return jsonb_build_object('available', true);
end
$$;

-- A confirmed sales_order line is the reservation. Delivery lines reduce it;
-- cancellation removes it. No parallel reservation balance is stored.
create function control.reserve_confirmed_order_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_blocked boolean := false;
begin
  if new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    for r in
      select l.sku_id, l.qty
      from public.sales_order_line l
      where l.order_id = new.id
      order by l.sku_id
    loop
      perform app.lock_inventory_sku(r.sku_id);
    end loop;

    for r in
      select l.sku_id, l.qty
      from public.sales_order_line l
      where l.order_id = new.id
      order by l.sku_id
    loop
      if app.warehouse_atp(r.sku_id) < r.qty then
        perform app.capture_stockout_demand(
          app.stockout_key(new.id, r.sku_id), r.sku_id, r.qty,
          new.source_channel, new.salon_id, 'order_shortfall', new.id
        );
        v_blocked := true;
      end if;
    end loop;

    if v_blocked then
      new.status := 'draft';
      new.confirmed_at := null;
      new.stock_hold := 'insufficient_stock';
    else
      new.stock_hold := null;
    end if;
  end if;
  return new;
end
$$;

create trigger sales_order_stock_reservation
  before update of status on public.sales_order
  for each row execute function control.reserve_confirmed_order_stock();

create or replace function app.evaluate_order(p_order_id uuid)
returns public.sales_order
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.sales_order;
  c record;
  v_exp bigint;
  v_hc text;
  v_hd text;
  a control.approval_request;
  s public.salon;
  v_del integer;
begin
  select * into o from public.sales_order where id = p_order_id for update;
  if o.id is null then raise exception using errcode = '22023', message = 'unknown order'; end if;
  if o.status <> 'draft' then return o; end if;
  perform 1 from public.salon where id = o.salon_id for update;
  c := app.credit_of(o.salon_id);
  v_exp := app.salon_exposure(o.salon_id);
  v_hc := case when o.plan = 'CASH' then null
               when c.blocked then 'blocked'
               when o.plan > c.plan_eligibility then 'plan_not_allowed'
               when v_exp + o.total_paisa > c.credit_limit_paisa then 'over_limit' end;
  if o.discount_paisa > 0 and not o.discount_by_owner then
    select * into a from control.approval_request where id = o.discount_approval_id;
    v_hd := case when a.status = 'approved' and a.kind = 'discount' and a.subject_type = 'sales_order'
                      and a.subject_id = o.id and a.maker_id = o.rep_id
                      and (a.payload ->> 'total_paisa')::bigint = o.total_paisa then null
                 when a.status = 'pending' then 'pending'
                 else 'rejected' end;
  end if;
  update public.sales_order
     set hold_credit = v_hc, hold_discount = v_hd,
         credit_snapshot = jsonb_build_object('plan_eligibility', c.plan_eligibility,
           'credit_limit_paisa', c.credit_limit_paisa, 'blocked', c.blocked,
           'exposure_paisa', v_exp, 'checked_at', now())
   where id = o.id returning * into o;
  if o.hold_discount is null and (o.hold_credit is null or o.credit_override_by is not null) then
    update public.sales_order set status = 'confirmed', confirmed_at = now()
     where id = o.id returning * into o;
    if o.status = 'confirmed' then
      select * into s from public.salon where id = o.salon_id;
      if s.stage in ('prospect', 'visited', 'trial', 'parked', 'dormant', 'at_risk') then
        select count(*) into v_del from public.sales_order x
        where x.salon_id = o.salon_id and x.status in ('delivered', 'closed');
        perform app.move_stage(o.salon_id,
          case when s.stage = 'at_risk' and v_del >= 3 then 'active_regular' else 'active_new' end::public.salon_stage,
          'order', 'order confirmed');
      end if;
    end if;
  end if;
  return o;
end
$$;

-- Serialize stock movements against order confirmation and other outflows.
create or replace function control.stock_movement_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_on_hand bigint;
  v_source_kind public.stock_location_kind;
  v_exclude_issue uuid;
begin
  perform app.lock_inventory_sku(new.sku_id);
  if new.from_location_id is not null then
    select l.kind into v_source_kind
    from public.stock_location l
    where l.id = new.from_location_id
    for update;
    select coalesce(sum(case when m.to_location_id = new.from_location_id then m.qty else -m.qty end), 0)
      into v_on_hand
      from public.stock_movement m
     where m.sku_id = new.sku_id
       and (m.to_location_id = new.from_location_id or m.from_location_id = new.from_location_id);
    if v_on_hand < new.qty then
      raise exception using errcode = '23514', message = 'insufficient stock at the source location';
    end if;
    if v_source_kind = 'warehouse' then
      if new.source_type = 'stock_issue' and new.kind = 'issue_to_rep' then
        v_exclude_issue := new.source_id;
      end if;
      if app.warehouse_atp(new.sku_id, null, v_exclude_issue) < new.qty then
        raise exception using errcode = '23514', message = 'insufficient available warehouse stock';
      end if;
    end if;
  end if;
  return new;
end
$$;

-- Office and customer availability now includes pending issues and confirmed order
-- reservations, while customer-facing RPCs still return only a boolean.
create or replace function app.warehouse_availability()
returns table (sku_id uuid, code text, in_stock boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.user_role() = 'rep' then
    if not app.self_ok() then return; end if;
  else
    perform app.assert_office();
  end if;
  return query
    select s.id, s.code, app.warehouse_atp(s.id) > 0
    from public.sku s
    where s.active
    order by s.code;
end
$$;

create or replace function app.office_warehouse_availability()
returns table (sku_id uuid, code text, available bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.assert_office();
  return query
    select s.id, s.code, app.warehouse_atp(s.id)
    from public.sku s
    where s.active
    order by s.code;
end
$$;

create or replace function app.rep_catalogue_availability()
returns table (
  sku_id uuid,
  code text,
  variant text,
  unit text,
  size_value numeric,
  brand_label text,
  product_name text,
  group_name text,
  list_price_paisa bigint,
  in_stock boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.user_role() = 'rep' then
    if not app.self_ok() then perform app.raise_denied('catalogue availability requires an approved device'); end if;
  else
    perform app.assert_office();
  end if;
  return query
    select k.id, k.code, k.variant, k.unit, k.size_value, p.brand_label, p.name, g.name,
           k.list_price_paisa, app.warehouse_atp(k.id) > 0
    from public.sku k
    join public.product p on p.id = k.product_id
    join public.product_group g on g.id = p.product_group_id
    where k.active and p.active and k.list_price_paisa is not null
    order by p.name, k.code;
end
$$;

create or replace function app.salon_catalogue()
returns table (
  product_id uuid,
  brand_label text,
  product_name text,
  description text,
  image_path text,
  group_name text,
  sku_id uuid,
  code text,
  variant text,
  unit text,
  size_value numeric,
  price_paisa bigint,
  own_price boolean,
  in_stock boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_salon uuid := app.assert_salon_member();
begin
  return query
    select p.id, p.brand_label, p.name, p.description, p.image_path, g.name, k.id, k.code,
           k.variant, k.unit, k.size_value, coalesce(x.price, k.list_price_paisa),
           x.price is not null, app.warehouse_atp(k.id) > 0
    from public.sku k
    join public.product p on p.id = k.product_id
    join public.product_group g on g.id = p.product_group_id
    cross join lateral (select app.salon_price(v_salon, k.id) as price) x
    where k.active and p.active and k.list_price_paisa is not null
    order by p.name, k.code, k.id
    limit 1000;
end
$$;

create function app.owner_unread_stockout_count()
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := app.assert_office();
begin
  if v_role <> 'owner' then perform app.raise_denied('stockout notifications are Owner-only'); end if;
  return (select count(*) from control.owner_stockout_notification n where n.read_at is null);
end
$$;

create function app.owner_stockout_notifications(p_limit integer default 50)
returns table (
  notification_id uuid,
  demand_id uuid,
  sku_id uuid,
  sku_code text,
  product_name text,
  brand_label text,
  product_group text,
  requested_qty integer,
  channel public.order_channel,
  salon_id uuid,
  salon_name text,
  actor_id uuid,
  actor_name text,
  outcome public.demand_outcome,
  created_at timestamptz,
  read_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := app.assert_office();
begin
  if v_role <> 'owner' then perform app.raise_denied('stockout notifications are Owner-only'); end if;
  if p_limit is null or p_limit not between 1 and 200 then
    perform app.raise_denied('notification limit must be from 1 to 200');
  end if;
  return query
    select n.demand_signal_id, d.id, d.sku_id, k.code, p.name, p.brand_label, g.name,
           d.qty, d.capture_channel, d.salon_id, s.name, coalesce(d.captured_by, sm.user_id),
           coalesce(u.full_name, sm.full_name),
           d.outcome, n.created_at, n.read_at
    from control.owner_stockout_notification n
    join public.demand_signal d on d.id = n.demand_signal_id
    left join public.sku k on k.id = d.sku_id
    left join public.product p on p.id = k.product_id
    left join public.product_group g on g.id = p.product_group_id
    left join public.salon s on s.id = d.salon_id
    left join public.user_profile u on u.id = d.captured_by
    left join public.salon_membership sm on sm.id = d.captured_salon_member_id
    order by n.created_at desc, n.demand_signal_id
    limit p_limit;
end
$$;

create function app.owner_mark_stockout_read(p_notification_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := app.assert_office();
  v_read_at timestamptz;
begin
  if v_role <> 'owner' then perform app.raise_denied('stockout notifications are Owner-only'); end if;
  perform app.set_purpose('stockout notification marked read');
  update control.owner_stockout_notification
     set read_at = now(), read_by = auth.uid()
   where demand_signal_id = p_notification_id and read_at is null
   returning read_at into v_read_at;
  if v_read_at is not null then return true; end if;
  return exists (
    select 1 from control.owner_stockout_notification
    where demand_signal_id = p_notification_id and read_at is not null
  );
end
$$;

create function app.office_inventory_sales_report(
  p_from date,
  p_to date,
  p_channel public.order_channel default null,
  p_rep_id uuid default null
)
returns table (
  sku_id uuid,
  sku_code text,
  product_name text,
  brand_label text,
  product_group text,
  channel public.order_channel,
  rep_id uuid,
  rep_name text,
  delivered_units bigint,
  opening_units bigint,
  movement_net_units bigint,
  expected_closing_units bigint,
  physical_at_period_end_units bigint,
  receipts_units bigint,
  returns_to_warehouse_units bigint,
  adjustments_in_units bigint,
  adjustments_out_units bigint,
  damaged_writeoff_units bigint,
  current_physical_units bigint,
  current_reserved_units bigint,
  reserved_at_period_end_units bigint,
  current_available_to_promise bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.assert_office();
  if p_from is null or p_to is null or p_from > p_to or p_to > current_date then
    perform app.raise_denied('choose a valid date range ending today or earlier');
  end if;
  return query
  with wh as (
    select l.id from public.stock_location l where l.kind = 'warehouse' and l.active
  ),
  movement as (
    select m.sku_id,
      coalesce(sum(case when m.created_at::date < p_from then
        (case when m.to_location_id in (select id from wh) then m.qty else 0 end)
        - (case when m.from_location_id in (select id from wh) then m.qty else 0 end)
        else 0 end), 0)::bigint as opening_units,
      coalesce(sum(case when m.created_at::date between p_from and p_to then
        (case when m.to_location_id in (select id from wh) then m.qty else 0 end)
        - (case when m.from_location_id in (select id from wh) then m.qty else 0 end)
        else 0 end), 0)::bigint as movement_net_units,
      coalesce(sum(case when m.created_at::date <= p_to then
        (case when m.to_location_id in (select id from wh) then m.qty else 0 end)
        - (case when m.from_location_id in (select id from wh) then m.qty else 0 end)
        else 0 end), 0)::bigint as physical_at_period_end_units,
      coalesce(sum(case when m.created_at::date between p_from and p_to
        and m.kind = 'receipt' and m.to_location_id in (select id from wh) then m.qty else 0 end), 0)::bigint as receipts_units,
      coalesce(sum(case when m.created_at::date between p_from and p_to
        and m.kind in ('return_in', 'return_to_warehouse')
        and m.to_location_id in (select id from wh) then m.qty else 0 end), 0)::bigint as returns_to_warehouse_units,
      coalesce(sum(case when m.created_at::date between p_from and p_to
        and m.kind = 'adjustment' and m.to_location_id in (select id from wh) then m.qty else 0 end), 0)::bigint as adjustments_in_units,
      coalesce(sum(case when m.created_at::date between p_from and p_to
        and m.kind = 'adjustment' and m.from_location_id in (select id from wh) then m.qty else 0 end), 0)::bigint as adjustments_out_units,
      coalesce(sum(case when m.created_at::date between p_from and p_to
        and m.kind = 'write_off' and m.from_location_id in (select id from wh) then m.qty else 0 end), 0)::bigint as damaged_writeoff_units
    from public.stock_movement m
    where m.from_location_id in (select id from wh) or m.to_location_id in (select id from wh)
    group by m.sku_id
  ),
  deliveries as (
    select dl.sku_id, o.source_channel as channel,
           coalesce(o.assigned_rep_id, o.rep_id) as rep_id,
           sum(dl.qty)::bigint as delivered_units
    from public.delivery_line dl
    join public.delivery d on d.id = dl.delivery_id
    join public.sales_order o on o.id = d.order_id
    where d.delivered_at::date between p_from and p_to
      and (p_channel is null or o.source_channel = p_channel)
      and (p_rep_id is null or coalesce(o.assigned_rep_id, o.rep_id) = p_rep_id)
    group by dl.sku_id, o.source_channel, coalesce(o.assigned_rep_id, o.rep_id)
  ),
  current_stock as (
    select k.id as sku_id,
      coalesce(sum(app.on_hand(wh.id, k.id)), 0)::bigint as physical_units
    from public.sku k cross join wh
    group by k.id
  ),
  reservations_at_end as (
    select l.sku_id,
      coalesce(sum(greatest(0, l.qty::bigint - coalesce(delivered.qty, 0))), 0)::bigint as reserved_units
    from public.sales_order o
    join public.sales_order_line l on l.order_id = o.id
    left join lateral (
      select sum(dl.qty)::bigint as qty
      from public.delivery_line dl
      join public.delivery d on d.id = dl.delivery_id
      where dl.order_line_id = l.id and d.delivered_at::date <= p_to
    ) delivered on true
    where o.confirmed_at is not null
      and o.confirmed_at::date <= p_to
      and (o.cancelled_at is null or o.cancelled_at::date > p_to)
    group by l.sku_id
  )
  select k.id, k.code, p.name, p.brand_label, g.name,
         d.channel, d.rep_id, u.full_name, coalesce(d.delivered_units, 0),
         coalesce(m.opening_units, 0), coalesce(m.movement_net_units, 0),
         coalesce(m.opening_units, 0) + coalesce(m.movement_net_units, 0),
         coalesce(m.physical_at_period_end_units, 0),
         coalesce(m.receipts_units, 0), coalesce(m.returns_to_warehouse_units, 0),
         coalesce(m.adjustments_in_units, 0), coalesce(m.adjustments_out_units, 0),
         coalesce(m.damaged_writeoff_units, 0), coalesce(cs.physical_units, 0),
         app.reserved_order_qty(k.id), coalesce(re.reserved_units, 0), app.warehouse_atp(k.id)
  from public.sku k
  join public.product p on p.id = k.product_id
  join public.product_group g on g.id = p.product_group_id
  left join movement m on m.sku_id = k.id
  left join current_stock cs on cs.sku_id = k.id
  left join deliveries d on d.sku_id = k.id
  left join public.user_profile u on u.id = d.rep_id
  left join reservations_at_end re on re.sku_id = k.id
  where k.active and p.active
    and (p_channel is null or d.channel = p_channel or d.channel is null)
    and (p_rep_id is null or d.rep_id = p_rep_id or d.rep_id is null)
  order by p.name, k.code, d.channel, u.full_name;
end
$$;

-- The stock check and request writer run in one transaction. Replays of an
-- existing request bypass the availability recheck and return the original result.
alter function app.salon_submit_order_request(uuid, jsonb, text)
  rename to salon_submit_order_request_unchecked;
revoke all on function app.salon_submit_order_request_unchecked(uuid, jsonb, text)
  from public, anon, authenticated, service_role;

create function app.salon_submit_order_request(
  p_client_id uuid,
  p_lines jsonb,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_salon uuid := app.assert_salon_member();
  v_ok boolean;
  v_existing public.order_intake_card;
begin
  select * into v_existing from public.order_intake_card where client_id = p_client_id;
  if v_existing.id is not null then
    return app.salon_submit_order_request_unchecked(p_client_id, p_lines, p_note);
  end if;
  perform app.assert_salon_approved(v_salon);
  perform app.assert_card_lines(p_lines);
  v_ok := app.request_lines_available(p_client_id, p_lines, 'salon_portal', v_salon);
  if not v_ok then
    return jsonb_build_object(
      'status', 'unavailable',
      'message', 'One or more requested products are not available in the requested quantity.'
    );
  end if;
  return app.salon_submit_order_request_unchecked(p_client_id, p_lines, p_note);
end
$$;

alter function app.salon_submit_request(uuid, jsonb, text)
  rename to salon_submit_request_unchecked;
revoke all on function app.salon_submit_request_unchecked(uuid, jsonb, text)
  from public, anon, authenticated, service_role;

create function app.salon_submit_request(p_client_id uuid, p_lines jsonb, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_salon uuid := app.assert_salon_member();
  v_ok boolean;
  v_existing public.order_intake_card;
begin
  select * into v_existing from public.order_intake_card where client_id = p_client_id;
  if v_existing.id is not null then
    return app.salon_submit_request_unchecked(p_client_id, p_lines, p_note);
  end if;
  perform app.assert_salon_approved(v_salon);
  perform app.assert_card_lines(p_lines);
  v_ok := app.request_lines_available(p_client_id, p_lines, 'salon_portal', v_salon);
  if not v_ok then
    return jsonb_build_object('status', 'unavailable', 'message', 'One or more requested products are not available in the requested quantity.');
  end if;
  return app.salon_submit_request_unchecked(p_client_id, p_lines, p_note);
end
$$;

alter function app.salon_edit_request(uuid, uuid, jsonb, text)
  rename to salon_edit_request_unchecked;
revoke all on function app.salon_edit_request_unchecked(uuid, uuid, jsonb, text)
  from public, anon, authenticated, service_role;

create function app.salon_edit_request(
  p_client_id uuid,
  p_request_id uuid,
  p_lines jsonb,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_salon uuid := app.assert_salon_member();
  v_ok boolean;
  v_existing public.order_intake_card_version;
  v_card public.order_intake_card;
begin
  select * into v_existing from public.order_intake_card_version where client_id = p_client_id;
  if v_existing.id is not null then
    return app.salon_edit_request_unchecked(p_client_id, p_request_id, p_lines, p_note);
  end if;
  select * into v_card from public.order_intake_card
  where id = p_request_id and submitter_kind = 'salon' and salon_id = v_salon;
  if v_card.id is null then perform app.raise_denied('no such request for your salon'); end if;
  perform app.assert_card_lines(p_lines);
  v_ok := app.request_lines_available(p_client_id, p_lines, 'salon_portal', v_salon);
  if not v_ok then
    return jsonb_build_object('status', 'unavailable', 'message', 'One or more requested products are not available in the requested quantity.');
  end if;
  return app.salon_edit_request_unchecked(p_client_id, p_request_id, p_lines, p_note);
end
$$;

alter function app.rep_create_card(uuid, uuid, text, uuid, jsonb)
  rename to rep_create_card_unchecked;
revoke all on function app.rep_create_card_unchecked(uuid, uuid, text, uuid, jsonb)
  from public, anon, authenticated, service_role;

create function app.rep_create_card(
  p_client_id uuid,
  p_salon_id uuid,
  p_body text,
  p_visit_id uuid default null,
  p_lines jsonb default null
)
returns public.order_intake_card
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_existing public.order_intake_card;
  v_day uuid;
begin
  if v_role <> 'rep' then perform app.raise_denied('only reps save order notes'); end if;
  select * into v_existing from public.order_intake_card where client_id = p_client_id;
  if v_existing.id is not null then
    return app.rep_create_card_unchecked(p_client_id, p_salon_id, p_body, p_visit_id, p_lines);
  end if;
  if p_client_id is null then raise exception using errcode = '22023', message = 'an order note needs a client_id'; end if;
  v_day := app.my_open_day_id();
  if v_day is null then perform app.raise_denied('check in before saving order notes'); end if;
  if not app.rep_can_reach_salon(p_salon_id) then
    perform app.raise_denied('reps save order notes only for salons in their own territories');
  end if;
  perform app.assert_salon_approved(p_salon_id);
  if p_body is null or length(btrim(p_body)) not between 1 and 2000 then
    raise exception using errcode = '22023', message = 'an order note needs a note of 1 to 2000 characters';
  end if;
  if p_visit_id is not null and not exists (
    select 1 from public.visit v where v.id = p_visit_id and v.rep_id = auth.uid()
      and v.salon_id = p_salon_id and v.rep_day_id = v_day
  ) then
    raise exception using errcode = '22023', message = 'the visit must be the rep''s visit to this salon today';
  end if;
  if p_lines is not null then
    perform app.assert_card_lines(p_lines);
    if not app.request_lines_available(p_client_id, p_lines, 'rep_visit', p_salon_id) then
      return null;
    end if;
  end if;
  return app.rep_create_card_unchecked(p_client_id, p_salon_id, p_body, p_visit_id, p_lines);
end
$$;

alter function app.rep_edit_card(uuid, uuid, text, jsonb)
  rename to rep_edit_card_unchecked;
revoke all on function app.rep_edit_card_unchecked(uuid, uuid, text, jsonb)
  from public, anon, authenticated, service_role;

create function app.rep_edit_card(
  p_client_id uuid,
  p_card_id uuid,
  p_body text,
  p_lines jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_card public.order_intake_card;
  v_existing public.order_intake_card_version;
  v_body text := app.blank_to_null(p_body);
begin
  if v_role <> 'rep' then perform app.raise_denied('only reps edit order cards'); end if;
  select * into v_existing from public.order_intake_card_version where client_id = p_client_id;
  if v_existing.id is not null then
    return app.rep_edit_card_unchecked(p_client_id, p_card_id, p_body, p_lines);
  end if;
  select * into v_card from public.order_intake_card
  where id = p_card_id and submitter_kind = 'rep' and rep_id = auth.uid();
  if v_card.id is null or not app.rep_can_reach_salon(v_card.salon_id) then
    perform app.raise_denied('reps edit only their own cards for salons they still cover');
  end if;
  if exists (select 1 from public.order_intake_card_close x where x.card_id = v_card.id) then
    raise exception using errcode = '55000', message = 'this order card was already reviewed or cancelled';
  end if;
  if v_body is null or length(v_body) > 2000 then
    raise exception using errcode = '22023', message = 'an order card needs a note of at most 2000 characters';
  end if;
  if p_lines is not null then
    perform app.assert_card_lines(p_lines);
    if not app.request_lines_available(p_client_id, p_lines, 'rep_visit', v_card.salon_id) then
      return jsonb_build_object('status', 'unavailable', 'message', 'One or more requested products are not available in the requested quantity.');
    end if;
  end if;
  return app.rep_edit_card_unchecked(p_client_id, p_card_id, p_body, p_lines);
end
$$;

alter function app.office_create_order(uuid, uuid, public.plan_code, jsonb, uuid, uuid, integer)
  rename to office_create_order_unchecked;
revoke all on function app.office_create_order_unchecked(uuid, uuid, public.plan_code, jsonb, uuid, uuid, integer)
  from public, anon, authenticated, service_role;

create function app.office_create_order(
  p_client_id uuid,
  p_salon_id uuid,
  p_plan public.plan_code,
  p_lines jsonb,
  p_assigned_rep_id uuid default null,
  p_intake_card_id uuid default null,
  p_card_version integer default null
)
returns public.sales_order
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := app.assert_office();
  v_existing public.sales_order;
  v_card public.order_intake_card;
  v_area_id uuid;
  v_direct_rep uuid;
  v_lines jsonb := p_lines;
  v_stock_lines jsonb;
  v_channel public.order_channel := 'office';
begin
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'an order needs a client_id (idempotency key, H-08)';
  end if;

  select * into v_existing from public.sales_order where client_id = p_client_id;
  if v_existing.id is not null then
    return app.office_create_order_unchecked(
      p_client_id, p_salon_id, p_plan, p_lines, p_assigned_rep_id, p_intake_card_id, p_card_version
    );
  end if;

  if p_intake_card_id is not null then
    select * into v_card
    from public.order_intake_card
    where id = p_intake_card_id
    for update;
    if v_card.id is null then
      raise exception using errcode = '22023', message = 'unknown order card';
    end if;
    if v_card.salon_id is distinct from p_salon_id then
      raise exception using errcode = '22023', message = 'the order card is for another salon';
    end if;
    if exists (select 1 from public.order_intake_card_close x where x.card_id = v_card.id) then
      raise exception using errcode = '55000', message = 'this order card is already closed';
    end if;
    if p_card_version is not null and app.card_version(v_card.id) <> p_card_version then
      raise exception using errcode = '55000', message = 'this request changed after you opened it: reload and check it again';
    end if;
    if v_lines is null then
      v_lines := app.card_order_lines(v_card.id, app.card_version(v_card.id));
    end if;
    if v_card.submitter_kind = 'salon' then
      v_channel := 'salon_portal';
    end if;
  end if;

  select s.area_id into v_area_id from public.salon s where s.id = p_salon_id;
  if not found then
    raise exception using errcode = '22023', message = 'unknown salon';
  end if;
  perform app.assert_salon_approved(p_salon_id);
  v_direct_rep := app.salon_direct_rep(p_salon_id);
  if p_assigned_rep_id is not null and v_direct_rep is not null and p_assigned_rep_id <> v_direct_rep then
    raise exception using errcode = '22023', message = 'this salon is assigned to another rep (D-36)';
  end if;
  if p_assigned_rep_id is not null and not (
       exists (select 1 from public.user_profile u
               where u.id = p_assigned_rep_id and u.role = 'rep' and u.status = 'active')
       and app.rep_holds_salon(p_assigned_rep_id, p_salon_id)) then
    raise exception using errcode = '22023',
      message = 'the assigned rep must be an active rep who covers this salon''s territory';
  end if;

  if jsonb_typeof(v_lines) = 'array' then
    select coalesce(
      jsonb_agg(jsonb_build_object('sku_id', e.val -> 'sku_id', 'qty', e.val -> 'qty') order by e.ord),
      '[]'::jsonb
    )
    into v_stock_lines
    from jsonb_array_elements(v_lines) with ordinality as e(val, ord);
    if not app.request_lines_available(
      p_client_id, v_stock_lines, v_channel, p_salon_id, 'order_shortfall'
    ) then
      return null;
    end if;
  end if;

  return app.office_create_order_unchecked(
    p_client_id, p_salon_id, p_plan, p_lines, p_assigned_rep_id, p_intake_card_id, p_card_version
  );
end
$$;

revoke all on function app.stockout_key(uuid, uuid),
  app.lock_inventory_sku(uuid), app.pending_out_excluding_issue(uuid, uuid, uuid),
  app.reserved_order_qty(uuid, uuid), app.warehouse_atp(uuid, uuid, uuid),
  app.capture_stockout_demand(uuid, uuid, integer, public.order_channel, uuid, public.demand_source, uuid),
  app.request_lines_available(uuid, jsonb, public.order_channel, uuid, public.demand_source),
  control.owner_stockout_notification_guard(), control.reserve_confirmed_order_stock()
  from public, anon, authenticated, service_role;

revoke all on function app.check_stock_request(uuid, uuid, integer, public.order_channel, uuid),
  app.owner_unread_stockout_count(), app.owner_stockout_notifications(integer),
  app.owner_mark_stockout_read(uuid),
  app.office_inventory_sales_report(date, date, public.order_channel, uuid),
  app.salon_submit_order_request(uuid, jsonb, text),
  app.salon_submit_request(uuid, jsonb, text),
  app.salon_edit_request(uuid, uuid, jsonb, text),
  app.rep_create_card(uuid, uuid, text, uuid, jsonb),
  app.rep_edit_card(uuid, uuid, text, jsonb),
  app.office_create_order(uuid, uuid, public.plan_code, jsonb, uuid, uuid, integer)
  from public, anon, authenticated, service_role;

grant execute on function app.check_stock_request(uuid, uuid, integer, public.order_channel, uuid),
  app.owner_unread_stockout_count(), app.owner_stockout_notifications(integer),
  app.owner_mark_stockout_read(uuid),
  app.office_inventory_sales_report(date, date, public.order_channel, uuid)
  to authenticated;

revoke execute on function app.salon_submit_order_request_unchecked(uuid, jsonb, text),
  app.salon_submit_request_unchecked(uuid, jsonb, text),
  app.salon_edit_request_unchecked(uuid, uuid, jsonb, text),
  app.rep_create_card_unchecked(uuid, uuid, text, uuid, jsonb),
  app.rep_edit_card_unchecked(uuid, uuid, text, jsonb),
  app.office_create_order_unchecked(uuid, uuid, public.plan_code, jsonb, uuid, uuid, integer)
  from public, anon, authenticated, service_role;

grant execute on function app.salon_submit_order_request(uuid, jsonb, text),
  app.salon_submit_request(uuid, jsonb, text),
  app.salon_edit_request(uuid, uuid, jsonb, text),
  app.rep_create_card(uuid, uuid, text, uuid, jsonb),
  app.rep_edit_card(uuid, uuid, text, jsonb),
  app.office_create_order(uuid, uuid, public.plan_code, jsonb, uuid, uuid, integer)
  to authenticated;

comment on function app.warehouse_atp(uuid, uuid, uuid) is
  'Internal available-to-promise calculation: active warehouse movement balance less pending issues and confirmed order quantities not yet delivered.';
comment on function app.office_inventory_sales_report(date, date, public.order_channel, uuid) is
  'AAL2 Owner/Manager report of actual delivered units by channel and rep plus period-end movement reconciliation and live reservation/ATP totals.';
comment on table control.owner_stockout_notification is
  'In-app Owner alerts linked to canonical demand_signal rows; no email or SMS dispatch.';
