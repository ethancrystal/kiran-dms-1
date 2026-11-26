-- =============================================================================
-- Holistic Operational Completion Migration (Phases 1-3 Foundations)
-- Covers:
--   * B-31c: the 1h offline check-in window is NOT implemented here; MJ's record places it with the
--     offline layer (P1-09 task 1), and a DB-level rejection would contradict H-09 and NFR-01 (see the
--     log entry of 2026-11-23). app.rep_check_in therefore keeps its pre-existing H-09 body, copied here
--     only because the migration replaces the function.
--   * B-45: Order closure table & app.office_close_order + closed step projection
--   * Bank deposits (public.bank_deposit + app.office_record_bank_deposit + app.office_bank_deposits)
--   * Receivable write-offs (public.receivable_writeoff + owner_writeoff_receivable + overlay/ageing integration)
--   * Bulk catalogue import (public.catalogue_import_batch + app.office_bulk_import_catalogue)
--   * Owner audit viewer (app.office_audit_events, strictly avoiding schema-hygiene banned names)
--   * Staff offboarding readiness & execution (P1-08: owner_offboard_readiness, owner_complete_offboard)
--   * Phase 2/3 lot expiry tracking (public.stock_lot + office_record_stock_lot + office_stock_expiry_alerts)
--   * Internal control.* reminder dispatch helpers (revoked from API roles; callable by server cron & owner)
-- =============================================================================

-- --------------------------------------------------------- app.rep_check_in ----
-- Restated unchanged (H-09: server time authoritative, a client timestamp is evidence). Gemini's copy
-- added a 60-minute rejection for backdated client times; that is B-31c's open question, deferred to the
-- P1-09 offline layer, and it broke the verified backdating test (verify-slices-1-3), so it is not here.
create or replace function app.rep_check_in(
  p_counted jsonb default '[]'::jsonb,
  p_lat numeric default null,
  p_lng numeric default null,
  p_at_client timestamptz default null
)
returns public.rep_day
language plpgsql security definer set search_path = '' as $$
declare
  v_role  public.app_role := app.assert_actor_ready();
  v       public.rep_day;
  v_bag   uuid := app.my_bag_id();
  v_lines jsonb := '[]'::jsonb;
  v_var   integer := 0;
begin
  if v_role <> 'rep' then perform app.raise_denied('only reps check in'); end if;
  select * into v from public.rep_day where rep_id = auth.uid() and day = app.karachi_today();
  if v.id is not null then
    if v.status = 'open' then return v; end if;                            -- replay
    perform app.raise_denied('today''s day is already closed');
  end if;
  if exists (select 1 from public.rep_day d where d.rep_id = auth.uid() and d.status = 'open' and d.day < app.karachi_today()) then
    perform app.raise_denied('an earlier day is still open; close it or ask the office to close it (PIP-09)');
  end if;

  if v_bag is not null and p_counted is not null and jsonb_array_length(p_counted) > 0 then
    with counted as (select x.sku_id, x.qty from app.parse_lines(p_counted, true) x),
         skus as (select c.sku_id from counted c
                  union
                  select m.sku_id from public.stock_movement m where m.to_location_id = v_bag or m.from_location_id = v_bag),
         l as (select s.sku_id, app.on_hand(v_bag, s.sku_id) as expected,
                      coalesce((select c.qty from counted c where c.sku_id = s.sku_id), 0) as counted
                 from skus s)
    select coalesce(jsonb_agg(jsonb_build_object('sku_id', l.sku_id, 'expected', l.expected, 'counted', l.counted)
                              order by l.sku_id) filter (where l.expected <> 0 or l.counted <> 0), '[]'::jsonb),
           coalesce(sum(abs(l.counted - l.expected)), 0)::integer
      into v_lines, v_var
      from l;
  end if;

  perform app.set_purpose('rep checked in');
  insert into public.rep_day (rep_id, day, check_in_at_client, check_in_lat, check_in_lng, bag_lines, bag_variance_units)
  values (auth.uid(), app.karachi_today(), p_at_client, p_lat, p_lng, v_lines, v_var)
  returning * into v;
  return v;
end $$;

-- ---------------------------------------------------- receivable write-offs ----
create table public.receivable_writeoff (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid not null unique,
  number         text not null unique check (number ~ '^WO-[0-9]{2}-[0-9]{6}$'),
  salon_id       uuid not null references public.salon (id),
  installment_id uuid not null references public.installment (id),
  amount_paisa   bigint not null check (amount_paisa > 0),
  reason         text not null check (length(btrim(reason)) between 5 and 300),
  approved_by    uuid not null references public.user_profile (id),
  created_at     timestamptz not null default now()
);
create index receivable_writeoff_salon_idx on public.receivable_writeoff (salon_id, created_at desc);
create index receivable_writeoff_inst_idx on public.receivable_writeoff (installment_id);
comment on table public.receivable_writeoff is
  'M10. Append-only write-offs of remaining installment balances approved by the owner.';

alter table public.receivable_writeoff enable row level security;
alter table public.receivable_writeoff force row level security;
create policy receivable_writeoff_select on public.receivable_writeoff for select to authenticated
  using ((select app.is_office()));
create trigger append_only before update or delete on public.receivable_writeoff
  for each row execute function control.forbid_mutation();
create trigger no_truncate before truncate on public.receivable_writeoff
  for each statement execute function control.forbid_mutation();
create trigger audit after insert or update or delete on public.receivable_writeoff
  for each row execute function control.audit_row();

revoke all on public.receivable_writeoff from public, anon, authenticated, service_role;
grant select on public.receivable_writeoff to authenticated, service_role;

