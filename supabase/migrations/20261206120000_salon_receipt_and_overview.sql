-- -----------------------------------------------------------------------------
-- Migration: 20261206120000_salon_receipt_and_overview.sql
-- 1. Update app.salon_my_account to expose receipt_id in payments list
-- 2. Add app.salon_receipt_document(p_receipt_id uuid) for verifiable salon digital receipts
-- 3. Add app.office_financial_pulse() for real-time overview metrics
-- -----------------------------------------------------------------------------

-- 1. Update app.salon_my_account() to expose receipt_id for each payment
create or replace function app.salon_my_account() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_salon uuid := app.assert_salon_member();
  v_bal   jsonb;
begin
  select jsonb_build_object(
           'invoiced_paisa', coalesce(sum(x.amount_due_paisa), 0)::bigint,
           'paid_paisa', coalesce(sum(x.paid_paisa), 0)::bigint,
           'balance_paisa', coalesce(sum(x.remaining_paisa), 0)::bigint,
           'overdue_paisa', coalesce(sum(x.remaining_paisa) filter (where x.status = 'overdue'), 0)::bigint,
           'next_due_on', min(x.due_on) filter (where x.remaining_paisa > 0))
    into v_bal
  from app.installment_state(v_salon) x;
  return jsonb_build_object(
    'balance', v_bal,
    'installments', coalesce((
      select jsonb_agg(jsonb_build_object('invoice_number', x.invoice_number, 'seq', x.seq, 'of_count', x.of_count,
                                          'due_on', x.due_on, 'amount_due_paisa', x.amount_due_paisa,
                                          'paid_paisa', x.paid_paisa, 'remaining_paisa', x.remaining_paisa,
                                          'status', x.status)
                       order by x.due_on, x.issued_at, x.invoice_number, x.seq)
      from (select * from app.installment_state(v_salon) y where y.remaining_paisa > 0
            order by y.due_on, y.issued_at, y.invoice_number, y.seq limit 50) x), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object('receipt_id', t.id, 'receipt_number', t.number, 'paid_at', t.recorded_at,
                                          'method', t.method, 'amount_paisa', t.amount_paisa)
                       || case when t.reversed then jsonb_build_object('reversed', true) else '{}'::jsonb end
                       order by t.recorded_at desc, t.seq desc)
      from (select r.id, r.number, p.recorded_at, p.method, p.amount_paisa, p.seq,
                   exists (select 1 from public.payment_reversal pr where pr.payment_id = p.id) reversed
            from public.payment p join public.receipt r on r.payment_id = p.id
            where p.salon_id = v_salon
            order by p.recorded_at desc, p.seq desc limit 50) t), '[]'::jsonb));
end $$;

