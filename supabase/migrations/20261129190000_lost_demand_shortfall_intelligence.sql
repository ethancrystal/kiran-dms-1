-- =============================================================================
-- Migration: 20261129190000_lost_demand_shortfall_intelligence.sql
-- Module: Inventory & Restocking / Lost Demand & Shortfall Capture Engine (DEM-01 to DEM-03)
--
-- Implements:
-- 1. Automatic Shortfall Capture Engine (DEM-02):
--    - app.record_order_shortfall: records shortfall when order lines are trimmed due to stock.
--    - app.record_delivery_shortfall: records delivery shortfall when stock is short at dispatch.
--    - app.record_bag_load_shortfall: records bag load shortfall when morning issue is trimmed.
-- 2. Lost Demand Analytics & Intelligence Console (DEM-03):
--    - app.office_lost_demand_report: comprehensive aggregation by reason, source, territory,
--      top missing SKUs, estimated lost revenue in paisa, and weekly trends.
--    - app.office_list_demand_signals: filtered paginated feed of raw demand signals with joined details.
--    - app.rep_my_lost_demand: rep feed of demand captured in their territories.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Automatic Order Shortfall Recording (DEM-02)
-- -----------------------------------------------------------------------------
create or replace function app.record_order_shortfall(
  p_client_id uuid,
  p_order_id uuid,
  p_sku_id uuid,
  p_requested_qty integer,
  p_fulfilled_qty integer,
  p_reason public.demand_reason default 'out_of_stock'::public.demand_reason,
  p_outcome public.demand_outcome default 'lost'::public.demand_outcome,
  p_captured_at_client timestamptz default null
)
returns public.demand_signal
language plpgsql security definer set search_path = '' as $$
declare
  v_role       public.app_role := app.assert_actor_ready();
  v_order      public.sales_order;
  v_shortfall  integer;
  v_signal     public.demand_signal;
begin
  if p_client_id is null or p_order_id is null or p_sku_id is null then
    raise exception using errcode = '22023', message = 'p_client_id, p_order_id, and p_sku_id are required';
  end if;

  if p_requested_qty <= p_fulfilled_qty then
    raise exception using errcode = '22023', message = 'requested quantity must exceed fulfilled quantity to record a shortfall';
  end if;

  v_shortfall := p_requested_qty - p_fulfilled_qty;

  -- Idempotency check
  select * into v_signal from public.demand_signal where client_id = p_client_id;
  if v_signal.id is not null then
    if v_signal.source_id = p_order_id and v_signal.sku_id = p_sku_id and v_signal.qty = v_shortfall then
      return v_signal;
    end if;
    raise exception using errcode = '23505', message = 'client_id already used with different content';
  end if;

  select * into v_order from public.sales_order where id = p_order_id;
  if v_order.id is null then
    raise exception using errcode = '22023', message = 'sales order not found';
  end if;

  -- Role authorization: Rep must hold order or office can record
  if v_role = 'rep' then
    if v_order.rep_id is null or v_order.rep_id <> auth.uid() then
      perform app.raise_denied('reps can only record shortfalls on their own orders');
    end if;
    if p_reason = 'supply_short' then
      perform app.raise_denied('reps record out_of_stock; supply shortages are recorded by the office');
    end if;
  else
    perform app.assert_office();
  end if;

  perform app.set_purpose('order shortfall: ' || p_reason::text);

  insert into public.demand_signal (
    client_id, sku_id, product_group_id, qty, reason, source, outcome,
    salon_id, location_id, source_id, captured_by, captured_at_client
  )
  values (
    p_client_id, p_sku_id, null, v_shortfall, p_reason, 'order_shortfall', p_outcome,
    v_order.salon_id, null, p_order_id, auth.uid(), p_captured_at_client
  )
  returning * into v_signal;

  return v_signal;
end;
$$;

comment on function app.record_order_shortfall is
  'DEM-02: Automatically captures unfulfilled demand when an order line cannot be fully supplied.';

