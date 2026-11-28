-- =============================================================================
-- Kiran DMS · migration 20261128140000 · Automated route generation and cycle engine (P2-01 / P2-02)
-- Requirements: PIP-04 (route days by area), PIP-05 (dynamic repeat-cycle engine from order history),
--               PIP-06 (due-soon, overdue, at-risk transitions), MAP-08 (automated route generation).
-- Docs: 02 (growth pipeline, repeat cycles, routes), 03 (PIP-04..08, MAP-04..08), 11 (Phase 2 Roadmap).
--
-- Append-only / audited: area_route_day, cycle_estimate, route, route_stop.
-- Security: SECURITY DEFINER with search_path = '', strict role/device/AAL2 checks, default revoke.
-- =============================================================================

-- ------------------------------------------------------------------- tables ----
create table if not exists public.area_route_day (
  area_id    uuid not null references public.area (id) on delete cascade,
  weekday    integer not null check (weekday between 1 and 6), -- 1=Monday .. 6=Saturday
  set_by     uuid not null references public.user_profile (id),
  set_at     timestamptz not null default now(),
  primary key (area_id, weekday)
);
comment on table public.area_route_day is
  'PIP-04. Scheduled visiting weekday per area in Karachi work week (1=Monday to 6=Saturday).';

-- ------------------------------------------------------------------- guards ----
create trigger audit after insert or update or delete on public.area_route_day
  for each row execute function control.audit_row();
create trigger no_truncate before truncate on public.area_route_day
  for each statement execute function control.forbid_mutation();

-- ---------------------------------------------------------------------- RLS -----
alter table public.area_route_day enable row level security;
alter table public.area_route_day force  row level security;

create policy area_route_day_select on public.area_route_day for select to authenticated
  using ((select app.is_office()) or (select app.self_ok()));

-- ----------------------------------------------------------------- privileges ----
revoke all on public.area_route_day from public, anon, authenticated, service_role;
grant select on public.area_route_day to authenticated, service_role;

-- ------------------------------------------------------------------ helpers ----
-- Office sets visiting weekdays for an area (Owner or Manager at AAL2)
create or replace function app.office_set_area_route_days(p_area_id uuid, p_weekdays integer[])
returns setof public.area_route_day
language plpgsql security definer set search_path = '' as $$
declare
  v_day integer;
begin
  perform app.assert_office();
  if not exists (select 1 from public.area a where a.id = p_area_id) then
    raise exception using errcode = '22023', message = 'unknown area';
  end if;
  if p_weekdays is not null then
    foreach v_day in array p_weekdays loop
      if v_day not between 1 and 6 then
        raise exception using errcode = '22023', message = 'weekdays must be between 1 (Monday) and 6 (Saturday)';
      end if;
    end loop;
  end if;

  perform app.set_purpose('area route days updated');
  delete from public.area_route_day where area_id = p_area_id;

  if p_weekdays is not null and cardinality(p_weekdays) > 0 then
    return query
    insert into public.area_route_day (area_id, weekday, set_by)
    select distinct p_area_id, d, auth.uid()
    from unnest(p_weekdays) as d
    returning *;
  end if;
end $$;

-- Recalculate cycle estimates dynamically from delivered orders (PIP-05)
create or replace function app.calculate_salon_cycle_estimate(p_salon_id uuid, p_product_group_id uuid)
returns public.cycle_estimate
language plpgsql security definer set search_path = '' as $$
declare
  v_cnt       integer;
  v_first_d   date;
  v_last_d    date;
  v_avg_days  integer;
  v_res       public.cycle_estimate;
