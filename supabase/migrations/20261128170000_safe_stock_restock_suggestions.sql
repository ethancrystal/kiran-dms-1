-- =============================================================================
-- Migration: 20261128170000_safe_stock_restock_suggestions.sql
-- Phase 2 Feature: Safe Stock Visibility & Restock Suggestions (INV-07, INV-12).
--
-- 1. public.reorder_rule additions:
--    lead_time_days, safety_stock_units, target_qty, review_period_days,
--    service_factor, last_computed_at.
--
-- 2. app.office_set_sku_safety_policy:
--    Allows owner/manager (AAL2) to configure manual/computed safety parameters
--    per SKU (reorder point, safety buffer, lead time, review period, target stock).
--
-- 3. app.office_compute_safety_stock_and_reorder:
--    Calculates unconstrained demand (outward sales/issues + lost demand signals)
--    and derives safety stock, reorder point and target stock using statistical
--    demand modeling (doc 10 §6).
--
-- 4. app.office_stock_health:
--    Aggregates warehouse, rep bag, quarantine stock, open sales orders,
--    safety buffers, cover days, and health status (stockout, critical, low_stock,
--    healthy, overstocked) with restock purchase suggestions.
--
-- 5. app.rep_catalogue_availability:
--    Provides authenticated field reps with safe aggregate available-to-order
--    warehouse quantities and low-stock indicators without exposing internal bin
--    locations, other rep bag custody, supplier identity or costs (INV-12, SEC-15).
-- =============================================================================

alter table public.reorder_rule
  add column if not exists lead_time_days integer not null default 7 check (lead_time_days between 1 and 180),
  add column if not exists safety_stock_units integer not null default 0 check (safety_stock_units >= 0),
  add column if not exists target_qty integer not null default 0 check (target_qty >= 0),
  add column if not exists review_period_days integer not null default 7 check (review_period_days between 1 and 90),
  add column if not exists service_factor numeric not null default 1.65 check (service_factor >= 1.0 and service_factor <= 3.0),
  add column if not exists last_computed_at timestamptz;

comment on table public.reorder_rule is
  'INV-06, INV-07. Reorder point, safety stock buffer, target stock, and lead time configuration per SKU.';

-- -----------------------------------------------------------------------------
-- 2. app.office_set_sku_safety_policy
-- -----------------------------------------------------------------------------
create or replace function app.office_set_sku_safety_policy(
  p_sku_id uuid,
  p_reorder_point integer,
  p_safety_stock integer default 0,
  p_lead_time_days integer default 7,
  p_review_period_days integer default 7,
  p_target_qty integer default null,
  p_method text default 'manual'
)
returns public.reorder_rule
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_office();
  v_sku  public.sku;
  v_rule public.reorder_rule;
  v_target integer;
begin
  if p_sku_id is null then
    perform app.raise_denied('SKU ID is required');
  end if;
  if p_reorder_point is null or p_reorder_point < 0 then
    perform app.raise_denied('reorder point must be 0 or greater');
  end if;
  if p_safety_stock is null or p_safety_stock < 0 then
    perform app.raise_denied('safety stock must be 0 or greater');
  end if;
  if p_lead_time_days is null or p_lead_time_days < 1 or p_lead_time_days > 180 then
    perform app.raise_denied('lead time days must be between 1 and 180');
  end if;
  if p_review_period_days is null or p_review_period_days < 1 or p_review_period_days > 90 then
    perform app.raise_denied('review period days must be between 1 and 90');
  end if;
  if p_method is null or p_method not in ('manual', 'computed') then
    perform app.raise_denied('method must be manual or computed');
  end if;

  select * into v_sku from public.sku where id = p_sku_id;
  if v_sku.id is null or not v_sku.active then
    perform app.raise_denied('reorder policy requires an active SKU');
  end if;

  v_target := coalesce(p_target_qty, p_reorder_point + greatest(p_safety_stock, 5));
  if v_target < p_reorder_point then
    perform app.raise_denied('target stock cannot be less than reorder point');
  end if;

  insert into public.reorder_rule (
    sku_id, reorder_point, safety_stock_units, lead_time_days, review_period_days,
    target_qty, method, updated_by, updated_at
  ) values (
    p_sku_id, p_reorder_point, p_safety_stock, p_lead_time_days, p_review_period_days,
    v_target, p_method, auth.uid(), now()
  )
  on conflict (sku_id) do update set
    reorder_point = excluded.reorder_point,
    safety_stock_units = excluded.safety_stock_units,
    lead_time_days = excluded.lead_time_days,
    review_period_days = excluded.review_period_days,
    target_qty = excluded.target_qty,
    method = excluded.method,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at
  returning * into v_rule;

  perform app.set_purpose('set stock safety policy for SKU ' || v_sku.code);
  return v_rule;
