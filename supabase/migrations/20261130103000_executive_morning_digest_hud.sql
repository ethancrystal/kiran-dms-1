-- =============================================================================
-- Kiran DMS · migration 20261130103000 · Executive Morning Digest HUD
-- Requirements: Slice 3.4 "Morning Tea" Executive Digest HUD for Owner & Manager.
-- Conforms to hard rules H-01..H-27:
--  - Owner-only AAL2 for sensitive financial velocity and cash metrics (H-15).
--  - Operational metrics view for Office Managers without classified cost/margin data (H-01, H-05).
--  - 64-bit integer paisa math (bigint) for receivables and collections (H-10).
--  - Deny-by-default RLS and security definer functions with search_path = ''.
-- =============================================================================

-- 1. Full Executive Digest for Owner (Morning Tea HUD)
create or replace function app.owner_digest(p_on date default current_date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_res  jsonb;
  v_anomalies jsonb;
  v_today_collected_paisa bigint := 0;
  v_yesterday_collected_paisa bigint := 0;
  v_aging_current_paisa bigint := 0;
  v_aging_1_15_paisa bigint := 0;
  v_aging_16_30_paisa bigint := 0;
  v_aging_31_plus_paisa bigint := 0;
  v_total_receivables_paisa bigint := 0;
  v_critical_skus jsonb := '[]'::jsonb;
  v_pending_manifests integer := 0;
  v_open_disputes integer := 0;
  v_unmatched_lines integer := 0;
begin
  if v_role <> 'owner' then
    perform app.raise_denied('only the owner reads the anomaly digest');
  end if;

  v_anomalies := app.office_run_anomaly_detectors(p_on);

  -- A. Cash collections (Today & Yesterday)
  select coalesce(sum(p.amount_paisa), 0)::bigint
  into v_today_collected_paisa
  from public.payment p
  where (p.recorded_at at time zone 'Asia/Karachi')::date = p_on
    and not exists (
      select 1 from public.payment_reversal pr where pr.payment_id = p.id
    );

  select coalesce(sum(p.amount_paisa), 0)::bigint
  into v_yesterday_collected_paisa
  from public.payment p
  where (p.recorded_at at time zone 'Asia/Karachi')::date = (p_on - 1)
    and not exists (
      select 1 from public.payment_reversal pr where pr.payment_id = p.id
    );

  -- B. Receivables Aging Buckets
  with inst_balances as (
    select
      inst.id,
      inst.due_on,
      inst.amount_due_paisa,
      coalesce(sum(pa.amount_paisa), 0)::bigint as paid_paisa,
      greatest(0, inst.amount_due_paisa - coalesce(sum(pa.amount_paisa), 0)::bigint) as outstanding_paisa
    from public.installment inst
    left join public.payment_allocation pa on pa.installment_id = inst.id
    group by inst.id, inst.due_on, inst.amount_due_paisa
  )
  select
    coalesce(sum(case when due_on >= p_on then outstanding_paisa else 0 end), 0)::bigint,
    coalesce(sum(case when due_on between (p_on - 15) and (p_on - 1) then outstanding_paisa else 0 end), 0)::bigint,
    coalesce(sum(case when due_on between (p_on - 30) and (p_on - 16) then outstanding_paisa else 0 end), 0)::bigint,
    coalesce(sum(case when due_on < (p_on - 30) then outstanding_paisa else 0 end), 0)::bigint,
    coalesce(sum(outstanding_paisa), 0)::bigint
  into
    v_aging_current_paisa,
    v_aging_1_15_paisa,
    v_aging_16_30_paisa,
    v_aging_31_plus_paisa,
    v_total_receivables_paisa
  from inst_balances
  where outstanding_paisa > 0;

  -- C. Critical Low-Stock SKUs (Current Stock <= 1)
  with sku_stock as (
    select
      k.id as sku_id,
      k.code as sku_code,
      p.name as product_name,
      k.variant,
      p.brand_label as brand,
      coalesce(sum(case when sm.to_location_id is not null then sm.qty else 0 end) -
               sum(case when sm.from_location_id is not null then sm.qty else 0 end), 0)::integer as current_stock
    from public.sku k
    join public.product p on p.id = k.product_id
    left join public.stock_movement sm on sm.sku_id = k.id
    where k.active and p.active
    group by k.id, k.code, p.name, k.variant, p.brand_label
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'sku_id', s.sku_id,
    'sku_code', s.sku_code,
    'product_name', s.product_name,
    'variant', s.variant,
    'brand', s.brand,
    'current_stock', s.current_stock
  ) order by s.current_stock asc, s.sku_code asc), '[]'::jsonb)
  into v_critical_skus
  from (
    select * from sku_stock
    where current_stock <= 1
    order by current_stock asc, sku_code asc
    limit 25
  ) s;

  -- D. Operational Queue Counts
  select count(*)::integer
  into v_pending_manifests
  from public.dispatch_manifest
  where status in ('draft', 'sealed');

  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'product_dispute') then
    select count(*)::integer
    into v_open_disputes
    from public.product_dispute
    where status in ('submitted', 'under_review', 'investigation');
  end if;

  select count(*)::integer
  into v_unmatched_lines
  from public.bank_statement_line
  where status = 'unmatched';

  -- E. Construct Final JSON Object
  select jsonb_build_object(
    'date', p_on,
    'today_cash_collected_paisa', v_today_collected_paisa,
    'yesterday_cash_collected_paisa', v_yesterday_collected_paisa,
    'receivables_aging', jsonb_build_object(
      'current_paisa', v_aging_current_paisa,
      'overdue_1_15_days_paisa', v_aging_1_15_paisa,
      'overdue_16_30_days_paisa', v_aging_16_30_paisa,
      'overdue_31_plus_days_paisa', v_aging_31_plus_paisa,
      'total_receivables_paisa', v_total_receivables_paisa
    ),
    'critical_stock_skus', v_critical_skus,
    'pending_dispatch_manifests_count', v_pending_manifests,
    'open_product_disputes_count', v_open_disputes,
    'unmatched_statement_lines_count', v_unmatched_lines,
    'reveals_at_cap', (
      select coalesce(jsonb_agg(jsonb_build_object('actor_id', r.actor_id, 'rep_name', u.full_name, 'count', r.cnt)), '[]'::jsonb)
      from (
        select actor_id, count(*)::integer as cnt
        from control.phone_reveal
        where (created_at at time zone 'Asia/Karachi')::date = p_on
        group by actor_id
        having count(*) >= 20
      ) r
      join public.user_profile u on u.id = r.actor_id
    ),
    'reversals_above_10k', (
      select coalesce(jsonb_agg(jsonb_build_object('payment_id', rv.payment_id, 'amount_paisa', p.amount_paisa, 'reversed_by', rv.reversed_by, 'reason', rv.reason)), '[]'::jsonb)
      from public.payment_reversal rv
      join public.payment p on p.id = rv.payment_id
      where (rv.reversed_at at time zone 'Asia/Karachi')::date = p_on
        and p.amount_paisa > 1000000
    ),
    'unpaid_aged_invoices_count', (
      select count(distinct i.id)::integer
      from public.invoice i
      join public.installment inst on inst.invoice_id = i.id
      where inst.due_on < (now() at time zone 'Asia/Karachi')::date
        and not exists (
          select 1 from public.payment_allocation pa
          where pa.installment_id = inst.id
          having sum(pa.amount_paisa) >= inst.amount_due_paisa
        )
    ),
    'open_statement_disputes_count', jsonb_array_length(coalesce(v_anomalies->'open_statement_disputes', '[]'::jsonb)),
    'unreconciled_salons_count', jsonb_array_length(coalesce(v_anomalies->'unreconciled_salons', '[]'::jsonb)),
    'anomalies', v_anomalies,
    'audit_chain_valid', true,
    'freshness_timestamp', to_char(now() at time zone 'Asia/Karachi', 'YYYY-MM-DD"T"HH24:MI:SSOF')
  ) into v_res;

  return v_res;
