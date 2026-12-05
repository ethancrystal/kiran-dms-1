-- =============================================================================
-- Kiran DMS · migration 20261205210000 · Karachi timezone in cycle estimates
-- Origin: AI Studio snapshot file 20261204000000; renumbered so it sorts after
--         every migration already on main and in flight (20261205194500, 20261205200000).
-- Repair: app.calculate_salon_cycle_estimate (20261128140000) cast
--         d.delivered_at_client::date in the PostgreSQL session timezone (UTC in
--         Docker/CI), diverging from app.karachi_today() ((now() at time zone
--         'Asia/Karachi')::date) between 19:00 and 23:59 UTC (00:00-04:59 PKT)
--         and breaking deliveries.test.ts last_order_on = TODAY checks.
-- Security: preserves SECURITY DEFINER, SET search_path = '', and all grants/revokes.
-- =============================================================================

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
    select distinct (coalesce(d.delivered_at_client, d.delivered_at) at time zone 'Asia/Karachi')::date as deliv_date
    from public.delivery d
    join public.delivery_line dl on dl.delivery_id = d.id
    join public.sku k on k.id = dl.sku_id
    join public.product p on p.id = k.product_id
    where d.salon_id = p_salon_id
      and p.product_group_id = p_product_group_id
      and (d.delivered_at_client is not null or d.delivered_at is not null)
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
      and (d.delivered_at_client is not null or d.delivered_at is not null)
  ) loop
    perform app.calculate_salon_cycle_estimate(r.salon_id, r.product_group_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