grant execute on function app.record_order_shortfall(
  uuid, uuid, uuid, integer, integer, public.demand_reason, public.demand_outcome, timestamptz
) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Automatic Delivery Shortfall Recording (DEM-02)
-- -----------------------------------------------------------------------------
create or replace function app.record_delivery_shortfall(
  p_client_id uuid,
  p_delivery_id uuid,
  p_sku_id uuid,
  p_ordered_qty integer,
  p_delivered_qty integer,
  p_reason public.demand_reason default 'out_of_stock'::public.demand_reason,
  p_outcome public.demand_outcome default 'backordered'::public.demand_outcome,
  p_captured_at_client timestamptz default null
)
returns public.demand_signal
language plpgsql security definer set search_path = '' as $$
declare
  v_role       public.app_role := app.assert_actor_ready();
  v_delivery   public.delivery;
  v_order      public.sales_order;
  v_shortfall  integer;
  v_signal     public.demand_signal;
begin
  if p_client_id is null or p_delivery_id is null or p_sku_id is null then
    raise exception using errcode = '22023', message = 'p_client_id, p_delivery_id, and p_sku_id are required';
  end if;

  if p_ordered_qty <= p_delivered_qty then
    raise exception using errcode = '22023', message = 'ordered quantity must exceed delivered quantity to record a delivery shortfall';
  end if;

  v_shortfall := p_ordered_qty - p_delivered_qty;

  -- Idempotency check
  select * into v_signal from public.demand_signal where client_id = p_client_id;
  if v_signal.id is not null then
    if v_signal.source_id = p_delivery_id and v_signal.sku_id = p_sku_id and v_signal.qty = v_shortfall then
      return v_signal;
    end if;
    raise exception using errcode = '23505', message = 'client_id already used with different content';
  end if;

  select * into v_delivery from public.delivery where id = p_delivery_id;
  if v_delivery.id is null then
    raise exception using errcode = '22023', message = 'delivery record not found';
  end if;

  select * into v_order from public.sales_order where id = v_delivery.order_id;

  -- Role authorization: delivery agent/rep or office
  if v_role = 'rep' then
    if (v_delivery.delivered_by is null or v_delivery.delivered_by <> auth.uid()) and (v_order.id is null or v_order.rep_id is null or v_order.rep_id <> auth.uid()) then
      perform app.raise_denied('reps can only record delivery shortfalls for their deliveries/orders');
    end if;
  else
    perform app.assert_office();
  end if;

  perform app.set_purpose('delivery shortfall: ' || p_reason::text);

  insert into public.demand_signal (
    client_id, sku_id, product_group_id, qty, reason, source, outcome,
    salon_id, location_id, source_id, captured_by, captured_at_client
  )
  values (
    p_client_id, p_sku_id, null, v_shortfall, p_reason, 'delivery_shortfall', p_outcome,
    v_delivery.salon_id, v_delivery.from_location_id, p_delivery_id, auth.uid(), p_captured_at_client
  )
  returning * into v_signal;

  return v_signal;
end;
$$;

comment on function app.record_delivery_shortfall is
  'DEM-02: Automatically captures unfulfilled demand when actual delivery quantity is less than ordered.';

grant execute on function app.record_delivery_shortfall(
  uuid, uuid, uuid, integer, integer, public.demand_reason, public.demand_outcome, timestamptz
) to authenticated;

-- Enhance app.finalise_delivery to automatically capture under-delivered shortfalls (DEM-02)
create or replace function app.finalise_delivery(
  p_client_id uuid, p_order_id uuid, p_from_location_id uuid, p_lines jsonb, p_received_by_name text,
  p_lat numeric, p_lng numeric, p_mock_location boolean, p_delivered_at_client timestamptz, p_rep_day_id uuid,
  p_delivered_by uuid, p_delivered_by_role public.app_role)
returns public.invoice
language plpgsql security definer set search_path = '' as $$
declare
  o           public.sales_order;
  s           public.salon;
  d           public.delivery;
  inv         public.invoice;
  v_left      integer;
  v_bad       integer;
  v_sub       bigint;
  v_tot       bigint;
  v_dist      integer;
  v_done      integer;
  v_lines     jsonb;
  v_pre_left  jsonb;
  r_grp       record;
  r_shortfall record;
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

  -- Capture remaining quantities before delivery_line insertion
  select jsonb_agg(jsonb_build_object('order_line_id', x.order_line_id, 'sku_id', x.sku_id, 'remaining', x.remaining))
    into v_pre_left
  from app.order_lines_left(o.id) x;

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

  -- DEM-02: Automatic shortfall capture for any under-delivered order line
  if v_done < v_left and v_pre_left is not null then
    for r_shortfall in (
      select (p->>'sku_id')::uuid as sku_id,
             (p->>'remaining')::integer as ordered_qty,
             coalesce(t.qty, 0) as delivered_qty
      from jsonb_array_elements(v_pre_left) p
      left join jsonb_to_recordset(v_lines) as t(order_line_id uuid, sku_id uuid, qty integer, list_price_paisa bigint, unit_price_paisa bigint)
        on t.sku_id = (p->>'sku_id')::uuid
      where coalesce(t.qty, 0) < (p->>'remaining')::integer
    ) loop
      perform app.record_delivery_shortfall(
        gen_random_uuid(),
        d.id,
        r_shortfall.sku_id,
        r_shortfall.ordered_qty,
        r_shortfall.delivered_qty,
        'out_of_stock'::public.demand_reason,
        'backordered'::public.demand_outcome,
        coalesce(p_delivered_at_client, now())
      );
    end loop;
  end if;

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