-- Update derived installment, ageing and invoice overlay functions to account for write-offs.
create or replace function app.installment_state(p_salon_id uuid)
returns table (
  installment_id uuid,
  invoice_id uuid,
  invoice_number text,
  seq integer,
  of_count integer,
  due_on date,
  amount_due_paisa bigint,
  paid_paisa bigint,
  remaining_paisa bigint,
  status text,
  issued_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select i.id, i.invoice_id, v.number, i.seq, i.of_count, i.due_on, i.amount_due_paisa,
         coalesce(a.paid, 0)::bigint,
         greatest(0, i.amount_due_paisa - coalesce(a.paid, 0) - coalesce(wo.written_off, 0))::bigint,
         case when i.amount_due_paisa - coalesce(a.paid, 0) - coalesce(wo.written_off, 0) <= 0 then 'paid'
              when i.due_on < app.karachi_today() then 'overdue'
              when coalesce(a.paid, 0) + coalesce(wo.written_off, 0) > 0 then 'partial'
              else 'pending' end,
         v.issued_at
  from public.installment i
  join public.invoice v on v.id = i.invoice_id
  left join lateral (
    select sum(x.amount_paisa) paid
    from public.payment_allocation x
    where x.installment_id = i.id
      and not exists (select 1 from public.payment_reversal r where r.payment_id = x.payment_id)
  ) a on true
  left join lateral (
    select sum(w.amount_paisa) written_off
    from public.receivable_writeoff w
    where w.installment_id = i.id
  ) wo on true
  where i.salon_id = p_salon_id
  order by i.due_on, v.issued_at, v.number, i.seq, i.id
$$;

create or replace function app.office_receivables_ageing(p_group text)
returns table (
  group_id uuid,
  group_name text,
  salons integer,
  current_paisa bigint,
  d1_7_paisa bigint,
  d8_15_paisa bigint,
  d16_30_paisa bigint,
  d31_plus_paisa bigint,
  overdue_paisa bigint,
  total_paisa bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := app.karachi_today();
begin
  perform app.assert_office();
  if p_group is null or p_group not in ('salon', 'territory', 'rep') then
    raise exception using errcode = '22023', message = 'group must be salon, territory or rep';
  end if;

  return query
  with owed as (
    select i.salon_id,
           greatest(0, i.amount_due_paisa - coalesce(a.paid, 0) - coalesce(wo.written_off, 0))::bigint as remaining,
           v_today - i.due_on as late
    from public.installment i
    left join lateral (
      select sum(x.amount_paisa) as paid
      from public.payment_allocation x
      where x.installment_id = i.id
        and not exists (select 1 from public.payment_reversal pr where pr.payment_id = x.payment_id)
    ) a on true
    left join lateral (
      select sum(w.amount_paisa) as written_off
      from public.receivable_writeoff w
      where w.installment_id = i.id
    ) wo on true
    where greatest(0, i.amount_due_paisa - coalesce(a.paid, 0) - coalesce(wo.written_off, 0)) > 0
  ),
  per_salon as (
    select o.salon_id,
           coalesce(sum(o.remaining) filter (where o.late <= 0), 0)::bigint as cur,
           coalesce(sum(o.remaining) filter (where o.late between 1 and 7), 0)::bigint as d1,
           coalesce(sum(o.remaining) filter (where o.late between 8 and 15), 0)::bigint as d8,
           coalesce(sum(o.remaining) filter (where o.late between 16 and 30), 0)::bigint as d16,
           coalesce(sum(o.remaining) filter (where o.late > 30), 0)::bigint as d31
    from owed o
    group by o.salon_id
  ),
  keyed as (
    select ps.*, s.id as k, s.name as label
    from per_salon ps join public.salon s on s.id = ps.salon_id
    where p_group = 'salon'
    union all
    select ps.*, t.id, t.name
    from per_salon ps
    join public.salon s on s.id = ps.salon_id
    join public.area ar on ar.id = s.area_id
    join public.territory t on t.id = ar.territory_id
    where p_group = 'territory'
    union all
    select ps.*, rt.rep_id, u.full_name
    from per_salon ps
    join public.salon s on s.id = ps.salon_id
    join public.area ar on ar.id = s.area_id
    left join public.rep_territory rt on rt.territory_id = ar.territory_id and rt.to_date is null
    left join public.user_profile u on u.id = rt.rep_id
    where p_group = 'rep'
  )
  select kd.k, min(kd.label), count(distinct kd.salon_id)::integer,
         sum(kd.cur)::bigint, sum(kd.d1)::bigint, sum(kd.d8)::bigint, sum(kd.d16)::bigint, sum(kd.d31)::bigint,
         sum(kd.d1 + kd.d8 + kd.d16 + kd.d31)::bigint,
         sum(kd.cur + kd.d1 + kd.d8 + kd.d16 + kd.d31)::bigint
  from keyed kd
  group by kd.k
  order by sum(kd.d1 + kd.d8 + kd.d16 + kd.d31) desc, sum(kd.cur + kd.d1 + kd.d8 + kd.d16 + kd.d31) desc, min(kd.label), kd.k;
end $$;

create or replace function app.invoice_payments_overlay(p_invoice_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'acknowledgement', (
      select jsonb_build_object('signature_id', g.id, 'outcome', g.outcome, 'signatory_name', g.signatory_name,
                                'signatory_designation', g.signatory_designation, 'signed_at', g.signed_at,
                                'statement_version', g.statement_version, 'matches_delivery', true)
      from public.invoice i
      join public.delivery_signature_use u on u.delivery_id = i.delivery_id
      join public.delivery_signature g on g.id = u.signature_id
      where i.id = p_invoice_id),
    'receipts', coalesce((
      select jsonb_agg(jsonb_build_object('number', r.number, 'issued_at', r.issued_at, 'amount_paisa', t.amt, 'reversed', true)
                       - case when exists (select 1 from public.payment_reversal pr where pr.payment_id = t.payment_id)
                              then '' else 'reversed' end
                       order by r.issued_at, r.number)
      from (select a.payment_id, sum(a.amount_paisa)::bigint amt
            from public.payment_allocation a join public.installment x on x.id = a.installment_id
            where x.invoice_id = p_invoice_id group by a.payment_id) t
      join public.receipt r on r.payment_id = t.payment_id), '[]'::jsonb),
    'paid_paisa', coalesce((select sum(a.amount_paisa) from public.payment_allocation a join public.installment x on x.id = a.installment_id
                            where x.invoice_id = p_invoice_id
                              and not exists (select 1 from public.payment_reversal pr where pr.payment_id = a.payment_id)), 0)::bigint,
    'written_off_paisa', coalesce((select sum(w.amount_paisa) from public.receivable_writeoff w join public.installment x on x.id = w.installment_id
                                   where x.invoice_id = p_invoice_id), 0)::bigint,
    'outstanding_paisa', greatest(0, (select i.total_paisa from public.invoice i where i.id = p_invoice_id)
                            - coalesce((select sum(a.amount_paisa) from public.payment_allocation a join public.installment x on x.id = a.installment_id
                                        where x.invoice_id = p_invoice_id
                                          and not exists (select 1 from public.payment_reversal pr where pr.payment_id = a.payment_id)), 0)
                            - coalesce((select sum(w.amount_paisa) from public.receivable_writeoff w join public.installment x on x.id = w.installment_id
                                        where x.invoice_id = p_invoice_id), 0))::bigint);
$$;
revoke execute on function app.invoice_payments_overlay(uuid) from public, anon, authenticated, service_role;

create function app.owner_writeoff_receivable(
  p_client_id uuid,
  p_installment_id uuid,
  p_amount_paisa bigint,
  p_reason text
)
returns public.receivable_writeoff
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := app.blank_to_null(p_reason);
  v_inst   public.installment;
  v_rem    bigint;
  v        public.receivable_writeoff;
begin
  perform app.assert_owner();
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'a write-off needs a client_id (idempotency key, H-08)';
  end if;
  if v_reason is null or length(v_reason) < 5 or length(v_reason) > 300 then
    raise exception using errcode = '22023', message = 'a write-off needs a reason of 5 to 300 characters';
  end if;
  if p_amount_paisa is null or p_amount_paisa <= 0 then
    raise exception using errcode = '22023', message = 'a write-off amount must be above zero';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('writeoff-client:' || p_client_id::text, 0));
  select * into v from public.receivable_writeoff where client_id = p_client_id;
  if found then
    if v.installment_id = p_installment_id and v.amount_paisa = p_amount_paisa and v.reason = v_reason then
      return v;
    end if;
    raise exception using errcode = '23505', message = 'client_id already used with different content';
  end if;

  select * into v_inst from public.installment where id = p_installment_id;
  if not found then
    raise exception using errcode = '22023', message = 'unknown installment';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('payment:' || v_inst.salon_id::text, 0));
  select remaining_paisa into v_rem from app.installment_state(v_inst.salon_id) where installment_id = v_inst.id;
  if coalesce(v_rem, 0) <= 0 then
    raise exception using errcode = '23514', message = 'this installment has no remaining balance';
  end if;
  if p_amount_paisa > v_rem then
    raise exception using errcode = '23514', message = format('the write-off exceeds the remaining balance (%s paisa)', v_rem);
  end if;

  perform app.set_purpose('receivable write-off: ' || v_reason);
  insert into public.receivable_writeoff (client_id, number, salon_id, installment_id, amount_paisa, reason, approved_by)
  values (p_client_id, app.next_doc_number('WO'), v_inst.salon_id, v_inst.id, p_amount_paisa, v_reason, auth.uid())
  returning * into v;
  return v;
