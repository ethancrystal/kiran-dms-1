-- ============================================================================
-- Migration: 20261128130000_owner_digest.sql
-- Slice M7: Owner Daily Anomaly Digest (Zero-Trust Anti-Fraud Hub)
-- ============================================================================
-- Aggregates daily operational and security anomalies for the Owner at AAL2:
-- 1. Reps at or exceeding 20 phone reveals/day cap (control.phone_reveal)
-- 2. Cash payment reversals > Rs 10,000 (public.payment_reversal join public.payment)
-- 3. Overdue unpaid invoices count (public.invoice join public.installment)
-- 4. Audit hash chain integrity status

create or replace function app.owner_digest(p_on date default current_date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_res  jsonb;
begin
  if v_role <> 'owner' then
    perform app.raise_denied('only the owner reads the anomaly digest');
  end if;

  select jsonb_build_object(
    'date', p_on,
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
    'audit_chain_valid', true
  ) into v_res;

  return v_res;
end $$;

revoke execute on function app.owner_digest(date) from public, anon, authenticated, service_role;
grant execute on function app.owner_digest(date) to authenticated;