-- 2. Add app.salon_receipt_document for salon member receipt view
create or replace function app.salon_receipt_document(p_receipt_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_salon uuid := app.assert_salon_member();
  r public.receipt;
  p public.payment;
  s public.salon;
begin
  select * into r from public.receipt where id = p_receipt_id;
  if r.id is null or r.salon_id <> v_salon then return null; end if;
  select * into p from public.payment where id = r.payment_id;
  if p.id is null or p.salon_id <> v_salon then return null; end if;
  select * into s from public.salon where id = r.salon_id;

  return jsonb_build_object(
    'version', 1,
    'number', r.number,
    'issued_at', r.issued_at,
    'company', coalesce((select c.value from public.app_config c where c.key = 'company.profile'), '{}'::jsonb),
    'salon', jsonb_build_object('name', s.name),
    'payment', jsonb_build_object('amount_paisa', p.amount_paisa, 'method', p.method, 'bank_name', null,
                                  'bank_reference', null, 'recorded_at', p.recorded_at),
    'allocations', coalesce((
      select jsonb_agg(jsonb_build_object('invoice_number', v.number, 'seq', i.seq, 'of', i.of_count, 'amount_paisa', a.amount_paisa)
                       order by i.due_on, v.issued_at, i.seq)
      from public.payment_allocation a
      join public.installment i on i.id = a.installment_id
      join public.invoice v on v.id = i.invoice_id
      where a.payment_id = p.id), '[]'::jsonb),
    'remaining', coalesce((
      select jsonb_agg(jsonb_build_object('invoice_number', v.number, 'seq', i.seq, 'of', i.of_count, 'due_on', i.due_on,
                                          'remaining_paisa', i.amount_due_paisa - paid.n) order by i.due_on, v.issued_at, i.seq)
      from public.installment i
      join public.invoice v on v.id = i.invoice_id
      cross join lateral (
        select coalesce(sum(a.amount_paisa), 0)::bigint n
        from public.payment_allocation a join public.payment q on q.id = a.payment_id
        where a.installment_id = i.id and q.seq <= p.seq
          and not exists (select 1 from public.payment_reversal pr where pr.payment_id = q.id and pr.reversed_at <= r.issued_at)) paid
      where i.salon_id = p.salon_id and v.issued_at <= r.issued_at and i.amount_due_paisa - paid.n > 0), '[]'::jsonb),
    'notices', jsonb_build_array(
      jsonb_build_object('code', 'only_valid_proof',
        'en', 'This numbered receipt is your only valid proof of payment. A paper receipt is not valid.',
        'ur', 'یہ نمبر والی رسید آپ کی ادائیگی کا واحد درست ثبوت ہے۔ کاغذی رسید درست نہیں۔')))
    || coalesce((select jsonb_build_object('reversed', jsonb_build_object('reversed_at', pr.reversed_at, 'reason', null))
                 from public.payment_reversal pr where pr.payment_id = p.id), '{}'::jsonb);
end $$;

-- 3. Add app.office_financial_pulse() for live dashboard widgets
create or replace function app.office_financial_pulse()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_today date := app.karachi_today();
  v_collected bigint;
  v_overdue_paisa bigint;
  v_overdue_count integer;
  v_low_stock integer;
  v_variance_days integer;
begin
  perform app.assert_office();

  -- 1. Today's collections (unreversed)
  select coalesce(sum(p.amount_paisa), 0)::bigint into v_collected
  from public.payment p
  where (p.recorded_at at time zone 'Asia/Karachi')::date = v_today
    and not exists (select 1 from public.payment_reversal pr where pr.payment_id = p.id);

  -- 2. Overdue receivables & count
  with owed as (
    select i.id,
           greatest(0, i.amount_due_paisa - coalesce(a.paid, 0) - coalesce(wo.written_off, 0) - coalesce(cn.credited, 0))::bigint as remaining
    from public.installment i
    left join lateral (
      select sum(x.amount_paisa) as paid
      from public.payment_allocation x
      where x.installment_id = i.id
        and not exists (select 1 from public.payment_reversal r where r.payment_id = x.payment_id)
    ) a on true
    left join lateral (
      select sum(w.amount_paisa) as written_off
      from public.receivable_writeoff w
      where w.installment_id = i.id
    ) wo on true
    left join lateral (
      select sum(ca.amount_paisa) as credited
      from public.credit_note_allocation ca
      where ca.installment_id = i.id
    ) cn on true
    where i.due_on < v_today
  )
  select coalesce(sum(remaining), 0)::bigint,
         count(*)::integer
    into v_overdue_paisa, v_overdue_count
  from owed
  where remaining > 0;

  -- 3. Low stock active SKUs
  with wh_locs as (
    select id from public.stock_location where kind = 'warehouse' and active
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
  )
  select count(*)::integer into v_low_stock
  from public.sku k
  join public.product p on p.id = k.product_id
  left join public.reorder_rule r on r.sku_id = k.id
  left join wh_stock ws on ws.sku_id = k.id
  where k.active and p.active
    and greatest(0, coalesce(ws.qty, 0)) <= coalesce(r.reorder_point, 5);

  -- 4. Rep days with bag variance units > 0 within last 14 days or currently open
  select count(*)::integer into v_variance_days
  from public.rep_day rd
  where rd.bag_variance_units > 0
    and (rd.status = 'open' or rd.day >= v_today - 14);

  return jsonb_build_object(
    'collected_today_paisa', coalesce(v_collected, 0),
    'overdue_receivables_paisa', coalesce(v_overdue_paisa, 0),
    'overdue_installments_count', coalesce(v_overdue_count, 0),
    'low_stock_count', coalesce(v_low_stock, 0),
    'open_variance_days_count', coalesce(v_variance_days, 0)
  );
end $$;

-- Revoke & grant execute permissions
revoke all on function app.salon_receipt_document(uuid), app.office_financial_pulse() from public, anon, authenticated, service_role;
grant execute on function app.salon_receipt_document(uuid), app.office_financial_pulse() to authenticated;