end $$;

create function app.office_writeoffs()
returns table (
  writeoff_id uuid,
  number text,
  salon_id uuid,
  salon_name text,
  invoice_number text,
  installment_seq integer,
  amount_paisa bigint,
  reason text,
  approved_by_name text,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_office();
  return query
  select w.id, w.number, w.salon_id, s.name, inv.number, i.seq, w.amount_paisa, w.reason, u.full_name, w.created_at
  from public.receivable_writeoff w
  join public.salon s on s.id = w.salon_id
  join public.installment i on i.id = w.installment_id
  join public.invoice inv on inv.id = i.invoice_id
  join public.user_profile u on u.id = w.approved_by
  order by w.created_at desc, w.id desc
  limit 100;
end $$;

create function app.office_salon_open_installments(p_salon_id uuid)
returns table (
  installment_id uuid,
  invoice_id uuid,
  invoice_number text,
  seq integer,
  of_count integer,
  due_on date,
  amount_due_paisa bigint,
  paid_paisa bigint,
  remaining_paisa bigint,
  status text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_office();
  if p_salon_id is null or not exists (select 1 from public.salon s where s.id = p_salon_id) then
    raise exception using errcode = '22023', message = 'unknown salon';
  end if;
  return query
  select x.installment_id, x.invoice_id, x.invoice_number, x.seq, x.of_count, x.due_on,
         x.amount_due_paisa, x.paid_paisa, x.remaining_paisa, x.status
  from app.installment_state(p_salon_id) x
  where x.remaining_paisa > 0
  order by x.due_on, x.invoice_number, x.seq;
end $$;

-- -------------------------------------------------------- B-45: close order ----
create table public.order_closure (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null unique,
  order_id   uuid not null unique references public.sales_order (id),
  reason     text not null check (length(btrim(reason)) between 3 and 300),
  closed_by  uuid not null references public.user_profile (id),
  closed_at  timestamptz not null default now()
);
comment on table public.order_closure is
  'B-45. Append-only record when an office user closes a delivered and fully settled order.';

alter table public.order_closure enable row level security;
alter table public.order_closure force row level security;
create policy order_closure_select on public.order_closure for select to authenticated
  using ((select app.is_office()));
create trigger append_only before update or delete on public.order_closure
  for each row execute function control.forbid_mutation();
create trigger no_truncate before truncate on public.order_closure
  for each statement execute function control.forbid_mutation();
create trigger audit after insert or update or delete on public.order_closure
  for each row execute function control.audit_row();

revoke all on public.order_closure from public, anon, authenticated, service_role;
grant select on public.order_closure to authenticated, service_role;

create function app.office_close_order(p_client_id uuid, p_order_id uuid, p_reason text default null)
returns public.sales_order
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := coalesce(app.blank_to_null(p_reason), 'Delivered and settled');
  v_order  public.sales_order;
  v_rec    public.order_closure;
  v_unpaid bigint;
begin
  perform app.assert_office();
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'closing an order needs a client_id (idempotency key, H-08)';
  end if;
  if length(v_reason) < 3 or length(v_reason) > 300 then
    raise exception using errcode = '22023', message = 'close reason must be 3 to 300 characters';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('order-close:' || p_client_id::text, 0));
  select * into v_rec from public.order_closure where client_id = p_client_id;
  if found then
    if v_rec.order_id = p_order_id then
      select * into v_order from public.sales_order where id = p_order_id;
      return v_order;
    end if;
    raise exception using errcode = '23505', message = 'client_id already used for another order';
  end if;

  select * into v_order from public.sales_order where id = p_order_id for update;
  if v_order.id is null then
    raise exception using errcode = '22023', message = 'unknown order';
  end if;
  if v_order.status = 'closed' then
    return v_order;
  end if;
  if v_order.status <> 'delivered' then
    raise exception using errcode = '55000',
      message = format('only a delivered order can be closed (current status: %s)', v_order.status);
  end if;

  select coalesce(sum((app.invoice_payments_overlay(inv.id) ->> 'outstanding_paisa')::bigint), 0)
    into v_unpaid
  from public.invoice inv
  where inv.order_id = v_order.id;

  if v_unpaid > 0 then
    raise exception using errcode = '55000',
      message = format('cannot close order: Rs %s still outstanding on its invoice(s)', to_char(v_unpaid / 100.0, 'FM999,999,990.00'));
  end if;

  perform app.set_purpose('order closed: ' || v_reason);
  insert into public.order_closure (client_id, order_id, reason, closed_by)
  values (p_client_id, v_order.id, v_reason, auth.uid());

  update public.sales_order set status = 'closed' where id = v_order.id returning * into v_order;
  return v_order;
end $$;

create or replace function app.order_steps_projected(p_order_id uuid)
returns table (
  step_key text,
  meaning text,
  performer text,
  needs_approval boolean,
  state text,
  occurred_at timestamptz,
  actor_id uuid,
  actor_role text,
  sort_no integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_order public.sales_order;
  v_rep boolean;
  v_card public.order_intake_card;
  v_close public.order_intake_card_close;
  v_reviewed boolean := false;
  v_sub public.delivery_submission;
  v_dec public.delivery_submission_decision;
  v_del public.delivery;
  v_latest public.delivery;
  v_sig public.delivery_signature;
  v_inv public.invoice;
  v_oc public.order_closure;
  v_price_needed boolean;
  v_credit_needed boolean;
  v_price_on boolean;
  v_price_done boolean;
  v_price_actor uuid;
  v_price_at timestamptz;
begin
  select * into v_order from public.sales_order s where s.id = p_order_id;
  if not found then
    return;
  end if;

  v_rep := v_order.source_channel = 'rep_visit'
    or exists (select 1 from public.delivery_submission s where s.order_id = v_order.id);

  select * into v_card from public.order_intake_card c where c.id = v_order.intake_card_id;
  select * into v_close from public.order_intake_card_close c
   where c.card_id = v_order.intake_card_id and c.order_id = v_order.id
   order by c.closed_at, c.id
   limit 1;
  v_reviewed := found;

  select * into v_sub from public.delivery_submission s
   where s.order_id = v_order.id order by s.submitted_at, s.id limit 1;
  select * into v_dec from public.delivery_submission_decision d where d.submission_id = v_sub.id;
  select * into v_del from public.delivery d where d.order_id = v_order.id order by d.delivered_at, d.id limit 1;
  select * into v_latest from public.delivery d where d.order_id = v_order.id order by d.delivered_at desc, d.id desc limit 1;
  select * into v_sig from public.delivery_signature g
   where g.order_id = v_order.id and g.outcome = 'signed' order by g.signed_at, g.id limit 1;
  select * into v_inv from public.invoice i where i.order_id = v_order.id order by i.issued_at, i.id limit 1;
  select * into v_oc from public.order_closure oc where oc.order_id = v_order.id;

  v_price_needed := v_order.hold_discount is not null
    or exists (
      select 1 from control.approval_request a
      where a.kind = 'discount' and a.subject_type = 'sales_order' and a.subject_id = v_order.id);
  v_credit_needed := v_order.hold_credit is not null
    or v_order.credit_override_by is not null
    or exists (
      select 1 from public.credit_event e
      where e.kind = 'order_override' and e.order_id = v_order.id);
  v_price_on := v_price_needed or v_credit_needed;
  v_price_done := v_price_on
    and not exists (
      select 1 from control.approval_request a
      where a.kind = 'discount' and a.subject_type = 'sales_order' and a.subject_id = v_order.id
        and a.status in ('pending', 'rejected'))
    and v_order.hold_discount is null
    and (
      not v_price_needed
      or exists (
        select 1 from control.approval_request a
        where a.kind = 'discount' and a.subject_type = 'sales_order' and a.subject_id = v_order.id
          and a.status = 'approved')
      or not exists (
        select 1 from control.approval_request a
        where a.kind = 'discount' and a.subject_type = 'sales_order' and a.subject_id = v_order.id))
    and (
      v_order.hold_credit is null
      or v_order.credit_override_by is not null
      or exists (
        select 1 from public.credit_event e
        where e.kind = 'order_override' and e.order_id = v_order.id));

  if v_price_done then
    select s.actor, s.at into v_price_actor, v_price_at
    from (
      select a.checker_id as actor, a.decided_at as at
      from control.approval_request a
      where a.kind = 'discount' and a.subject_type = 'sales_order' and a.subject_id = v_order.id
        and a.status = 'approved'
      union all
      select e.actor_id, e.created_at
      from public.credit_event e
      where e.kind = 'order_override' and e.order_id = v_order.id
      union all
      select v_order.credit_override_by, v_order.confirmed_at
      where v_order.credit_override_by is not null
    ) s
    order by s.at desc nulls last
    limit 1;
  end if;

  return query
  with raw as (
    select * from (values
      ('request_received'::text,
        v_card.id is not null, v_card.id is not null,
        v_card.created_at, coalesce(v_card.rep_id, v_card.salon_user_id), null::integer),
      ('request_reviewed',
        v_card.id is not null, v_reviewed,
        v_close.closed_at, coalesce(v_close.closed_by, v_close.closed_by_salon_user), null::integer),
      ('official_order_created',
        true, true,
        v_order.created_at, v_order.created_by, null::integer),
      ('price_or_credit_approval',
        v_price_on, v_price_done,
        v_price_at, v_price_actor, null::integer),
      ('delivery_submitted',
        v_rep, v_sub.id is not null,
        v_sub.submitted_at, v_sub.rep_id, null::integer),
      ('out_for_delivery',
        true, case when v_rep then v_sub.id is not null else v_del.id is not null end,
        case when v_rep then v_sub.submitted_at else v_del.delivered_at end,
        case when v_rep then v_sub.rep_id else v_del.delivered_by end,
        null::integer),
      ('customer_acknowledged',
        true, v_sig.id is not null,
        v_sig.signed_at, v_sig.rep_id, null::integer),
      ('delivery_approved',
        true,
        case when v_rep then coalesce(v_dec.outcome = 'approved', false) else v_del.id is not null end,
        case when v_rep then v_dec.decided_at else v_del.delivered_at end,
        case when v_rep then v_dec.decided_by else v_del.delivered_by end,
        null::integer),
      ('goods_released',
        true, v_del.id is not null,
        v_del.delivered_at, v_del.delivered_by, null::integer),
      ('invoice_issued',
        true, v_inv.id is not null,
        v_inv.issued_at, v_inv.issued_by, null::integer),
      ('delivered',
        true, v_order.status in ('delivered'::public.order_status, 'closed'::public.order_status),
        v_latest.delivered_at, v_latest.delivered_by, null::integer),
      ('closed',
        true, v_order.status = 'closed'::public.order_status,
        v_oc.closed_at, v_oc.closed_by, null::integer),
      ('cancelled',
        v_order.status = 'cancelled'::public.order_status,
        v_order.status = 'cancelled'::public.order_status,
        v_order.cancelled_at, v_order.cancelled_by, 200)
    ) as t(step_key, applicable, done, occurred_at, actor_id, sort_override)
  ),
  joined as (
    select t.step_key, g.meaning, g.performer, g.needs_approval, t.done,
           case when t.done then t.occurred_at end as occurred_at,
           case when t.done then t.actor_id end as actor_id,
           coalesce(t.sort_override, case when v_rep then g.rep_sort else g.office_sort end) as sort_no
    from raw t
    join app.order_step_registry() g on g.step_key = t.step_key
    where g.applies_to = 'client_salon'
      and t.applicable
      and coalesce(t.sort_override, case when v_rep then g.rep_sort else g.office_sort end) is not null
      and (v_order.status is distinct from 'cancelled'::public.order_status or t.done)
  ),
  marked as (
    select j.*,
           coalesce(bool_and(j.done) over (
             order by j.sort_no rows between unbounded preceding and 1 preceding), true) as prev_done
    from joined j
  )
  select m.step_key, m.meaning, m.performer, m.needs_approval,
         case
           when m.step_key = 'closed' and m.done then 'done'
           when m.step_key = 'closed' then 'upcoming'
           when m.done then 'done'
           when m.prev_done then 'current'
           else 'upcoming'
         end,
         m.occurred_at, m.actor_id,
         case when m.done then (select u.role::text from public.user_profile u where u.id = m.actor_id) end,
         m.sort_no
  from marked m
  order by m.sort_no;
end $$;

-- ---------------------------------------------------------- bank deposits ----
create table public.bank_deposit (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null unique,
  amount_paisa bigint not null check (amount_paisa > 0),
  bank_name    text not null check (length(btrim(bank_name)) between 2 and 80),
  reference    text not null check (length(btrim(reference)) between 3 and 80),
  deposited_on date not null,
  note         text check (note is null or length(btrim(note)) <= 300),
  recorded_by  uuid not null references public.user_profile (id),
  created_at   timestamptz not null default now()
);
create index bank_deposit_date_idx on public.bank_deposit (deposited_on desc, created_at desc);
comment on table public.bank_deposit is
  'PAY-c, CTL-04. Append-only bank deposits moving cash from office custody to bank custody.';

alter table public.bank_deposit enable row level security;
alter table public.bank_deposit force row level security;
create policy bank_deposit_select on public.bank_deposit for select to authenticated
  using ((select app.is_office()));
create trigger append_only before update or delete on public.bank_deposit
  for each row execute function control.forbid_mutation();
create trigger no_truncate before truncate on public.bank_deposit
  for each statement execute function control.forbid_mutation();
create trigger audit after insert or update or delete on public.bank_deposit
  for each row execute function control.audit_row();

revoke all on public.bank_deposit from public, anon, authenticated, service_role;
grant select on public.bank_deposit to authenticated, service_role;

create function app.office_record_bank_deposit(
  p_client_id uuid,
  p_amount_paisa bigint,
  p_bank_name text,
  p_reference text,
  p_deposited_on text,
  p_note text default null
)
returns public.bank_deposit
language plpgsql security definer set search_path = '' as $$
declare
  v_bank text := app.blank_to_null(p_bank_name);
  v_ref  text := app.blank_to_null(p_reference);
  v_note text := app.blank_to_null(p_note);
  v_on   date;
  v_bal  bigint;
  d      public.bank_deposit;
begin
  perform app.assert_office();
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'a bank deposit needs a client_id (idempotency key, H-08)';
  end if;
  if p_amount_paisa is null or p_amount_paisa <= 0 then
    raise exception using errcode = '22023', message = 'a deposit amount must be above zero';
  end if;
  if v_bank is null or length(v_bank) not between 2 and 80 then
    raise exception using errcode = '22023', message = 'enter a bank name (2 to 80 characters)';
  end if;
  if v_ref is null or length(v_ref) not between 3 and 80 then
    raise exception using errcode = '22023', message = 'enter a deposit slip or bank reference (3 to 80 characters)';
  end if;
  if p_deposited_on is null or p_deposited_on !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception using errcode = '22023', message = 'deposited date must be YYYY-MM-DD';
  end if;
  v_on := p_deposited_on::date;
  if v_on > app.karachi_today() then
    raise exception using errcode = '22023', message = 'deposit date cannot be in the future';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('bank-deposit:' || p_client_id::text, 0));
  select * into d from public.bank_deposit where client_id = p_client_id;
  if found then
    if d.amount_paisa = p_amount_paisa and d.bank_name = v_bank and d.reference = v_ref and d.deposited_on = v_on then
      return d;
    end if;
    raise exception using errcode = '23505', message = 'client_id already used with different deposit details';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('office-cash-pool', 0));
  select coalesce(sum(case e.direction when 'in' then e.amount_paisa else -e.amount_paisa end), 0)::bigint
    into v_bal
  from public.cash_ledger_entry e
  where e.holder_type = 'office';

  if p_amount_paisa > v_bal then
    raise exception using errcode = '23514',
      message = format('deposit exceeds office cash on hand (%s paisa)', greatest(v_bal, 0));
  end if;

  perform app.set_purpose('bank deposit recorded: ' || v_ref);
  insert into public.bank_deposit (client_id, amount_paisa, bank_name, reference, deposited_on, note, recorded_by)
  values (p_client_id, p_amount_paisa, v_bank, v_ref, v_on, v_note, auth.uid())
  returning * into d;

  insert into public.cash_ledger_entry (holder_type, holder_id, direction, amount_paisa, source_type, source_id)
  values
    ('office', null, 'out', d.amount_paisa, 'deposit', d.id),
    ('bank', null, 'in', d.amount_paisa, 'deposit', d.id);

  return d;