end $$;

-- -----------------------------------------------------------------------------
-- 3. app.office_compute_safety_stock_and_reorder
-- -----------------------------------------------------------------------------
create or replace function app.office_compute_safety_stock_and_reorder(
  p_history_days integer default 28,
  p_lead_time_days integer default 7,
  p_service_factor numeric default 1.65,
  p_apply boolean default false
)
returns table (
  sku_id uuid,
  code text,
  total_demand bigint,
  avg_daily_demand numeric,
  safety_stock integer,
  reorder_point integer,
  target_stock integer,
  applied boolean
)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_role public.app_role := app.assert_office();
  r record;
  v_calc_daily numeric;
  v_calc_safety integer;
  v_calc_reorder integer;
  v_calc_target integer;
begin
  if p_history_days is null or p_history_days < 7 or p_history_days > 365 then
    perform app.raise_denied('history days must be between 7 and 365');
  end if;
  if p_lead_time_days is null or p_lead_time_days < 1 or p_lead_time_days > 180 then
    perform app.raise_denied('lead time days must be between 1 and 180');
  end if;
  if p_service_factor is null or p_service_factor < 1.0 or p_service_factor > 3.0 then
    perform app.raise_denied('service factor must be between 1.0 and 3.0');
  end if;

  for r in
    with wh as (
      select id from public.stock_location where kind = 'warehouse' and active
    ),
    outward as (
      select m.sku_id, sum(m.qty)::bigint as qty
      from public.stock_movement m
      join wh on wh.id = m.from_location_id
      where m.kind in ('sale', 'sale_to_agent', 'issue_to_rep')
        and m.created_at >= now() - make_interval(days => p_history_days)
      group by m.sku_id
    ),
    lost as (
      select d.sku_id, sum(d.qty)::bigint as qty
      from public.demand_signal d
      where d.sku_id is not null
        and d.reason in ('out_of_stock', 'supply_short')
        and d.created_at >= now() - make_interval(days => p_history_days)
      group by d.sku_id
    )
    select
      s.id as s_id,
      s.code as s_code,
      coalesce(o.qty, 0) + coalesce(l.qty, 0) as s_demand
    from public.sku s
    left join outward o on o.sku_id = s.id
    left join lost l on l.sku_id = s.id
    where s.active
    order by s.code
  loop
    v_calc_daily := round((r.s_demand::numeric / p_history_days::numeric), 3);
    -- Safety stock buffer = service_factor * sqrt(lead_time_days / 7) * max(1, daily_demand * 3.5)
    v_calc_safety := ceil(p_service_factor * sqrt(p_lead_time_days::numeric / 7.0) * greatest(1.0, v_calc_daily * 3.5))::integer;
    v_calc_reorder := ceil(v_calc_daily * p_lead_time_days::numeric)::integer + v_calc_safety;
    v_calc_target := v_calc_reorder + ceil(v_calc_daily * 7.0)::integer;

    if p_apply then
      insert into public.reorder_rule (
        sku_id, reorder_point, safety_stock_units, lead_time_days, review_period_days,
        target_qty, service_factor, method, last_computed_at, updated_by, updated_at
      ) values (
        r.s_id, v_calc_reorder, v_calc_safety, p_lead_time_days, 7,
        v_calc_target, p_service_factor, 'computed', now(), auth.uid(), now()
      )
      on conflict (sku_id) do update set
        reorder_point = excluded.reorder_point,
        safety_stock_units = excluded.safety_stock_units,
        lead_time_days = excluded.lead_time_days,
        review_period_days = excluded.review_period_days,
        target_qty = excluded.target_qty,
        service_factor = excluded.service_factor,
        method = 'computed',
        last_computed_at = now(),
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at;
    end if;

    sku_id := r.s_id;
    code := r.s_code;
    total_demand := r.s_demand;
    avg_daily_demand := v_calc_daily;
    safety_stock := v_calc_safety;
    reorder_point := v_calc_reorder;
    target_stock := v_calc_target;
    applied := p_apply;
    return next;
  end loop;

  if p_apply then
    perform app.set_purpose('computed and applied automated reorder rules across active catalogue');
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 4. app.office_stock_health
-- -----------------------------------------------------------------------------
create or replace function app.office_stock_health(p_history_days integer default 28)
returns table (
  sku_id uuid,
  code text,
  product_name text,
  brand_label text,
  group_name text,
  variant text,
  unit text,
  warehouse_on_hand bigint,
  rep_bags_on_hand bigint,
  quarantine_on_hand bigint,
  total_on_hand bigint,
  open_demand bigint,
  available_to_order bigint,
  reorder_point integer,
  safety_stock integer,
  target_stock integer,
  lead_time_days integer,
  method text,
  last_computed_at timestamptz,
  weekly_avg numeric,
  cover_days numeric,
  health_status text,
  suggested_restock_qty bigint,
  reasoning text
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform app.assert_office();
  if p_history_days is null or p_history_days < 7 or p_history_days > 365 then
    perform app.raise_denied('history days must be between 7 and 365');
  end if;

  return query
  with wh_locs as (
    select id from public.stock_location where kind = 'warehouse' and active
  ),
  rep_locs as (
    select id from public.stock_location where kind = 'rep_bag' and active
  ),
  quar_locs as (
    select id from public.stock_location where kind = 'quarantine' and active
  ),
  outward as (
    select m.sku_id, sum(m.qty)::numeric as qty
    from public.stock_movement m
    join wh_locs on wh_locs.id = m.from_location_id
    where m.kind in ('sale', 'sale_to_agent', 'issue_to_rep')
      and m.created_at >= now() - make_interval(days => p_history_days)
    group by m.sku_id
  ),
  demand as (
    select sol.sku_id, sum(sol.qty - coalesce(d.delivered, 0))::bigint as qty
    from public.sales_order so
    join public.sales_order_line sol on sol.order_id = so.id
    left join (
      select order_line_id, sum(qty) as delivered
      from public.delivery_line
      group by order_line_id
    ) d on d.order_line_id = sol.id
    where so.status in ('confirmed', 'partially_delivered')
    group by sol.sku_id
  ),
  wh_stock as (
    select m.sku_id, sum(
      case
        when m.to_location_id in (select id from wh_locs) then m.qty
        when m.from_location_id in (select id from wh_locs) then -m.qty
        else 0
      end
    )::bigint as qty
    from public.stock_movement m
    where m.to_location_id in (select id from wh_locs)
       or m.from_location_id in (select id from wh_locs)
    group by m.sku_id
  ),
  rep_stock as (
    select m.sku_id, sum(
      case
        when m.to_location_id in (select id from rep_locs) then m.qty
        when m.from_location_id in (select id from rep_locs) then -m.qty
        else 0
      end
    )::bigint as qty
    from public.stock_movement m
    where m.to_location_id in (select id from rep_locs)
       or m.from_location_id in (select id from rep_locs)
    group by m.sku_id
  ),
  quar_stock as (
    select m.sku_id, sum(
      case
        when m.to_location_id in (select id from quar_locs) then m.qty
        when m.from_location_id in (select id from quar_locs) then -m.qty
        else 0
      end
    )::bigint as qty
    from public.stock_movement m
    where m.to_location_id in (select id from quar_locs)
       or m.from_location_id in (select id from quar_locs)
    group by m.sku_id
  )
  select
    k.id as sku_id,
    k.code,
    p.name as product_name,
    p.brand_label,
    g.name as group_name,
    k.variant,
    k.unit,
    greatest(0, coalesce(ws.qty, 0))::bigint as warehouse_on_hand,
    greatest(0, coalesce(rs.qty, 0))::bigint as rep_bags_on_hand,
    greatest(0, coalesce(qs.qty, 0))::bigint as quarantine_on_hand,
    (greatest(0, coalesce(ws.qty, 0)) + greatest(0, coalesce(rs.qty, 0)))::bigint as total_on_hand,
    coalesce(dm.qty, 0)::bigint as open_demand,
    greatest(0, greatest(0, coalesce(ws.qty, 0)) - coalesce(dm.qty, 0))::bigint as available_to_order,
    coalesce(r.reorder_point, 5)::integer as reorder_point,
    coalesce(r.safety_stock_units, 0)::integer as safety_stock,
    coalesce(r.target_qty, coalesce(r.reorder_point, 5) + 10)::integer as target_stock,
    coalesce(r.lead_time_days, 7)::integer as lead_time_days,
    coalesce(r.method, 'manual') as method,
    r.last_computed_at,
    round(coalesce(ow.qty, 0) / (p_history_days / 7.0), 2) as weekly_avg,
    case
      when coalesce(ow.qty, 0) > 0 then
        round((greatest(0, coalesce(ws.qty, 0)) + greatest(0, coalesce(rs.qty, 0)))::numeric / (coalesce(ow.qty, 0) / p_history_days::numeric), 1)
      else null
    end as cover_days,
    case
      when (greatest(0, coalesce(ws.qty, 0)) + greatest(0, coalesce(rs.qty, 0))) = 0 then 'stockout'
      when greatest(0, coalesce(ws.qty, 0)) <= coalesce(r.safety_stock_units, 0) and coalesce(r.safety_stock_units, 0) > 0 then 'critical'
      when (greatest(0, coalesce(ws.qty, 0)) + greatest(0, coalesce(rs.qty, 0))) <= coalesce(r.reorder_point, 5) then 'low_stock'
      when (coalesce(ow.qty, 0) > 0 and ((greatest(0, coalesce(ws.qty, 0)) + greatest(0, coalesce(rs.qty, 0)))::numeric / (coalesce(ow.qty, 0) / p_history_days::numeric)) > 90.0) then 'overstocked'
      else 'healthy'
    end as health_status,
    greatest(0,
      coalesce(r.target_qty, coalesce(r.reorder_point, 5) + 10)
      - (greatest(0, coalesce(ws.qty, 0)) + greatest(0, coalesce(rs.qty, 0)))
      + coalesce(dm.qty, 0)
    )::bigint as suggested_restock_qty,
    case
      when (greatest(0, coalesce(ws.qty, 0)) + greatest(0, coalesce(rs.qty, 0))) = 0 then
        'Stockout / Maal Khatam: 0 units on hand with ' || coalesce(dm.qty, 0)::text || ' open demand'
      when greatest(0, coalesce(ws.qty, 0)) <= coalesce(r.safety_stock_units, 0) and coalesce(r.safety_stock_units, 0) > 0 then
        'Critical / Khatra: warehouse stock (' || greatest(0, coalesce(ws.qty, 0))::text || ') is at or below safety buffer (' || coalesce(r.safety_stock_units, 0)::text || ')'
      when (greatest(0, coalesce(ws.qty, 0)) + greatest(0, coalesce(rs.qty, 0))) <= coalesce(r.reorder_point, 5) then
        'Low Stock / Thora Maal: total on hand (' || (greatest(0, coalesce(ws.qty, 0)) + greatest(0, coalesce(rs.qty, 0)))::text || ') is at or below reorder point (' || coalesce(r.reorder_point, 5)::text || ')'
      when (coalesce(ow.qty, 0) > 0 and ((greatest(0, coalesce(ws.qty, 0)) + greatest(0, coalesce(rs.qty, 0)))::numeric / (coalesce(ow.qty, 0) / p_history_days::numeric)) > 90.0) then
        'Overstocked / Zyada Maal: stock covers >90 days of sales'
      else
        'Healthy / Baraabar: stock levels normal'
    end as reasoning
  from public.sku k
  join public.product p on p.id = k.product_id
  join public.product_group g on g.id = p.product_group_id
  left join public.reorder_rule r on r.sku_id = k.id
  left join outward ow on ow.sku_id = k.id
  left join demand dm on dm.sku_id = k.id
  left join wh_stock ws on ws.sku_id = k.id
  left join rep_stock rs on rs.sku_id = k.id
  left join quar_stock qs on qs.sku_id = k.id
  where k.active and p.active
  order by
    case
      when (greatest(0, coalesce(ws.qty, 0)) + greatest(0, coalesce(rs.qty, 0))) = 0 then 1
      when greatest(0, coalesce(ws.qty, 0)) <= coalesce(r.safety_stock_units, 0) and coalesce(r.safety_stock_units, 0) > 0 then 2
      when (greatest(0, coalesce(ws.qty, 0)) + greatest(0, coalesce(rs.qty, 0))) <= coalesce(r.reorder_point, 5) then 3
      else 4
    end,
    p.name, k.code;
end $$;

-- -----------------------------------------------------------------------------
-- 5. app.rep_catalogue_availability (INV-12)
-- -----------------------------------------------------------------------------
create or replace function app.rep_catalogue_availability()
returns table (
  sku_id uuid,
  code text,
  variant text,
  brand_label text,
  product_name text,
  group_name text,
  list_price_paisa bigint,
  available_units bigint,
  in_stock boolean,
  is_low_stock boolean
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  -- Allowed for reps with valid active profile and office staff
  if not ((select app.is_rep() and app.self_ok()) or (select app.is_office())) then
    perform app.raise_denied('catalogue availability is restricted to active reps and office');
  end if;

  return query
  with wh_locs as (
    select id from public.stock_location where kind = 'warehouse' and active
  ),
  wh_avail as (
    select
      m.sku_id,
      sum(
        case
          when m.to_location_id in (select id from wh_locs) then m.qty
          when m.from_location_id in (select id from wh_locs) then -m.qty
          else 0
        end
      )::bigint as qty
    from public.stock_movement m
    where m.to_location_id in (select id from wh_locs)
       or m.from_location_id in (select id from wh_locs)
    group by m.sku_id
  ),
  pending_issues as (
    select
      (l->>'sku_id')::uuid as sku_id,
      sum((l->>'qty')::bigint)::bigint as qty
    from public.stock_issue si,
    jsonb_array_elements(si.lines) l
    where si.status = 'pending'
      and si.direction = 'to_rep'
    group by (l->>'sku_id')::uuid
  )
  select
    k.id as sku_id,
    k.code,
    k.variant,
    p.brand_label,
    p.name as product_name,
    g.name as group_name,
    k.list_price_paisa,
    greatest(0, coalesce(wa.qty, 0) - coalesce(pi.qty, 0))::bigint as available_units,
    (greatest(0, coalesce(wa.qty, 0) - coalesce(pi.qty, 0)) > 0) as in_stock,
    (greatest(0, coalesce(wa.qty, 0) - coalesce(pi.qty, 0)) > 0
     and greatest(0, coalesce(wa.qty, 0) - coalesce(pi.qty, 0)) <= coalesce(r.reorder_point, 5)) as is_low_stock
  from public.sku k
  join public.product p on p.id = k.product_id
  join public.product_group g on g.id = p.product_group_id
  left join public.reorder_rule r on r.sku_id = k.id
  left join wh_avail wa on wa.sku_id = k.id
  left join pending_issues pi on pi.sku_id = k.id
  where k.active and p.active and k.list_price_paisa is not null
  order by p.name, k.code;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Privileges and comments
-- -----------------------------------------------------------------------------
revoke all on function
  app.office_set_sku_safety_policy(uuid, integer, integer, integer, integer, integer, text),
  app.office_compute_safety_stock_and_reorder(integer, integer, numeric, boolean),
  app.office_stock_health(integer),
  app.rep_catalogue_availability()
from public, anon, authenticated, service_role;

grant execute on function
  app.office_set_sku_safety_policy(uuid, integer, integer, integer, integer, integer, text),
  app.office_compute_safety_stock_and_reorder(integer, integer, numeric, boolean),
  app.office_stock_health(integer),
  app.rep_catalogue_availability()
to authenticated;

comment on function app.office_set_sku_safety_policy is
  'INV-06, INV-07. Configures SKU safety stock, lead time, reorder point, and review parameters.';
comment on function app.office_compute_safety_stock_and_reorder is
  'INV-07. Calculates statistical safety stock, reorder point and target stock from unconstrained demand.';
comment on function app.office_stock_health is
  'INV-07, INV-12. Stock health, safety buffer alerts, cover days, and purchase restock suggestions for office.';
comment on function app.rep_catalogue_availability is
  'INV-12 (MJ ruling 3). Safe aggregate warehouse availability for authenticated reps without location or supplier leaks.';