-- -----------------------------------------------------------------------------
-- 3. Automatic Bag Load Shortfall Recording (DEM-02, INV-11)
-- -----------------------------------------------------------------------------
create or replace function app.record_bag_load_shortfall(
  p_client_id uuid,
  p_stock_issue_id uuid,
  p_sku_id uuid,
  p_needed_qty integer,
  p_issued_qty integer,
  p_reason public.demand_reason default 'supply_short'::public.demand_reason
)
returns public.demand_signal
language plpgsql security definer set search_path = '' as $$
declare
  v_role       public.app_role := app.assert_actor_ready();
  v_issue      public.stock_issue;
  v_shortfall  integer;
  v_signal     public.demand_signal;
begin
  perform app.assert_office();

  if p_client_id is null or p_stock_issue_id is null or p_sku_id is null then
    raise exception using errcode = '22023', message = 'p_client_id, p_stock_issue_id, and p_sku_id are required';
  end if;

  if p_needed_qty <= p_issued_qty then
    raise exception using errcode = '22023', message = 'needed quantity must exceed issued quantity to record a bag load shortfall';
  end if;

  v_shortfall := p_needed_qty - p_issued_qty;

  -- Idempotency check
  select * into v_signal from public.demand_signal where client_id = p_client_id;
  if v_signal.id is not null then
    if v_signal.source_id = p_stock_issue_id and v_signal.sku_id = p_sku_id and v_signal.qty = v_shortfall then
      return v_signal;
    end if;
    raise exception using errcode = '23505', message = 'client_id already used with different content';
  end if;

  select * into v_issue from public.stock_issue where id = p_stock_issue_id;
  if v_issue.id is null then
    raise exception using errcode = '22023', message = 'stock issue not found';
  end if;

  perform app.set_purpose('bag load shortfall: ' || p_reason::text);

  insert into public.demand_signal (
    client_id, sku_id, product_group_id, qty, reason, source, outcome,
    salon_id, location_id, source_id, captured_by, captured_at_client
  )
  values (
    p_client_id, p_sku_id, null, v_shortfall, p_reason, 'bag_load_shortfall', 'lost',
    null, v_issue.bag_id, p_stock_issue_id, auth.uid(), now()
  )
  returning * into v_signal;

  return v_signal;
end;
$$;

comment on function app.record_bag_load_shortfall is
  'DEM-02, INV-11: Records bag load shortfalls when warehouse inventory is insufficient for a rep route.';

grant execute on function app.record_bag_load_shortfall(
  uuid, uuid, uuid, integer, integer, public.demand_reason
) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Lost Demand Analytics & Intelligence Report (DEM-03)
-- -----------------------------------------------------------------------------
create or replace function app.office_lost_demand_report(
  p_from date default null,
  p_to date default null,
  p_product_group_id uuid default null,
  p_territory_id uuid default null
)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_from date := coalesce(p_from, app.karachi_today() - 28);
  v_to   date := coalesce(p_to, app.karachi_today());
  v_total_signals bigint;
  v_total_units bigint;
  v_total_est_paisa bigint;
  v_by_reason jsonb;
  v_by_source jsonb;
  v_top_skus jsonb;
  v_by_territory jsonb;
  v_weekly_trend jsonb;