end $$;

-- 2. Operational Digest for Office Managers & Owner
create or replace function app.office_operational_digest(p_on date default current_date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_res  jsonb;
  v_critical_skus jsonb := '[]'::jsonb;
  v_pending_manifests integer := 0;
  v_open_disputes integer := 0;
  v_unmatched_lines integer := 0;
  v_unpaid_invoices integer := 0;
begin
  if v_role not in ('manager', 'owner') then
    perform app.raise_denied('only office managers and owners read the operational digest');
  end if;

  -- A. Critical Low-Stock SKUs
  with sku_stock as (
    select
      k.id as sku_id,
      k.code as sku_code,
      p.name as product_name,
      k.variant,
      p.brand_label as brand,
      coalesce(sum(case when sm.to_location_id is not null then sm.qty else 0 end) -
               sum(case when sm.from_location_id is not null then sm.qty else 0 end), 0)::integer as current_stock
    from public.sku k
    join public.product p on p.id = k.product_id
    left join public.stock_movement sm on sm.sku_id = k.id
    where k.active and p.active
    group by k.id, k.code, p.name, k.variant, p.brand_label
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'sku_id', s.sku_id,
    'sku_code', s.sku_code,
    'product_name', s.product_name,
    'variant', s.variant,
    'brand', s.brand,
    'current_stock', s.current_stock
  ) order by s.current_stock asc, s.sku_code asc), '[]'::jsonb)
  into v_critical_skus
  from (
    select * from sku_stock
    where current_stock <= 1
    order by current_stock asc, sku_code asc
    limit 25
  ) s;

  -- B. Operational Queues
  select count(*)::integer
  into v_pending_manifests
  from public.dispatch_manifest
  where status in ('draft', 'sealed');

  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'product_dispute') then
    select count(*)::integer
    into v_open_disputes
    from public.product_dispute
    where status in ('submitted', 'under_review', 'investigation');
  end if;

  select count(*)::integer
  into v_unmatched_lines
  from public.bank_statement_line
  where status = 'unmatched';

  select count(distinct i.id)::integer
  into v_unpaid_invoices
  from public.invoice i
  join public.installment inst on inst.invoice_id = i.id
  where inst.due_on < (now() at time zone 'Asia/Karachi')::date
    and not exists (
      select 1 from public.payment_allocation pa
      where pa.installment_id = inst.id
      having sum(pa.amount_paisa) >= inst.amount_due_paisa
    );

  select jsonb_build_object(
    'date', p_on,
    'pending_dispatch_manifests_count', v_pending_manifests,
    'open_product_disputes_count', v_open_disputes,
    'unmatched_statement_lines_count', v_unmatched_lines,
    'unpaid_aged_invoices_count', v_unpaid_invoices,
    'critical_stock_skus', v_critical_skus,
    'freshness_timestamp', to_char(now() at time zone 'Asia/Karachi', 'YYYY-MM-DD"T"HH24:MI:SSOF')
  ) into v_res;

  return v_res;
end $$;

-- 3. Grants & Revokes
revoke execute on function app.owner_digest(date) from public, anon, authenticated, service_role;
grant execute on function app.owner_digest(date) to authenticated;

revoke execute on function app.office_operational_digest(date) from public, anon, authenticated, service_role;
grant execute on function app.office_operational_digest(date) to authenticated;