begin
  with deliv_dates as (
    select distinct d.delivered_at_client::date as deliv_date
    from public.delivery d
    join public.delivery_line dl on dl.delivery_id = d.id
    join public.sku k on k.id = dl.sku_id
    join public.product p on p.id = k.product_id
    where d.salon_id = p_salon_id
      and p.product_group_id = p_product_group_id
      and d.delivered_at_client is not null
  )
  select count(*), min(deliv_date), max(deliv_date)
  into v_cnt, v_first_d, v_last_d
  from deliv_dates;

  if v_cnt is null or v_cnt = 0 then
    select * into v_res from public.cycle_estimate
    where salon_id = p_salon_id and product_group_id = p_product_group_id;
    return v_res;
  end if;

  if v_cnt >= 2 and v_last_d > v_first_d then
    v_avg_days := round((v_last_d - v_first_d)::numeric / (v_cnt - 1))::integer;
    if v_avg_days < 1 then v_avg_days := 1; end if;
    if v_avg_days > 365 then v_avg_days := 365; end if;
  else
    v_avg_days := null;
  end if;

  insert into public.cycle_estimate as c (salon_id, product_group_id, last_order_on, cycle_days, basis, basis_orders, set_by, set_at)
  values (p_salon_id, p_product_group_id, v_last_d, v_avg_days, 'orders'::public.cycle_basis, v_cnt, auth.uid(), now())
  on conflict (salon_id, product_group_id) do update
    set last_order_on = excluded.last_order_on,
        cycle_days = excluded.cycle_days,
        basis = 'orders'::public.cycle_basis,
        basis_orders = excluded.basis_orders,
        set_by = excluded.set_by,
        set_at = now()
  returning * into v_res;

  return v_res;
end $$;