begin
  perform app.assert_office();

  if v_to < v_from then
    raise exception using errcode = '22023', message = 'p_to date cannot be earlier than p_from date';
  end if;

  -- 1. Totals & Estimated Lost Value
  select
    coalesce(count(d.id), 0),
    coalesce(sum(d.qty), 0),
    coalesce(sum(d.qty * coalesce(s.list_price_paisa, 0)), 0)
  into
    v_total_signals,
    v_total_units,
    v_total_est_paisa
  from public.demand_signal d
  left join public.sku s on s.id = d.sku_id
  left join public.product p on p.id = s.product_id
  left join public.salon sal on sal.id = d.salon_id
  left join public.area a on a.id = sal.area_id
  where (d.created_at::date between v_from and v_to)
    and (p_product_group_id is null or p.product_group_id = p_product_group_id or d.product_group_id = p_product_group_id)
    and (p_territory_id is null or a.territory_id = p_territory_id);

  -- 2. Breakdown By Reason
  select coalesce(jsonb_agg(r_row order by r_row->>'lost_units' desc), '[]'::jsonb)
  into v_by_reason
  from (
    select
      jsonb_build_object(
        'reason', d.reason,
        'signal_count', count(d.id),
        'lost_units', sum(d.qty),
        'est_lost_paisa', coalesce(sum(d.qty * coalesce(s.list_price_paisa, 0)), 0)
      ) as r_row
    from public.demand_signal d
    left join public.sku s on s.id = d.sku_id
    left join public.product p on p.id = s.product_id
    left join public.salon sal on sal.id = d.salon_id
    left join public.area a on a.id = sal.area_id
    where (d.created_at::date between v_from and v_to)
      and (p_product_group_id is null or p.product_group_id = p_product_group_id or d.product_group_id = p_product_group_id)
      and (p_territory_id is null or a.territory_id = p_territory_id)
    group by d.reason
  ) sub;

  -- 3. Breakdown By Source
  select coalesce(jsonb_agg(s_row order by s_row->>'lost_units' desc), '[]'::jsonb)
  into v_by_source
  from (
    select
      jsonb_build_object(
        'source', d.source,
        'signal_count', count(d.id),
        'lost_units', sum(d.qty),
        'est_lost_paisa', coalesce(sum(d.qty * coalesce(s.list_price_paisa, 0)), 0)
      ) as s_row
    from public.demand_signal d
    left join public.sku s on s.id = d.sku_id
    left join public.product p on p.id = s.product_id
    left join public.salon sal on sal.id = d.salon_id
    left join public.area a on a.id = sal.area_id
    where (d.created_at::date between v_from and v_to)
      and (p_product_group_id is null or p.product_group_id = p_product_group_id or d.product_group_id = p_product_group_id)
      and (p_territory_id is null or a.territory_id = p_territory_id)
    group by d.source
  ) sub;

  -- 4. Top 10 Missing SKUs
  select coalesce(jsonb_agg(sku_row order by sku_row->>'lost_units' desc), '[]'::jsonb)
  into v_top_skus
  from (
    select
      jsonb_build_object(
        'sku_id', s.id,
        'sku_code', s.code,
        'variant', s.variant,
        'product_name', p.name,
        'product_group_name', pg.name,
        'list_price_paisa', coalesce(s.list_price_paisa, 0),
        'signal_count', count(d.id),
        'lost_units', sum(d.qty),
        'est_lost_paisa', sum(d.qty * coalesce(s.list_price_paisa, 0))
      ) as sku_row
    from public.demand_signal d
    join public.sku s on s.id = d.sku_id
    join public.product p on p.id = s.product_id
    join public.product_group pg on pg.id = p.product_group_id
    left join public.salon sal on sal.id = d.salon_id
    left join public.area a on a.id = sal.area_id
    where (d.created_at::date between v_from and v_to)
      and (p_product_group_id is null or pg.id = p_product_group_id)
      and (p_territory_id is null or a.territory_id = p_territory_id)
    group by s.id, s.code, s.variant, p.name, pg.name, s.list_price_paisa
    order by sum(d.qty) desc
    limit 10
  ) sub;

  -- 5. Breakdown By Territory
  select coalesce(jsonb_agg(t_row order by t_row->>'lost_units' desc), '[]'::jsonb)
  into v_by_territory
  from (
    select
      jsonb_build_object(
        'territory_id', t.id,
        'territory_name', t.name,
        'signal_count', count(d.id),
        'lost_units', sum(d.qty),
        'est_lost_paisa', coalesce(sum(d.qty * coalesce(s.list_price_paisa, 0)), 0)
      ) as t_row
    from public.demand_signal d
    join public.salon sal on sal.id = d.salon_id
    join public.area a on a.id = sal.area_id
    join public.territory t on t.id = a.territory_id
    left join public.sku s on s.id = d.sku_id
    left join public.product p on p.id = s.product_id
    where (d.created_at::date between v_from and v_to)
      and (p_product_group_id is null or p.product_group_id = p_product_group_id or d.product_group_id = p_product_group_id)
      and (p_territory_id is null or t.id = p_territory_id)
    group by t.id, t.name
  ) sub;

  -- 6. Weekly Trend (last N weeks)
  select coalesce(jsonb_agg(w_row order by w_row->>'week_start' asc), '[]'::jsonb)
  into v_weekly_trend
  from (
    select
      jsonb_build_object(
        'week_start', date_trunc('week', d.created_at)::date,
        'signal_count', count(d.id),
        'lost_units', sum(d.qty),
        'est_lost_paisa', coalesce(sum(d.qty * coalesce(s.list_price_paisa, 0)), 0)
      ) as w_row
    from public.demand_signal d
    left join public.sku s on s.id = d.sku_id
    left join public.product p on p.id = s.product_id
    left join public.salon sal on sal.id = d.salon_id
    left join public.area a on a.id = sal.area_id
    where (d.created_at::date between v_from and v_to)
      and (p_product_group_id is null or p.product_group_id = p_product_group_id or d.product_group_id = p_product_group_id)
      and (p_territory_id is null or a.territory_id = p_territory_id)
    group by date_trunc('week', d.created_at)::date
  ) sub;

  return jsonb_build_object(
    'period_start', v_from,
    'period_end', v_to,
    'total_signals', v_total_signals,
    'total_lost_units', v_total_units,
    'total_estimated_lost_paisa', v_total_est_paisa,
    'by_reason', v_by_reason,
    'by_source', v_by_source,
    'top_skus', v_top_skus,
    'by_territory', v_by_territory,
    'weekly_trend', v_weekly_trend
  );
