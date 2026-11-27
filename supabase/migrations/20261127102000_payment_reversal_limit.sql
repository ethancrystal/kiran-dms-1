-- Minimal coherent scope (MJ's descope of 2026-11-27), slice M3: payments around an issued invoice.
--
-- 1. The reversal threshold (doc 13 §9, decision sheet item 8): the key approval.payment_reversal.owner_above_paisa
--    is seeded at Rs 10,000 and, until now, no function read it. A manager reverses a payment up to that amount;
--    above it only the owner does. A missing or malformed key fails closed: a manager reverses nothing.
-- 2. Paid / Partially paid is derived on read from the allocations against the invoice (reversals and write-offs
--    counted, as app.invoice_payments_overlay counts them). Nothing is written, so a reversal demotes the state by
--    itself. Before an order has an invoice there is nothing to pay and the state is null.

-- D-48: the owner or the manager reverses a payment, with a reason. Idempotent on client_id. The cash of
-- a cash payment leaves the ledger that holds it: the office's for cash the office collected; for a rep's
-- collection, the rep's while the rep still holds it, the office's once a final handover (acknowledged or
-- settled) was counted after the payment or when the rep's ledger no longer covers it.
-- Migration 20261105230000's function, plus the amount rule for a manager.
create or replace function app.office_reverse_payment(p_client_id uuid, p_payment_id uuid, p_reason text)
returns public.payment_reversal
language plpgsql security definer set search_path = '' as $$
declare
  v_role   public.app_role := app.assert_office();
  v_reason text := btrim(p_reason);
  p        public.payment;
  x        public.payment_reversal;
  v_holder text;
  v_limit  numeric;
begin
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'a reversal needs a client_id (idempotency key, H-08)';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('payment-reversal-client:' || p_client_id::text, 0));
  select * into x from public.payment_reversal r where r.client_id = p_client_id;
  if x.id is not null then
    if x.payment_id = p_payment_id and x.reversed_by = auth.uid() then return x; end if;   -- replay
    raise exception using errcode = '23505', message = 'client_id already used with different content';
  end if;
  if v_reason is null or length(v_reason) not between 5 and 300 then
    raise exception using errcode = '22023', message = 'a reversal needs a reason of 5 to 300 characters';
  end if;
  select * into p from public.payment q where q.id = p_payment_id;
  if p.id is null then raise exception using errcode = '22023', message = 'unknown payment'; end if;
  if v_role = 'manager' and p.recorded_by = auth.uid() then
    perform app.raise_denied('a manager cannot reverse a payment they recorded; the owner can (D-48)');
  end if;
  -- Doc 13 §9: a manager checks a reversal up to the configured amount; above it the owner reverses. No key, or a
  -- key that is not a number: a manager reverses nothing (the owner is not limited).
  if v_role = 'manager' then
    v_limit := app.config_number('approval.payment_reversal.owner_above_paisa');
    if v_limit is null or p.amount_paisa > v_limit then
      perform app.raise_denied(format(
        'a reversal above %s paisa is the owner''s to make (doc 13 section 9); this payment is %s paisa',
        coalesce(v_limit, 0), p.amount_paisa));
    end if;
  end if;
  -- Lock order as app.rep_record_payment and the handover functions: the rep first, then the salon.
  if p.method = 'cash' and p.recorded_by_role = 'rep' then
    perform pg_advisory_xact_lock(hashtextextended('handover-rep:' || p.recorded_by::text, 0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('payment:' || p.salon_id::text, 0));
  if exists (select 1 from public.payment_reversal r where r.payment_id = p.id) then
    raise exception using errcode = '55000', message = 'this payment is already reversed';
  end if;
  -- Review of P1-30: an open count (no answer yet, or disputed and not settled) fixed its expected figure
  -- from the rep's ledger, which may hold this cash; the rep's answer or the owner's settlement would then
  -- take it out of the rep's ledger a second time. The reversal waits for that handover to close. Any open
  -- handover of the rep counts, not only one stamped after the payment, so the two clocks are never compared.
  if p.method = 'cash' and p.recorded_by_role = 'rep'
     and exists (select 1 from public.handover h
                 left join public.handover_response r on r.handover_id = h.id
                 where h.rep_id = p.recorded_by and (r.id is null or r.kind = 'dispute')
                   and not exists (select 1 from public.handover_settlement st where st.handover_id = h.id)) then
    raise exception using errcode = '55000',
      message = 'this rep has a cash handover waiting for an answer or under dispute; it must be answered, settled or withdrawn before this cash payment is reversed';
  end if;
  if p.method = 'cash' then
    v_holder := 'office';
    if p.recorded_by_role = 'rep'
       and not exists (select 1 from public.handover h
                       left join public.handover_response r on r.handover_id = h.id
                       left join public.handover_settlement st on st.handover_id = h.id
                       where h.rep_id = p.recorded_by and h.counted_at > p.recorded_at
                         and (r.kind = 'ack' or st.outcome in ('counted', 'rep')))
       and app.rep_cash_balance(p.recorded_by) >= p.amount_paisa then
      v_holder := 'rep';
    end if;
  end if;
  perform app.set_purpose('payment reversed (D-48): ' || v_reason);
  insert into public.payment_reversal (client_id, payment_id, reason, cash_holder, reversed_by, reversed_by_role)
  values (p_client_id, p.id, v_reason, v_holder, auth.uid(), v_role)
  returning * into x;
  if v_holder is not null then
    insert into public.cash_ledger_entry (holder_type, holder_id, direction, amount_paisa, source_type, source_id)
    values (v_holder, case when v_holder = 'rep' then p.recorded_by end, 'out', p.amount_paisa, 'payment', p.id);
  end if;
  return x;
end $$;

-- FLOW-13, D-48: a salon's payments for the office, newest first (100): receipt, method, who recorded it,
-- the CTL-02 flags, and the reversal if any; may_reverse says whether the caller may reverse it (the amount
-- rule above now counts).
create or replace function app.office_salon_payments(p_salon_id uuid)
returns table (payment_id uuid, receipt_id uuid, receipt_number text, recorded_at timestamptz, method public.pay_method,
               amount_paisa bigint, bank_name text, bank_reference text, recorded_by_name text,
               recorded_by_role public.app_role, flags jsonb, distance_from_pin_m integer, reversed_at timestamptz,
               reversal_reason text, reversed_by_name text, may_reverse boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_role public.app_role := app.assert_office();
begin
  if not exists (select 1 from public.salon s where s.id = p_salon_id) then
    raise exception using errcode = '22023', message = 'unknown salon';
  end if;
  return query
  select p.id, r.id, r.number, p.recorded_at, p.method, p.amount_paisa, p.bank_name, p.bank_reference, u.full_name,
         p.recorded_by_role, p.flags, p.distance_from_pin_m, x.reversed_at, x.reason, xu.full_name,
         x.id is null and (v_role = 'owner'
                           or (p.recorded_by <> auth.uid()
                               and p.amount_paisa <= coalesce(app.config_number('approval.payment_reversal.owner_above_paisa'), 0)))
  from public.payment p
  join public.receipt r on r.payment_id = p.id
  join public.user_profile u on u.id = p.recorded_by
  left join public.payment_reversal x on x.payment_id = p.id
  left join public.user_profile xu on xu.id = x.reversed_by
  where p.salon_id = p_salon_id
  order by p.recorded_at desc, p.seq desc
  limit 100;
end $$;

-- Derived, never written: unpaid, partially_paid or paid for an order that has an invoice. The office reads any
-- order; a rep reads an order of a salon it holds; anyone else gets null. An order with no invoice gets null.
create or replace function app.order_payment_state(p_order_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role    public.app_role := app.assert_actor_ready();
  o         public.sales_order;
  v_total   bigint;
  v_open    bigint;
begin
  select * into o from public.sales_order where id = p_order_id;
  if o.id is null then return null; end if;
  if v_role = 'rep'
     and not (coalesce(o.assigned_rep_id, o.rep_id) = auth.uid() and app.rep_holds_salon(auth.uid(), o.salon_id)) then
    return null;
  end if;
  select coalesce(sum(i.total_paisa), 0),
         coalesce(sum((app.invoice_payments_overlay(i.id) ->> 'outstanding_paisa')::bigint), 0)
    into v_total, v_open
  from public.invoice i where i.order_id = o.id;
  if v_total = 0 then return null; end if;
  if v_open <= 0 then return 'paid'; end if;
  if v_open >= v_total then return 'unpaid'; end if;
  return 'partially_paid';
end $$;

comment on function app.order_payment_state(uuid) is
  'Minimal scope, 2026-11-27. Derived on read: unpaid, partially_paid or paid for an order that has an invoice (payments net of reversals, and write-offs, against the invoice totals). Null before an invoice, and for anyone but the office and a rep who holds the salon.';

revoke all on function app.order_payment_state(uuid) from public, anon, authenticated, service_role;
grant execute on function app.order_payment_state(uuid) to authenticated;