-- Batch recalculation for all salons or a specific salon
create or replace function app.recalculate_cycle_estimates(p_salon_id uuid default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_count integer := 0;
begin
  perform app.assert_office();
  for r in (
    select distinct d.salon_id, p.product_group_id
    from public.delivery d
    join public.delivery_line dl on dl.delivery_id = d.id
    join public.sku k on k.id = dl.sku_id
    join public.product p on p.id = k.product_id
    where (p_salon_id is null or d.salon_id = p_salon_id)
      and d.delivered_at_client is not null
  ) loop
    perform app.calculate_salon_cycle_estimate(r.salon_id, r.product_group_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- Enhance app.finalise_delivery to recalculate dynamic cycle intervals on delivery
create or replace function app.finalise_delivery(
  p_client_id uuid, p_order_id uuid, p_from_location_id uuid, p_lines jsonb, p_received_by_name text,
  p_lat numeric, p_lng numeric, p_mock_location boolean, p_delivered_at_client timestamptz, p_rep_day_id uuid,
  p_delivered_by uuid, p_delivered_by_role public.app_role)
returns public.invoice
language plpgsql security definer set search_path = '' as $$
declare
  o       public.sales_order;
  s       public.salon;
  d       public.delivery;
  inv     public.invoice;
  v_left  integer;
  v_bad   integer;
  v_sub   bigint;
  v_tot   bigint;
  v_dist  integer;
  v_done  integer;
  v_lines jsonb;
  r_grp   record;
begin
  select * into o from public.sales_order where id = p_order_id for update;
  if o.id is null then raise exception using errcode = '22023', message = 'unknown order'; end if;
  if o.status not in ('confirmed', 'partially_delivered') then
    raise exception using errcode = '22023', message = 'only a confirmed order is delivered (ORD-03)';
  end if;
  if length(btrim(coalesce(p_received_by_name, ''))) not between 2 and 80 then
    raise exception using errcode = '22023', message = 'the name of the person who received the goods is required (MJ L-0163)';
  end if;
  if p_lines is null then
    select jsonb_agg(jsonb_build_object('order_line_id', x.order_line_id, 'sku_id', x.sku_id, 'qty', x.remaining,
                                        'list_price_paisa', x.list_price_paisa, 'unit_price_paisa', x.unit_price_paisa))
      into v_lines
    from app.order_lines_left(o.id) x where x.remaining > 0;
  else
    select count(*) into v_bad
    from app.parse_lines(p_lines) p
    left join app.order_lines_left(o.id) x on x.sku_id = p.sku_id
    where x.order_line_id is null or p.qty > x.remaining;
    if v_bad > 0 then
      raise exception using errcode = '22023', message = 'every line must be a SKU of this order, at most what is left to deliver';
    end if;
    select jsonb_agg(jsonb_build_object('order_line_id', x.order_line_id, 'sku_id', x.sku_id, 'qty', p.qty,
                                        'list_price_paisa', x.list_price_paisa, 'unit_price_paisa', x.unit_price_paisa))
      into v_lines
    from app.parse_lines(p_lines) p join app.order_lines_left(o.id) x on x.sku_id = p.sku_id;
  end if;
  if v_lines is null then
    raise exception using errcode = '22023', message = 'nothing is left to deliver on this order';
  end if;
  if exists (select 1 from jsonb_to_recordset(v_lines) as t(order_line_id uuid, sku_id uuid, qty integer, list_price_paisa bigint, unit_price_paisa bigint)
             where app.on_hand(p_from_location_id, t.sku_id) - app.pending_out(p_from_location_id, t.sku_id) < t.qty) then
    raise exception using errcode = '23514', message = 'insufficient stock at the delivery location (part delivery is allowed)';
  end if;
  select * into s from public.salon where id = o.salon_id;
  if s.lat is not null and p_lat is not null and p_lng is not null then
    v_dist := app.distance_m(s.lat, s.lng, p_lat, p_lng);
  end if;
  select coalesce(sum(t.qty::bigint * t.list_price_paisa), 0), coalesce(sum(t.qty::bigint * t.unit_price_paisa), 0)
    into v_sub, v_tot from jsonb_to_recordset(v_lines) as t(order_line_id uuid, sku_id uuid, qty integer, list_price_paisa bigint, unit_price_paisa bigint);
  select coalesce(sum(x.remaining), 0)::integer into v_left from app.order_lines_left(o.id) x;
  select coalesce(sum(t.qty), 0)::integer into v_done from jsonb_to_recordset(v_lines) as t(order_line_id uuid, sku_id uuid, qty integer, list_price_paisa bigint, unit_price_paisa bigint);

  perform pg_advisory_xact_lock(hashtextextended('payment:' || o.salon_id::text, 0));
  perform app.set_purpose('order delivered');
  insert into public.delivery (client_id, order_id, salon_id, from_location_id, delivered_by, delivered_by_role, rep_day_id,
                               status, received_by_name, lat, lng, distance_from_pin_m, mock_location, delivered_at_client)
  values (p_client_id, o.id, o.salon_id, p_from_location_id, p_delivered_by, p_delivered_by_role, p_rep_day_id,
          case when v_done = v_left then 'full' else 'partial' end::public.delivery_status, btrim(p_received_by_name),
          p_lat, p_lng, v_dist, coalesce(p_mock_location, false), coalesce(p_delivered_at_client, now()))
  returning * into d;
  insert into public.delivery_line (delivery_id, order_line_id, sku_id, qty, list_price_paisa, unit_price_paisa, line_total_paisa)
  select d.id, t.order_line_id, t.sku_id, t.qty, t.list_price_paisa, t.unit_price_paisa, t.qty * t.unit_price_paisa
  from jsonb_to_recordset(v_lines) as t(order_line_id uuid, sku_id uuid, qty integer, list_price_paisa bigint, unit_price_paisa bigint);
  insert into public.stock_movement (client_id, sku_id, qty, from_location_id, kind, source_type, source_id, actor_id)
  select gen_random_uuid(), t.sku_id, t.qty, p_from_location_id, 'sale', 'delivery', d.id, auth.uid()
  from jsonb_to_recordset(v_lines) as t(order_line_id uuid, sku_id uuid, qty integer, list_price_paisa bigint, unit_price_paisa bigint);

  insert into public.invoice (number, delivery_id, order_id, salon_id, rep_id, plan, subtotal_paisa, discount_paisa,
                              total_paisa, issued_by, delivered_by, commission_rep_id, commission_rate_bp)
  values (app.next_doc_number('INV'), d.id, o.id, o.salon_id, coalesce(o.assigned_rep_id, o.rep_id), o.plan, v_sub, v_sub - v_tot, v_tot,
          auth.uid(), p_delivered_by, o.assigned_rep_id, app.commission_rate_for(o.assigned_rep_id, o.salon_id))
  returning * into inv;
  update public.sales_order set status = case when v_done = v_left then 'delivered' else 'partially_delivered' end::public.order_status
   where id = o.id and status is distinct from case when v_done = v_left then 'delivered' else 'partially_delivered' end::public.order_status;

  -- Dynamic PIP-05 repeat-cycle calculation per product group in this delivery
  for r_grp in (
    select distinct p.product_group_id
    from jsonb_to_recordset(v_lines) as t(order_line_id uuid, sku_id uuid, qty integer, list_price_paisa bigint, unit_price_paisa bigint)
    join public.sku k on k.id = t.sku_id
    join public.product p on p.id = k.product_id
  ) loop
    perform app.calculate_salon_cycle_estimate(o.salon_id, r_grp.product_group_id);
  end loop;

  if v_done = v_left and s.stage = 'active_new'
     and (select count(*) from public.sales_order x where x.salon_id = o.salon_id and x.status in ('delivered', 'closed')) >= 3 then
    perform app.move_stage(o.salon_id, 'active_regular', 'order', '3 orders delivered');
  end if;
  return inv;
end $$;

-- -------------------------------------------------------- automated route generation ----
-- Preview daily route candidates (PIP-04, PIP-05, PIP-06, MAP-08)
create or replace function app.preview_daily_route(
  p_rep_id uuid default null,
  p_day date default null,
  p_max_stops integer default 20
)
returns table (
  seq integer,
  salon_id uuid,
  salon_name text,
  area_name text,
  stage public.salon_stage,
  reason public.route_stop_reason,
  priority_score integer,
  lat numeric,
  lng numeric,
  next_due_on date,
  overdue_amount_paisa bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_rep_id uuid := coalesce(p_rep_id, auth.uid());
  v_role public.app_role;
  v_day  date := coalesce(p_day, app.karachi_today());
  v_limit integer := least(greatest(coalesce(p_max_stops, 20), 1), 50);
begin
  if app.is_office() then
    v_role := 'manager';
  elsif app.self_ok() and app.user_role() = 'rep' and v_rep_id = auth.uid() then
    v_role := 'rep';
  else
    perform app.raise_denied('previewing route requires office role or matching rep');
  end if;

  if not exists (select 1 from public.user_profile u where u.id = v_rep_id and u.role = 'rep' and u.status = 'active') then
    raise exception using errcode = '22023', message = 'rep is unknown or not active';
  end if;

  return query
  with rep_territories as (
    select rt.territory_id
    from public.rep_territory rt
    where rt.rep_id = v_rep_id and rt.to_date is null
  ),
  due_reorders as (
    select
      dl.salon_id,
      dl.salon_name,
      dl.area_name,
      dl.stage,
      case when dl.due_status = 'at_risk' then 'at_risk'::public.route_stop_reason else 'reorder_due'::public.route_stop_reason end as reason,
      case when dl.due_status = 'at_risk' then 100
           when dl.due_status = 'overdue' then 80
           else 65 end as score,
      dl.next_due_on
    from rep_territories rt
    cross join lateral app.due_list(v_day, rt.territory_id) dl
  ),
  overdue_collections as (
    select
      s.id as salon_id,
      s.name as salon_name,
      a.name as area_name,
      s.stage,
      'collection_due'::public.route_stop_reason as reason,
      85 as score,
      null::date as next_due_on,
      sum(i.amount_due_paisa - coalesce(a_paid.paid, 0))::bigint as overdue_paisa
    from public.installment i
    join public.invoice inv on inv.id = i.invoice_id
    join public.salon s on s.id = inv.salon_id
    join public.area a on a.id = s.area_id
    left join lateral (
      select sum(pa.amount_paisa) as paid
      from public.payment_allocation pa
      where pa.installment_id = i.id
    ) a_paid on true
    where i.due_on <= v_day
      and (i.amount_due_paisa - coalesce(a_paid.paid, 0)) > 0
      and a.territory_id in (select territory_id from rep_territories)
      and s.stage not in ('parked')
    group by s.id, s.name, a.name, s.stage
  ),
  area_scheduled as (
    select
      s.id as salon_id,
      s.name as salon_name,
      a.name as area_name,
      s.stage,
      case when s.stage in ('prospect', 'visited') then 'prospect'::public.route_stop_reason else 'manual'::public.route_stop_reason end as reason,
      50 as score,
      null::date as next_due_on
    from public.area_route_day ard
    join public.area a on a.id = ard.area_id
    join public.salon s on s.area_id = a.id
    where ard.weekday = extract(isodow from v_day)::integer
      and a.territory_id in (select territory_id from rep_territories)
      and s.stage not in ('parked', 'blocked')
  ),
  mapped_prospects as (
    select
      s.id as salon_id,
      s.name as salon_name,
      a.name as area_name,
      s.stage,
      'prospect'::public.route_stop_reason as reason,
      35 as score,
      null::date as next_due_on
    from public.salon s
    join public.area a on a.id = s.area_id
    where s.stage in ('prospect', 'visited')
      and a.territory_id in (select territory_id from rep_territories)
  ),
  combined as (
    select d.salon_id, d.salon_name, d.area_name, d.stage, d.reason, d.score, d.next_due_on, 0::bigint as overdue_paisa from due_reorders d
    union all
    select c.salon_id, c.salon_name, c.area_name, c.stage, c.reason, c.score, c.next_due_on, c.overdue_paisa from overdue_collections c
    union all
    select s.salon_id, s.salon_name, s.area_name, s.stage, s.reason, s.score, s.next_due_on, 0::bigint as overdue_paisa from area_scheduled s
    union all
    select p.salon_id, p.salon_name, p.area_name, p.stage, p.reason, p.score, p.next_due_on, 0::bigint as overdue_paisa from mapped_prospects p
  ),
  ranked as (
    select
      c.salon_id,
      c.salon_name,
      c.area_name,
      c.stage,
      c.reason,
      c.score,
      s.lat,
      s.lng,
      c.next_due_on,
      c.overdue_paisa,
      row_number() over (
        partition by c.salon_id
        order by c.score desc, c.next_due_on nulls last
      ) as rn
    from combined c
    join public.salon s on s.id = c.salon_id
  ),
  deduped as (
    select r.* from ranked r where r.rn = 1
  ),
  ordered as (
    select
      row_number() over (
        order by
          d.score desc,
          d.next_due_on nulls last,
          d.area_name asc,
          d.salon_name asc
      )::integer as seq,
      d.salon_id,
      d.salon_name,
      d.area_name,
      d.stage,
      d.reason,
      d.score as priority_score,
      d.lat,
      d.lng,
      d.next_due_on,
      d.overdue_paisa as overdue_amount_paisa
    from deduped d
    limit v_limit
  )
  select * from ordered;
end $$;

-- Automated Route Builder (PIP-03, PIP-04, PIP-08, MAP-08)
create or replace function app.auto_generate_daily_route(
  p_rep_id uuid default null,
  p_day date default null,
  p_max_stops integer default 20
)
returns public.route
language plpgsql security definer set search_path = '' as $$
declare
  v_rep_id uuid := coalesce(p_rep_id, auth.uid());
  v_day   date := coalesce(p_day, app.karachi_today());
  v_role  public.app_role;
  v_route public.route;
  v_limit integer := least(greatest(coalesce(p_max_stops, 20), 1), 50);
begin
  if app.is_office() then
    v_role := 'manager';
  elsif app.self_ok() and app.user_role() = 'rep' and v_rep_id = auth.uid() then
    v_role := 'rep';
    if v_day < app.karachi_today() then
      perform app.raise_denied('a rep cannot generate routes for past days');
    end if;
  else
    perform app.raise_denied('route generation requires office role or matching rep');
  end if;

  if not exists (select 1 from public.user_profile u where u.id = v_rep_id and u.role = 'rep' and u.status = 'active') then
    raise exception using errcode = '22023', message = 'rep is unknown or not active';
  end if;

  if v_day < app.karachi_today() then
    raise exception using errcode = '22023', message = 'routes cannot be generated for past days';
  end if;

  perform app.set_purpose('route generated automatically by system');
  insert into public.route (rep_id, day, generated_by, created_by)
  values (v_rep_id, v_day, 'system'::public.route_source, auth.uid())
  on conflict (rep_id, day) do nothing;

  select * into v_route from public.route where rep_id = v_rep_id and day = v_day for update;
  delete from public.route_stop where route_id = v_route.id;

  insert into public.route_stop (route_id, sequence, salon_id, reason, added_by)
  select
    v_route.id,
    p.seq,
    p.salon_id,
    p.reason,
    auth.uid()
  from app.preview_daily_route(v_rep_id, v_day, v_limit) p;

  return v_route;
end $$;

-- ----------------------------------------------------------------- grants ----
revoke execute on function
  app.office_set_area_route_days(uuid, integer[]),
  app.calculate_salon_cycle_estimate(uuid, uuid),
  app.recalculate_cycle_estimates(uuid),
  app.preview_daily_route(uuid, date, integer),
  app.auto_generate_daily_route(uuid, date, integer)
  from public, anon, authenticated, service_role;

grant execute on function
  app.office_set_area_route_days(uuid, integer[]),
  app.calculate_salon_cycle_estimate(uuid, uuid),
  app.recalculate_cycle_estimates(uuid),
  app.preview_daily_route(uuid, date, integer),
  app.auto_generate_daily_route(uuid, date, integer)
  to authenticated;