end;
$$;

comment on function app.office_lost_demand_report is
  'DEM-03: Aggregated unconstrained lost demand analytics for office forecasting and restock optimization.';

grant execute on function app.office_lost_demand_report(
  date, date, uuid, uuid
) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Paginated Office Demand Feed (DEM-03)
-- -----------------------------------------------------------------------------
create or replace function app.office_list_demand_signals(
  p_limit integer default 100,
  p_offset integer default 0,
  p_reason public.demand_reason default null,
  p_source public.demand_source default null,
  p_sku_id uuid default null,
  p_salon_id uuid default null
)
returns table (
  id                 uuid,
  client_id          uuid,
  sku_id             uuid,
  sku_code           text,
  variant            text,
  product_name       text,
  product_group_name text,
  qty                integer,
  reason             public.demand_reason,
  source             public.demand_source,
  outcome            public.demand_outcome,
  salon_id           uuid,
  salon_name         text,
  territory_name     text,
  captured_by_name   text,
  captured_at_client timestamptz,
  created_at         timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_office();

  return query
  select
    d.id,
    d.client_id,
    d.sku_id,
    s.code as sku_code,
    s.variant,
    p.name as product_name,
    coalesce(pg.name, pg_direct.name) as product_group_name,
    d.qty,
    d.reason,
    d.source,
    d.outcome,
    d.salon_id,
    sal.name as salon_name,
    t.name as territory_name,
    u.full_name as captured_by_name,
    d.captured_at_client,
    d.created_at
  from public.demand_signal d
  left join public.sku s on s.id = d.sku_id
  left join public.product p on p.id = s.product_id
  left join public.product_group pg on pg.id = p.product_group_id
  left join public.product_group pg_direct on pg_direct.id = d.product_group_id
  left join public.salon sal on sal.id = d.salon_id
  left join public.area a on a.id = sal.area_id
  left join public.territory t on t.id = a.territory_id
  join public.user_profile u on u.id = d.captured_by
  where (p_reason is null or d.reason = p_reason)
    and (p_source is null or d.source = p_source)
    and (p_sku_id is null or d.sku_id = p_sku_id)
    and (p_salon_id is null or d.salon_id = p_salon_id)
  order by d.created_at desc
  limit least(coalesce(p_limit, 100), 500)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

comment on function app.office_list_demand_signals is
  'DEM-03: Filterable feed of raw demand signals with joined catalogue and salon metadata.';

grant execute on function app.office_list_demand_signals(
  integer, integer, public.demand_reason, public.demand_source, uuid, uuid
) to authenticated;