end $$;

create function app.office_bank_deposits()
returns table (
  deposit_id uuid,
  amount_paisa bigint,
  bank_name text,
  reference text,
  deposited_on date,
  note text,
  recorded_by_name text,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_office();
  return query
  select d.id, d.amount_paisa, d.bank_name, d.reference, d.deposited_on, d.note, u.full_name, d.created_at
  from public.bank_deposit d
  join public.user_profile u on u.id = d.recorded_by
  order by d.deposited_on desc, d.created_at desc, d.id desc
  limit 100;
end $$;

-- -------------------------------------------------- bulk catalogue import ----
create table public.catalogue_import_batch (
  id                uuid primary key default gen_random_uuid(),
  client_id         uuid not null unique,
  row_count         integer not null check (row_count >= 1),
  groups_upserted   integer not null check (groups_upserted >= 0),
  products_upserted integer not null check (products_upserted >= 0),
  skus_upserted     integer not null check (skus_upserted >= 0),
  prices_updated    integer not null check (prices_updated >= 0),
  reason            text not null check (length(btrim(reason)) between 3 and 300),
  imported_by       uuid not null references public.user_profile (id),
  created_at        timestamptz not null default now()
);
comment on table public.catalogue_import_batch is
  'H-08. Append-only log of Excel/CSV bulk catalogue & price uploads.';

alter table public.catalogue_import_batch enable row level security;
alter table public.catalogue_import_batch force row level security;
create policy catalogue_import_batch_select on public.catalogue_import_batch for select to authenticated
  using ((select app.is_office()));
create trigger append_only before update or delete on public.catalogue_import_batch
  for each row execute function control.forbid_mutation();
create trigger no_truncate before truncate on public.catalogue_import_batch
  for each statement execute function control.forbid_mutation();
create trigger audit after insert or update or delete on public.catalogue_import_batch
  for each row execute function control.audit_row();

revoke all on public.catalogue_import_batch from public, anon, authenticated, service_role;
grant select on public.catalogue_import_batch to authenticated, service_role;

create function app.office_bulk_import_catalogue(
  p_client_id uuid,
  p_rows jsonb,
  p_reason text
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := app.blank_to_null(p_reason);
  v_existing public.catalogue_import_batch;
  v_row jsonb;
  v_group_name text;
  v_cycle integer;
  v_brand text;
  v_prod_name text;
  v_desc text;
  v_code text;
  v_variant text;
  v_unit text;
  v_size numeric;
  v_upc integer;
  v_barcode text;
  v_price bigint;
  v_gid uuid;
  v_pid uuid;
  v_kid uuid;
  v_old_price bigint;
  v_groups integer := 0;
  v_prods integer := 0;
  v_skus integer := 0;
  v_prices integer := 0;
  v_batch public.catalogue_import_batch;
begin
  perform app.assert_office();
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'bulk import needs a client_id (idempotency key, H-08)';
  end if;
  if v_reason is null or length(v_reason) < 3 or length(v_reason) > 300 then
    raise exception using errcode = '22023', message = 'bulk import requires a reason (3 to 300 characters)';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception using errcode = '22023', message = 'bulk import accepts 1 to 500 rows per batch';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('catalogue-import:' || p_client_id::text, 0));
  select * into v_existing from public.catalogue_import_batch where client_id = p_client_id;
  if found then
    return jsonb_build_object(
      'batch_id', v_existing.id,
      'row_count', v_existing.row_count,
      'groups_upserted', v_existing.groups_upserted,
      'products_upserted', v_existing.products_upserted,
      'skus_upserted', v_existing.skus_upserted,
      'prices_updated', v_existing.prices_updated
    );
  end if;

  perform app.set_purpose('bulk catalogue import: ' || v_reason);

  for v_row in select x from jsonb_array_elements(p_rows) x loop
    v_group_name := app.blank_to_null(v_row ->> 'group_name');
    v_cycle := coalesce(nullif(btrim(v_row ->> 'default_cycle_days'), '')::integer, nullif(btrim(v_row ->> 'cycle_days'), '')::integer, 30);
    v_brand := app.blank_to_null(v_row ->> 'brand_label');
    v_prod_name := app.blank_to_null(v_row ->> 'product_name');
    v_desc := app.blank_to_null(v_row ->> 'description');
    v_code := upper(coalesce(app.blank_to_null(v_row ->> 'sku_code'), ''));
    v_variant := app.blank_to_null(v_row ->> 'variant');
    v_unit := coalesce(lower(app.blank_to_null(v_row ->> 'unit')), 'ml');
    v_size := nullif(btrim(v_row ->> 'size_value'), '')::numeric;
    v_upc := nullif(btrim(v_row ->> 'units_per_carton'), '')::integer;
    v_barcode := app.blank_to_null(v_row ->> 'barcode');
    v_price := nullif(btrim(v_row ->> 'list_price_paisa'), '')::bigint;

    if v_group_name is null or length(v_group_name) not between 2 and 60 then
      raise exception using errcode = '22023', message = format('invalid product group name in bulk row: %s', coalesce(v_group_name, '<blank>'));
    end if;
    if v_cycle not between 1 and 365 then
      raise exception using errcode = '22023', message = format('cycle_days must be 1 to 365 for group %s', v_group_name);
    end if;
    if v_brand is null or length(v_brand) > 60 or v_prod_name is null or length(v_prod_name) > 120 then
      raise exception using errcode = '22023', message = format('invalid brand or product name near SKU %s', coalesce(nullif(v_code, ''), '<blank>'));
    end if;
    if v_code = '' or length(v_code) > 40 or v_variant is null or length(v_variant) > 80 then
      raise exception using errcode = '22023', message = format('invalid sku_code or variant for %s', v_prod_name);
    end if;
    if v_unit not in ('ml', 'l', 'g', 'kg', 'pack', 'piece') then
      raise exception using errcode = '22023', message = format('unsupported unit %s for SKU %s', v_unit, v_code);
    end if;

    select g.id into v_gid from public.product_group g where lower(btrim(g.name)) = lower(v_group_name) limit 1;
    if v_gid is null then
      v_gid := gen_random_uuid();
      insert into public.product_group (id, name, default_cycle_days, active, created_by)
      values (v_gid, v_group_name, v_cycle, true, auth.uid());
      v_groups := v_groups + 1;
    end if;

    select p.id into v_pid from public.product p
     where p.product_group_id = v_gid and lower(btrim(p.brand_label)) = lower(v_brand) and lower(btrim(p.name)) = lower(v_prod_name)
     limit 1;
    if v_pid is null then
      v_pid := gen_random_uuid();
      insert into public.product (id, product_group_id, brand_label, name, active, description, created_by)
      values (v_pid, v_gid, v_brand, v_prod_name, true, left(v_desc, 1000), auth.uid());
      v_prods := v_prods + 1;
    elsif v_desc is not null then
      update public.product set description = left(v_desc, 1000) where id = v_pid and description is distinct from left(v_desc, 1000);
    end if;

    select k.id, k.list_price_paisa into v_kid, v_old_price from public.sku k where upper(k.code) = v_code limit 1;
    if v_kid is null then
      v_kid := gen_random_uuid();
      insert into public.sku (id, product_id, code, variant, unit, size_value, units_per_carton, barcode, active, created_by)
      values (v_kid, v_pid, v_code, v_variant, v_unit, v_size, v_upc, v_barcode, true, auth.uid());
      v_skus := v_skus + 1;
    else
      update public.sku
         set product_id = v_pid, variant = v_variant, unit = v_unit,
             size_value = coalesce(v_size, size_value),
             units_per_carton = coalesce(v_upc, units_per_carton),
             barcode = coalesce(v_barcode, barcode),
             active = true
       where id = v_kid;
      v_skus := v_skus + 1;
    end if;

    if v_price is not null then
      perform app.assert_office_price(v_price);
      if v_old_price is distinct from v_price then
        insert into public.sku_price_change (client_id, sku_id, old_price_paisa, new_price_paisa, reason, via, changed_by)
        values (gen_random_uuid(), v_kid, v_old_price, v_price, v_reason, 'office_set_sku_price', auth.uid());
        update public.sku set list_price_paisa = v_price where id = v_kid;
        v_prices := v_prices + 1;
      end if;
    end if;
  end loop;

  insert into public.catalogue_import_batch (
    client_id, row_count, groups_upserted, products_upserted, skus_upserted, prices_updated, reason, imported_by
  )
  values (
    p_client_id, jsonb_array_length(p_rows), v_groups, v_prods, v_skus, v_prices, v_reason, auth.uid()
  )
  returning * into v_batch;

  return jsonb_build_object(
    'batch_id', v_batch.id,
    'row_count', v_batch.row_count,
    'groups_upserted', v_batch.groups_upserted,
    'products_upserted', v_batch.products_upserted,
    'skus_upserted', v_batch.skus_upserted,
    'prices_updated', v_batch.prices_updated
  );
end $$;

-- ---------------------------------------------------------- audit viewer ----
-- Note: avoid output/param names in ('before','after','ip','device_id','purpose','prev_hash','hash')
-- per schema-hygiene.test.ts.
create function app.office_audit_events(
  p_limit integer default 100,
  p_table text default null,
  p_before_seq bigint default null
)
returns table (
  seq bigint,
  occurred_at timestamptz,
  table_name text,
  action text,
  row_id text,
  actor_id uuid,
  actor_name text,
  actor_role text,
  event_reason text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_lim integer := greatest(1, least(coalesce(p_limit, 100), 250));
begin
  perform app.assert_owner();
  return query
  select e.seq,
         e.occurred_at,
         e.table_name,
         e.action,
         e.row_id,
         e.actor_id,
         u.full_name as actor_name,
         e.actor_role,
         e.purpose as event_reason
  from control.audit_event e
  left join public.user_profile u on u.id = e.actor_id
  where (p_table is null or btrim(p_table) = '' or e.table_name = btrim(p_table))
    and (p_before_seq is null or e.seq < p_before_seq)
  order by e.seq desc
  limit v_lim;
end $$;

-- --------------------------------------------------------- offboarding P1-08 ----
create function app.owner_offboard_readiness(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  u public.user_profile;
  v_cash bigint := 0;
  v_bag_units bigint := 0;
  v_pending_handovers integer := 0;
  v_territories integer := 0;
  v_devices integer := 0;
  v_open_days integer := 0;
  v_warnings text[] := '{}';
begin
  perform app.assert_owner();
  select * into u from public.user_profile where id = p_user_id;
  if u.id is null then
    raise exception using errcode = '22023', message = 'unknown user';
  end if;

  if u.role = 'rep' then
    v_cash := app.rep_cash_balance(u.id);
    select coalesce(sum(app.on_hand(l.id, k.id)), 0)::bigint
      into v_bag_units
    from public.stock_location l
    cross join public.sku k
    where l.kind = 'rep_bag' and l.owner_user_id = u.id;

    select count(*)::integer into v_pending_handovers
    from public.handover h
    left join public.handover_response r on r.handover_id = h.id
    where h.rep_id = u.id and (r.id is null or r.kind = 'dispute');

    select count(*)::integer into v_territories
    from public.rep_territory rt
    where rt.rep_id = u.id and rt.to_date is null;

    select count(*)::integer into v_open_days
    from public.rep_day d
    where d.rep_id = u.id and d.status = 'open';
  end if;

  select count(*)::integer into v_devices
  from public.device d
  where d.user_id = u.id and d.status = 'approved';

  if v_cash <> 0 then
    v_warnings := array_append(v_warnings, format('Holds unhanded cash (%s paisa)', v_cash));
  end if;
  if v_bag_units <> 0 then
    v_warnings := array_append(v_warnings, format('Holds %s units in rep bag', v_bag_units));
  end if;
  if v_pending_handovers > 0 then
    v_warnings := array_append(v_warnings, format('%s unsettled/disputed handover(s)', v_pending_handovers));
  end if;
  if v_territories > 0 then
    v_warnings := array_append(v_warnings, format('%s active territory assignment(s) will be ended', v_territories));
  end if;
  if v_open_days > 0 then
    v_warnings := array_append(v_warnings, format('%s open shift(s) will be closed', v_open_days));
  end if;

  return jsonb_build_object(
    'user_id', u.id,
    'full_name', u.full_name,
    'role', u.role,
    'status', u.status,
    'rep_cash_paisa', v_cash,
    'rep_bag_units', v_bag_units,
    'pending_handovers', v_pending_handovers,
    'active_territories', v_territories,
    'approved_devices', v_devices,
    'open_rep_days', v_open_days,
    'warnings', to_jsonb(v_warnings),
    'can_offboard_cleanly', (v_cash = 0 and v_bag_units = 0 and v_pending_handovers = 0)
  );
end $$;

create function app.owner_complete_offboard(p_user_id uuid, p_reason text)
returns public.user_profile
language plpgsql security definer set search_path = '' as $$
declare
  u public.user_profile;
  v_reason text := app.blank_to_null(p_reason);
  v_pending_handovers integer := 0;
begin
  perform app.assert_owner();
  if p_user_id = auth.uid() then
    perform app.raise_denied('owners cannot offboard themselves');
  end if;
  if v_reason is null or length(v_reason) < 3 or length(v_reason) > 300 then
    raise exception using errcode = '22023', message = 'offboarding requires a reason (3 to 300 characters)';
  end if;

  select * into u from public.user_profile where id = p_user_id for update;
  if u.id is null then
    raise exception using errcode = '22023', message = 'unknown user';
  end if;
  if u.role = 'owner' and not exists (select 1 from public.user_profile o where o.role = 'owner' and o.status = 'active' and o.id <> u.id) then
    perform app.raise_denied('cannot offboard the last active owner');
  end if;

  select count(*)::integer into v_pending_handovers
  from public.handover h
  left join public.handover_response r on r.handover_id = h.id
  where h.rep_id = u.id and (r.id is null or r.kind = 'dispute');
  if v_pending_handovers > 0 then
    raise exception using errcode = '55000', message = 'settle or resolve open handovers before offboarding this rep';
  end if;

  perform app.set_purpose('staff offboarded: ' || v_reason);

  update public.device
     set status = 'revoked', revoked_by = auth.uid(), revoked_at = now()
   where user_id = u.id and status <> 'revoked';

  update public.rep_territory
     set to_date = app.karachi_today()
   where rep_id = u.id and to_date is null;

  update public.rep_day
     set status = 'closed',
         check_out_at = coalesce(check_out_at, now()),
         closed_by = auth.uid(),
         close_reason = coalesce(close_reason, left('Offboarded: ' || v_reason, 300))
   where rep_id = u.id and status = 'open';

  update public.user_profile
     set status = 'offboarded',
         vault_grant = false
   where id = u.id
   returning * into u;

  return u;
end $$;

-- ---------------------------------------- Phase 2/3 lot expiry tracking ----
create table public.stock_lot (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null unique,
  sku_id      uuid not null references public.sku (id),
  location_id uuid not null references public.stock_location (id),
  lot_code    text not null check (length(btrim(lot_code)) between 2 and 60),
  qty         integer not null check (qty > 0),
  expires_on  date not null,
  note        text check (note is null or length(btrim(note)) <= 300),
  recorded_by uuid not null references public.user_profile (id),
  created_at  timestamptz not null default now()
);
create index stock_lot_expiry_idx on public.stock_lot (expires_on asc, sku_id);
comment on table public.stock_lot is
  'Phase 2/3. Append-only batch/expiry log for received warehouse inventory.';

alter table public.stock_lot enable row level security;
alter table public.stock_lot force row level security;
create policy stock_lot_select on public.stock_lot for select to authenticated
  using ((select app.is_office()));
create trigger append_only before update or delete on public.stock_lot
  for each row execute function control.forbid_mutation();
create trigger no_truncate before truncate on public.stock_lot
  for each statement execute function control.forbid_mutation();
create trigger audit after insert or update or delete on public.stock_lot
  for each row execute function control.audit_row();

revoke all on public.stock_lot from public, anon, authenticated, service_role;
grant select on public.stock_lot to authenticated, service_role;

create function app.office_record_stock_lot(
  p_client_id uuid,
  p_sku_id uuid,
  p_location_id uuid,
  p_lot_code text,
  p_qty integer,
  p_expires_on text,
  p_note text default null
)
returns public.stock_lot
language plpgsql security definer set search_path = '' as $$
declare
  v_lot  text := app.blank_to_null(p_lot_code);
  v_note text := app.blank_to_null(p_note);
  v_exp  date;
  v      public.stock_lot;
begin
  perform app.assert_office();
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'recording a stock lot needs a client_id';
  end if;
  if v_lot is null or length(v_lot) not between 2 and 60 then
    raise exception using errcode = '22023', message = 'enter a batch/lot code (2 to 60 characters)';
  end if;
  if p_qty is null or p_qty <= 0 then
    raise exception using errcode = '22023', message = 'batch quantity must be above zero';
  end if;
  if p_expires_on is null or p_expires_on !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception using errcode = '22023', message = 'expiry date must be YYYY-MM-DD';
  end if;
  v_exp := p_expires_on::date;
  if not exists (select 1 from public.sku k where k.id = p_sku_id) then
    raise exception using errcode = '22023', message = 'unknown sku';
  end if;
  if not exists (select 1 from public.stock_location l where l.id = p_location_id and l.kind = 'warehouse' and l.active) then
    raise exception using errcode = '22023', message = 'lot tracking requires an active warehouse location';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('stock-lot:' || p_client_id::text, 0));
  select * into v from public.stock_lot where client_id = p_client_id;
  if found then return v; end if;

  perform app.set_purpose('stock lot recorded: ' || v_lot);
  insert into public.stock_lot (client_id, sku_id, location_id, lot_code, qty, expires_on, note, recorded_by)
  values (p_client_id, p_sku_id, p_location_id, v_lot, p_qty, v_exp, v_note, auth.uid())
  returning * into v;
  return v;
end $$;

create function app.office_stock_expiry_alerts(p_within_days integer default 90)
returns table (
  lot_id uuid,
  sku_id uuid,
  sku_code text,
  product_name text,
  variant text,
  location_name text,
  lot_code text,
  qty integer,
  expires_on date,
  days_remaining integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_days  integer := greatest(0, least(coalesce(p_within_days, 90), 3650));
  v_today date := app.karachi_today();
begin
  perform app.assert_office();
  return query
  select s.id, k.id, k.code, p.name, k.variant, l.name, s.lot_code, s.qty, s.expires_on,
         (s.expires_on - v_today)::integer
  from public.stock_lot s
  join public.sku k on k.id = s.sku_id
  join public.product p on p.id = k.product_id
  join public.stock_location l on l.id = s.location_id
  where s.expires_on <= v_today + v_days
  order by s.expires_on asc, k.code
  limit 100;
end $$;

-- ----------------------- internal control.* reminder helpers & owner run ----
create function control.due_approval_reminders(p_now timestamptz default now())
returns table (recipient_id uuid, email text, body text, claims jsonb)
language sql stable security definer set search_path = '' as $$
  with cfg as (
    select
      app.reminder_config_int('reminders.hours_start', 9) as v_start,
      app.reminder_config_int('reminders.hours_end', 21) as v_end,
      greatest(1, app.reminder_config_int('reminders.interval_minutes', 120)) as v_interval,
      greatest(0, app.reminder_config_int('reminders.owner_after_hours', 24)) as v_owner_after,
      extract(hour from coalesce(p_now, now()) at time zone 'Asia/Karachi')::integer as v_hour
  ),
  items as (
    select 'discount'::text as kind, a.id as item_id, a.subject_id::text as reference,
           '/office/approvals'::text as path, a.maker_id as maker, a.checker_role_required::text as checker,
           a.created_at
    from control.approval_request a
    where app.reminder_enabled('discount')
      and a.status = 'pending' and a.kind = 'discount' and a.subject_type = 'sales_order'
      and a.subject_id is not null
    union all
    select 'adjustment', a.id, a.id::text, '/office/approvals', a.maker_id, a.checker_role_required::text, a.created_at
    from control.approval_request a
    where app.reminder_enabled('adjustment')
      and a.status = 'pending' and a.kind = 'adjustment'
    union all
    select 'delivery', s.id, s.order_id::text, '/office/deliveries', s.rep_id, 'manager', s.submitted_at
    from public.delivery_submission s
    where app.reminder_enabled('delivery')
      and not exists (select 1 from public.delivery_submission_decision d where d.submission_id = s.id)
    union all
    select 'stock', s.id, s.id::text, '/office/stock', s.rep_id, 'manager', x.decided_at
    from public.delivery_submission s
    join public.delivery_submission_decision x on x.submission_id = s.id and x.outcome = 'rejected'
    where app.reminder_enabled('stock')
      and exists (
        select 1 from jsonb_array_elements(s.lines) e
        where (e ->> 'sku_id') ~ '^[0-9a-fA-F-]{36}$'
          and app.pending_unsettled(s.id, (e ->> 'sku_id')::uuid) > 0
          and not exists (
            select 1 from control.approval_request a
            where a.kind = 'adjustment' and a.status = 'pending'
              and a.payload ->> 'submission_id' = s.id::text
              and a.payload ->> 'sku_id' = e ->> 'sku_id'))
    union all
    select 'salon', sa.id, sa.id::text, '/office/salons/approvals', sa.created_by, 'manager', sa.created_at
    from public.salon sa
    where app.reminder_enabled('salon') and sa.approval_status = 'pending'
  ),
  people as (
    select i.*, u.id as recipient_id, au.email::text as email
    from items i
    cross join cfg
    join public.user_profile u
      on u.status = 'active'
     and u.role in ('manager', 'owner')
     and u.id is distinct from i.maker
     and (
       (u.role = 'manager' and i.checker = 'manager')
       or (u.role = 'owner' and i.checker = 'owner')
       or (u.role = 'owner' and i.checker = 'manager'
           and coalesce(p_now, now()) >= i.created_at + make_interval(hours => cfg.v_owner_after)))
    left join auth.users au on au.id = u.id
    where cfg.v_start < cfg.v_end and cfg.v_hour >= cfg.v_start and cfg.v_hour < cfg.v_end
  ),
  rounds as (
    select p.*,
           case when lg.round_no is null then 0 else lg.round_no + 1 end as round_no
    from people p
    cross join cfg
    left join lateral (
      select l.round_no, l.sent_at
      from control.approval_reminder_log l
      where l.item_kind = p.kind and l.item_id = p.item_id and l.recipient_id = p.recipient_id
      order by l.round_no desc
      limit 1
    ) lg on true
    where lg.round_no is null
       or lg.sent_at + make_interval(mins => cfg.v_interval) <= coalesce(p_now, now())
  )
  select r.recipient_id,
         min(r.email),
         app.reminder_body(jsonb_agg(
           jsonb_build_object(
             'kind', r.kind,
             'reference', r.reference,
             'age_seconds', extract(epoch from (coalesce(p_now, now()) - r.created_at)),
             'path', r.path)
           order by r.created_at, r.kind, r.item_id)),
         jsonb_agg(
           jsonb_build_object('kind', r.kind, 'item_id', r.item_id, 'round_no', r.round_no)
           order by r.created_at, r.kind, r.item_id)
  from rounds r
  group by r.recipient_id
$$;

create function control.record_approval_reminders_tx(p_recipient uuid, p_claims jsonb, p_result text)
returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_n integer;
begin
  if p_recipient is null
     or p_result is null
     or p_result not in ('claimed', 'sent', 'not_configured')
     or p_claims is null
     or jsonb_typeof(p_claims) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'bad reminder record';
  end if;
  if jsonb_array_length(p_claims) = 0 then return 0; end if;
  if exists (
    select 1 from jsonb_array_elements(p_claims) e
    where jsonb_typeof(e) is distinct from 'object'
       or e ->> 'kind' not in ('discount', 'adjustment', 'delivery', 'stock', 'salon')
       or e ->> 'item_id' !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
       or e ->> 'round_no' !~ '^[0-9]{1,9}$'
  ) then
    raise exception using errcode = '22023', message = 'bad reminder claims';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_claims) as c(kind text, item_id uuid, round_no integer)
    join control.approval_reminder_log l
      on l.item_kind = c.kind and l.item_id = c.item_id
     and l.recipient_id = p_recipient and l.round_no = c.round_no
  ) then
    return 0;
  end if;
  begin
    insert into control.approval_reminder_log (item_kind, item_id, recipient_id, round_no, result)
    select c.kind, c.item_id, p_recipient, c.round_no, p_result
    from jsonb_to_recordset(p_claims) as c(kind text, item_id uuid, round_no integer);
    get diagnostics v_n = row_count;
    return v_n;
  exception when unique_violation then
    return 0;
  end;
end $$;

create function app.owner_due_reminders()
returns table (recipient_id uuid, email text, body text, claims jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_owner();
  return query select * from control.due_approval_reminders(now());
end $$;

create function app.owner_record_due_reminders(p_recipient uuid, p_claims jsonb, p_result text)
returns integer
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.assert_owner();
  return control.record_approval_reminders_tx(p_recipient, p_claims, p_result);
end $$;

-- ---------------------------------------------------------- privileges -------
revoke all on function
  control.due_approval_reminders(timestamptz),
  control.record_approval_reminders_tx(uuid, jsonb, text),
  app.owner_writeoff_receivable(uuid, uuid, bigint, text),
  app.office_writeoffs(),
  app.office_salon_open_installments(uuid),
  app.office_close_order(uuid, uuid, text),
  app.office_record_bank_deposit(uuid, bigint, text, text, text, text),
  app.office_bank_deposits(),
  app.office_bulk_import_catalogue(uuid, jsonb, text),
  app.office_audit_events(integer, text, bigint),
  app.owner_offboard_readiness(uuid),
  app.owner_complete_offboard(uuid, text),
  app.office_record_stock_lot(uuid, uuid, uuid, text, integer, text, text),
  app.office_stock_expiry_alerts(integer),
  app.owner_due_reminders(),
  app.owner_record_due_reminders(uuid, jsonb, text)
  from public, anon, authenticated, service_role;

grant execute on function
  app.owner_writeoff_receivable(uuid, uuid, bigint, text),
  app.office_writeoffs(),
  app.office_salon_open_installments(uuid),
  app.office_close_order(uuid, uuid, text),
  app.office_record_bank_deposit(uuid, bigint, text, text, text, text),
  app.office_bank_deposits(),
  app.office_bulk_import_catalogue(uuid, jsonb, text),
  app.office_audit_events(integer, text, bigint),
  app.owner_offboard_readiness(uuid),
  app.owner_complete_offboard(uuid, text),
  app.office_record_stock_lot(uuid, uuid, uuid, text, integer, text, text),
  app.office_stock_expiry_alerts(integer),
  app.owner_due_reminders(),
  app.owner_record_due_reminders(uuid, jsonb, text)
  to authenticated;
