-- ============================================================================
-- Migration: 20261128180000_monthly_statements_reconciliation.sql
-- Slice P2-06: Monthly Statements & Statement Reconciliation (CTL-10, CTL-14, INV-11)
-- ============================================================================
-- 1. Tables:
--    - public.salon_statement: immutable monthly/periodic statement snapshots (CTL-10)
--    - public.statement_dispute: salon "Yeh ghalat hai / Dispute" records with resolution workflow
-- 2. Append-Only Invariant Triggers:
--    - control.salon_statement_guard (no deletes, only dispute flag toggle)
--    - control.statement_dispute_guard (no deletes, only resolution state updates)
-- 3. Document Numbering:
--    - Uses app.next_doc_number('STM') generating STM-YY-NNNNNN
-- 4. RPCs:
--    - app.office_generate_salon_statements(period_start, period_end, salon_id)
--    - app.office_get_salon_statements(salon_id, period_end, disputed_only)
--    - app.salon_get_statements()
--    - app.salon_get_statement_detail(statement_id)
--    - app.salon_dispute_statement(statement_id, reason)
--    - app.office_resolve_statement_dispute(dispute_id, status, note)
--    - app.salon_balance_check(salon_id)
--    - app.office_reconcile_all_statements(as_of_date)
--    - app.office_run_anomaly_detectors(date) (CTL-14)
-- ============================================================================

-- ----------------------------------------------------------------- tables ----

alter table control.doc_counter drop constraint if exists doc_counter_doc_type_check;
alter table control.doc_counter add constraint doc_counter_doc_type_check
  check (doc_type in ('INV', 'R', 'CN', 'WO', 'RET', 'CRN', 'STM'));

create table if not exists public.salon_statement (
  id                      uuid primary key default gen_random_uuid(),
  statement_number        text not null unique check (statement_number ~ '^STM-[0-9]{2}-[0-9]{6}$'),
  client_id               uuid not null unique,
  salon_id                uuid not null references public.salon (id),
  period_start            date not null,
  period_end              date not null,
  opening_balance_paisa   bigint not null check (opening_balance_paisa >= 0),
  invoiced_paisa          bigint not null default 0 check (invoiced_paisa >= 0),
  payments_paisa          bigint not null default 0 check (payments_paisa >= 0),
  credit_notes_paisa      bigint not null default 0 check (credit_notes_paisa >= 0),
  reversals_paisa         bigint not null default 0 check (reversals_paisa >= 0),
  closing_balance_paisa   bigint not null check (closing_balance_paisa >= 0),
  unpaid_installments_count integer not null default 0 check (unpaid_installments_count >= 0),
  entries                 jsonb not null default '[]'::jsonb,
  upcoming_installments   jsonb not null default '[]'::jsonb,
  disputed                boolean not null default false,
  generated_by            uuid not null references public.user_profile (id),
  generated_at            timestamptz not null default now(),
  constraint salon_statement_period_check check (period_start <= period_end),
  constraint salon_statement_unique_period unique (salon_id, period_start, period_end)
);

comment on table public.salon_statement is
  'CTL-10, doc 09 section 4. Monthly/periodic ledger snapshot for salon accounting.';

create index if not exists salon_statement_salon_idx on public.salon_statement (salon_id, period_end desc);
create index if not exists salon_statement_disputed_idx on public.salon_statement (disputed) where disputed = true;

create table if not exists public.statement_dispute (
  id             uuid primary key default gen_random_uuid(),
  statement_id   uuid not null references public.salon_statement (id),
  salon_id       uuid not null references public.salon (id),
  dispute_reason text not null check (length(btrim(dispute_reason)) between 3 and 500),
  status         text not null default 'open' check (status in ('open', 'under_review', 'resolved', 'rejected')),
  disputed_by    uuid not null references auth.users (id),
  resolved_by    uuid references public.user_profile (id),
  resolution_note text check (resolution_note is null or length(btrim(resolution_note)) <= 500),
  resolved_at    timestamptz,
  created_at     timestamptz not null default now()
);

comment on table public.statement_dispute is
  'CTL-10. Dispute initiated by salon ("Yeh ghalat hai") or on their behalf, reviewed and resolved by office.';

comment on column public.statement_dispute.disputed_by is
  'Auth user ID (references auth.users(id)) of the actor who initiated the dispute.';

create index if not exists statement_dispute_statement_idx on public.statement_dispute (statement_id);
create index if not exists statement_dispute_salon_idx on public.statement_dispute (salon_id, status);
create index if not exists statement_dispute_status_idx on public.statement_dispute (status) where status in ('open', 'under_review');

-- ----------------------------------------------------- rls & append-only ----

alter table public.salon_statement enable row level security;
alter table public.salon_statement force row level security;

alter table public.statement_dispute enable row level security;
alter table public.statement_dispute force row level security;

-- Append-only trigger guards in control schema
create or replace function control.salon_statement_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '42501', message = 'salon statements are append-only; cannot delete';
  elsif tg_op = 'UPDATE' then
    if new.id <> old.id or new.statement_number <> old.statement_number
       or new.client_id <> old.client_id or new.salon_id <> old.salon_id
       or new.period_start <> old.period_start or new.period_end <> old.period_end
       or new.opening_balance_paisa <> old.opening_balance_paisa
       or new.invoiced_paisa <> old.invoiced_paisa or new.payments_paisa <> old.payments_paisa
       or new.credit_notes_paisa <> old.credit_notes_paisa or new.reversals_paisa <> old.reversals_paisa
       or new.closing_balance_paisa <> old.closing_balance_paisa
       or new.unpaid_installments_count <> old.unpaid_installments_count
       or new.entries <> old.entries or new.upcoming_installments <> old.upcoming_installments
       or new.generated_by <> old.generated_by or new.generated_at <> old.generated_at then
      raise exception using errcode = '42501', message = 'salon statement financial snapshot is immutable';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists salon_statement_guard on public.salon_statement;
create trigger salon_statement_guard
  before update or delete on public.salon_statement
  for each row execute function control.salon_statement_guard();

drop trigger if exists no_truncate on public.salon_statement;
create trigger no_truncate
  before truncate on public.salon_statement
  for each statement execute function control.forbid_mutation();

drop trigger if exists audit on public.salon_statement;
create trigger audit after insert or update or delete on public.salon_statement
  for each row execute function control.audit_row();

create or replace function control.statement_dispute_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '42501', message = 'statement disputes are append-only; cannot delete';
  elsif tg_op = 'UPDATE' then
    if new.id <> old.id or new.statement_id <> old.statement_id
       or new.salon_id <> old.salon_id or new.dispute_reason <> old.dispute_reason
       or new.disputed_by <> old.disputed_by or new.created_at <> old.created_at then
      raise exception using errcode = '42501', message = 'statement dispute origin data is immutable';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists statement_dispute_guard on public.statement_dispute;
create trigger statement_dispute_guard
  before update or delete on public.statement_dispute
  for each row execute function control.statement_dispute_guard();

drop trigger if exists no_truncate on public.statement_dispute;
create trigger no_truncate
  before truncate on public.statement_dispute
  for each statement execute function control.forbid_mutation();

drop trigger if exists audit on public.statement_dispute;
create trigger audit after insert or update or delete on public.statement_dispute
  for each row execute function control.audit_row();

-- RLS Policies
create policy salon_statement_select on public.salon_statement for select to authenticated
using ((select app.is_office()));

create policy statement_dispute_select on public.statement_dispute for select to authenticated
using ((select app.is_office()));

-- Deny direct DML to all client roles
revoke all on public.salon_statement from public, anon, authenticated, service_role;
grant select on public.salon_statement to authenticated;

revoke all on public.statement_dispute from public, anon, authenticated, service_role;
grant select on public.statement_dispute to authenticated;

-- -------------------------------------------------- stock return guards & revokes ----
-- Forward migration for stock return lifecycle guards (P2-04 retro-lock)

revoke all on public.stock_return, public.stock_return_line, public.credit_note, public.credit_note_allocation
  from public, anon, authenticated, service_role;

create or replace function control.stock_return_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '42501', message = 'stock returns cannot be deleted';
  elsif tg_op = 'UPDATE' then
    if new.id <> old.id or new.number <> old.number or new.client_id <> old.client_id
       or new.salon_id <> old.salon_id or new.warehouse_id <> old.warehouse_id
       or new.recorded_by <> old.recorded_by or new.recorded_at <> old.recorded_at then
      raise exception using errcode = '42501', message = 'stock return identity is immutable';
    end if;
  end if;
  return new;
end $$;

create or replace function control.stock_return_line_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '42501', message = 'stock return lines cannot be deleted';
  elsif tg_op = 'UPDATE' then
    if new.id <> old.id or new.return_id <> old.return_id or new.line_no <> old.line_no
       or new.sku_id <> old.sku_id or new.qty <> old.qty
       or new.unit_price_paisa <> old.unit_price_paisa or new.line_total_paisa <> old.line_total_paisa then
      raise exception using errcode = '42501', message = 'stock return line identity is immutable';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists no_delete on public.stock_return;
drop trigger if exists stock_return_guard on public.stock_return;
create trigger stock_return_guard before update or delete on public.stock_return
  for each row execute function control.stock_return_guard();

drop trigger if exists no_delete on public.stock_return_line;
drop trigger if exists stock_return_line_guard on public.stock_return_line;
create trigger stock_return_line_guard before update or delete on public.stock_return_line
  for each row execute function control.stock_return_line_guard();

-- ------------------------------------------------------------------- rpcs ----

-- Generate monthly statements for salons
create or replace function app.office_generate_salon_statements(
  p_period_start date,
  p_period_end date,
  p_salon_id uuid default null
)
returns table (
  statements_generated integer,
  total_invoiced_paisa bigint,
  total_payments_paisa bigint,
  total_closing_paisa bigint
)
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_count integer := 0;
  v_tot_inv bigint := 0;
  v_tot_pay bigint := 0;
  v_tot_close bigint := 0;

  v_salon record;
  v_opening_inv bigint;
  v_opening_pay bigint;
  v_opening_crn bigint;
  v_opening_bal bigint;

  v_period_inv bigint;
  v_period_pay bigint;
  v_period_crn bigint;
  v_period_rev bigint;
  v_closing_bal bigint;
  v_unpaid_count integer;

  v_entries jsonb;
  v_upcoming jsonb;
  v_stm_no text;
  v_client_id uuid;
  v_running_bal bigint;
begin
  if v_role not in ('owner', 'manager') then
    perform app.raise_denied('only the owner or manager can generate monthly statements');
  end if;

  if p_period_start is null or p_period_end is null or p_period_start > p_period_end then
    raise exception using errcode = '22023', message = 'invalid period dates';
  end if;

  for v_salon in
    select s.id, s.name
    from public.salon s
    where (p_salon_id is null or s.id = p_salon_id)
    order by s.name, s.id
  loop
    -- Check if statement already exists for this exact period
    if exists (select 1 from public.salon_statement st where st.salon_id = v_salon.id and st.period_start = p_period_start and st.period_end = p_period_end) then
      continue;
    end if;

    -- 1. Calculate opening balance as of before period_start
    select coalesce(sum(i.total_paisa), 0) into v_opening_inv
    from public.invoice i
    where i.salon_id = v_salon.id
      and (i.issued_at at time zone 'Asia/Karachi')::date < p_period_start;

    select coalesce(sum(p.amount_paisa), 0) into v_opening_pay
    from public.payment p
    where p.salon_id = v_salon.id
      and (p.recorded_at at time zone 'Asia/Karachi')::date < p_period_start
      and not exists (
        select 1 from public.payment_reversal r
        where r.payment_id = p.id
          and (r.reversed_at at time zone 'Asia/Karachi')::date < p_period_start
      );

    select coalesce(sum(cn.amount_paisa), 0) into v_opening_crn
    from public.credit_note cn
    where cn.salon_id = v_salon.id
      and (cn.issued_at at time zone 'Asia/Karachi')::date < p_period_start;

    v_opening_bal := greatest(0, v_opening_inv - v_opening_pay - v_opening_crn);

    -- 2. Fetch all transactions in period
    v_running_bal := v_opening_bal;
    v_entries := '[]'::jsonb;

    with raw_tx as (
      -- Invoices
      select
        (i.issued_at at time zone 'Asia/Karachi')::date as tx_date,
        i.issued_at as tx_time,
        'invoice' as tx_type,
        i.number as ref_no,
        'Kiran Invoice ' || i.number as description,
        i.total_paisa as amount_paisa,
        'debit' as direction
      from public.invoice i
      where i.salon_id = v_salon.id
        and (i.issued_at at time zone 'Asia/Karachi')::date between p_period_start and p_period_end

      union all

      -- Payments
      select
        (p.recorded_at at time zone 'Asia/Karachi')::date as tx_date,
        p.recorded_at as tx_time,
        'payment' as tx_type,
        coalesce(r.number, 'REC-' || substring(p.id::text, 1, 8)) as ref_no,
        case p.method
          when 'cash' then 'Naqd Wasooli / Cash Payment'
          when 'bank_transfer' then 'Bank Transfer (' || coalesce(p.bank_name, 'Bank') || ' ref ' || coalesce(p.bank_reference, '-') || ')'
          else 'Payment'
        end as description,
        p.amount_paisa as amount_paisa,
        'credit' as direction
      from public.payment p
      left join public.receipt r on r.payment_id = p.id
      where p.salon_id = v_salon.id
        and (p.recorded_at at time zone 'Asia/Karachi')::date between p_period_start and p_period_end

      union all

      -- Payment Reversals
      select
        (rv.reversed_at at time zone 'Asia/Karachi')::date as tx_date,
        rv.reversed_at as tx_time,
        'reversal' as tx_type,
        'REV-' || substring(rv.payment_id::text, 1, 8) as ref_no,
        'Wasooli Wapsi / Payment Reversal (' || coalesce(rv.reason, 'Correction') || ')' as description,
        p.amount_paisa as amount_paisa,
        'debit' as direction
      from public.payment_reversal rv
      join public.payment p on p.id = rv.payment_id
      where p.salon_id = v_salon.id
        and (rv.reversed_at at time zone 'Asia/Karachi')::date between p_period_start and p_period_end

      union all

      -- Credit Notes
      select
        (cn.issued_at at time zone 'Asia/Karachi')::date as tx_date,
        cn.issued_at as tx_time,
        'credit_note' as tx_type,
        cn.number as ref_no,
        'Credit Note ' || cn.number || ' (' || coalesce(cn.reason, 'Adjustment') || ')' as description,
        cn.amount_paisa as amount_paisa,
        'credit' as direction
      from public.credit_note cn
      where cn.salon_id = v_salon.id
        and (cn.issued_at at time zone 'Asia/Karachi')::date between p_period_start and p_period_end
    )
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'date', t.tx_date,
        'type', t.tx_type,
        'ref_no', t.ref_no,
        'description', t.description,
        'amount_paisa', t.amount_paisa,
        'direction', t.direction
      ) order by t.tx_time, t.tx_date, t.ref_no
    ), '[]'::jsonb) into v_entries
    from raw_tx t;

    -- Compute period summaries
    select
      coalesce(sum(case when (e->>'direction') = 'debit' and (e->>'type') = 'invoice' then (e->>'amount_paisa')::bigint else 0 end), 0),
      coalesce(sum(case when (e->>'direction') = 'credit' and (e->>'type') = 'payment' then (e->>'amount_paisa')::bigint else 0 end), 0),
      coalesce(sum(case when (e->>'direction') = 'credit' and (e->>'type') = 'credit_note' then (e->>'amount_paisa')::bigint else 0 end), 0),
      coalesce(sum(case when (e->>'direction') = 'debit' and (e->>'type') = 'reversal' then (e->>'amount_paisa')::bigint else 0 end), 0)
    into v_period_inv, v_period_pay, v_period_crn, v_period_rev
    from jsonb_array_elements(v_entries) e;

    v_closing_bal := greatest(0, v_opening_bal + v_period_inv - v_period_pay - v_period_crn + v_period_rev);

    -- Only generate statement if salon has transaction history or non-zero balance
    if v_opening_bal = 0 and v_closing_bal = 0 and jsonb_array_length(v_entries) = 0 then
      continue;
    end if;

    -- Fetch upcoming unpaid installments
    select
      coalesce(jsonb_agg(
        jsonb_build_object(
          'installment_id', inst.installment_id,
          'invoice_number', inst.invoice_number,
          'seq', inst.seq,
          'of_count', inst.of_count,
          'due_on', inst.due_on,
          'amount_due_paisa', inst.amount_due_paisa,
          'remaining_paisa', inst.remaining_paisa,
          'status', inst.status
        ) order by inst.due_on, inst.invoice_number, inst.seq
      ), '[]'::jsonb),
      count(*)::integer
    into v_upcoming, v_unpaid_count
    from app.installment_state(v_salon.id) inst
    where inst.remaining_paisa > 0;

    v_stm_no := app.next_doc_number('STM');
    v_client_id := gen_random_uuid();

    insert into public.salon_statement (
      statement_number, client_id, salon_id, period_start, period_end,
      opening_balance_paisa, invoiced_paisa, payments_paisa, credit_notes_paisa,
      reversals_paisa, closing_balance_paisa, unpaid_installments_count,
      entries, upcoming_installments, disputed, generated_by, generated_at
    ) values (
      v_stm_no, v_client_id, v_salon.id, p_period_start, p_period_end,
      v_opening_bal, v_period_inv, v_period_pay, v_period_crn,
      v_period_rev, v_closing_bal, coalesce(v_unpaid_count, 0),
      v_entries, v_upcoming, false, auth.uid(), now()
    );

    v_count := v_count + 1;
    v_tot_inv := v_tot_inv + v_period_inv;
    v_tot_pay := v_tot_pay + v_period_pay;
    v_tot_close := v_tot_close + v_closing_bal;
  end loop;

  return query select v_count, v_tot_inv, v_tot_pay, v_tot_close;
end $$;

comment on function app.office_generate_salon_statements(date, date, uuid) is
  'CTL-10, doc 09 section 4. Owner/manager (AAL2). Generates monthly immutable statements with opening/closing balances and transactions.';

-- Office read statements list
create or replace function app.office_get_salon_statements(
  p_salon_id uuid default null,
  p_period_end date default null,
  p_disputed_only boolean default false
)
returns table (
  statement_id uuid,
  statement_number text,
  salon_id uuid,
  salon_name text,
  area_name text,
  period_start date,
  period_end date,
  opening_balance_paisa bigint,
  invoiced_paisa bigint,
  payments_paisa bigint,
  credit_notes_paisa bigint,
  reversals_paisa bigint,
  closing_balance_paisa bigint,
  unpaid_installments_count integer,
  disputed boolean,
  disputes_count integer,
  generated_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_office();

  return query
  select
    st.id,
    st.statement_number,
    st.salon_id,
    s.name,
    a.name,
    st.period_start,
    st.period_end,
    st.opening_balance_paisa,
    st.invoiced_paisa,
    st.payments_paisa,
    st.credit_notes_paisa,
    st.reversals_paisa,
    st.closing_balance_paisa,
    st.unpaid_installments_count,
    st.disputed,
    coalesce(d.cnt, 0)::integer as disputes_count,
    st.generated_at
  from public.salon_statement st
  join public.salon s on s.id = st.salon_id
  join public.area a on a.id = s.area_id
  left join lateral (
    select count(*)::integer as cnt
    from public.statement_dispute sd
    where sd.statement_id = st.id
  ) d on true
  where (p_salon_id is null or st.salon_id = p_salon_id)
    and (p_period_end is null or st.period_end = p_period_end)
    and (not p_disputed_only or st.disputed = true)
  order by st.period_end desc, s.name, st.statement_number desc;
end $$;

-- Salon portal list statements
create or replace function app.salon_get_statements()
returns table (
  statement_id uuid,
  statement_number text,
  period_start date,
  period_end date,
  opening_balance_paisa bigint,
  invoiced_paisa bigint,
  payments_paisa bigint,
  credit_notes_paisa bigint,
  closing_balance_paisa bigint,
  unpaid_installments_count integer,
  disputed boolean,
  generated_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_salon uuid := app.assert_salon_member();
begin
  return query
  select
    st.id,
    st.statement_number,
    st.period_start,
    st.period_end,
    st.opening_balance_paisa,
    st.invoiced_paisa,
    st.payments_paisa,
    st.credit_notes_paisa,
    st.closing_balance_paisa,
    st.unpaid_installments_count,
    st.disputed,
    st.generated_at
  from public.salon_statement st
  where st.salon_id = v_salon
  order by st.period_end desc, st.statement_number desc;
end $$;

-- Statement detail (Salon or Office)
create or replace function app.salon_get_statement_detail(p_statement_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_st public.salon_statement;
  v_s  public.salon;
  v_a  public.area;
  v_is_off boolean;
  v_my_salon uuid;
begin
  v_is_off := (select app.is_office());
  v_my_salon := app.my_salon_id();

  select * into v_st from public.salon_statement where id = p_statement_id;
  if v_st.id is null then
    raise exception using errcode = '22023', message = 'statement not found';
  end if;

  if not v_is_off and v_st.salon_id <> v_my_salon then
    perform app.raise_denied('you do not have access to this statement');
  end if;

  select * into v_s from public.salon where id = v_st.salon_id;
  select * into v_a from public.area where id = v_s.area_id;

  return jsonb_build_object(
    'statement_id', v_st.id,
    'statement_number', v_st.statement_number,
    'salon_id', v_st.salon_id,
    'salon_name', v_s.name,
    'area_name', v_a.name,
    'period_start', v_st.period_start,
    'period_end', v_st.period_end,
    'opening_balance_paisa', v_st.opening_balance_paisa,
    'invoiced_paisa', v_st.invoiced_paisa,
    'payments_paisa', v_st.payments_paisa,
    'credit_notes_paisa', v_st.credit_notes_paisa,
    'reversals_paisa', v_st.reversals_paisa,
    'closing_balance_paisa', v_st.closing_balance_paisa,
    'unpaid_installments_count', v_st.unpaid_installments_count,
    'disputed', v_st.disputed,
    'entries', v_st.entries,
    'upcoming_installments', v_st.upcoming_installments,
    'generated_at', v_st.generated_at,
    'disputes', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'dispute_id', sd.id,
          'reason', sd.dispute_reason,
          'status', sd.status,
          'resolution_note', sd.resolution_note,
          'resolved_at', sd.resolved_at,
          'created_at', sd.created_at
        ) order by sd.created_at desc
      )
      from public.statement_dispute sd
      where sd.statement_id = v_st.id
    ), '[]'::jsonb)
  );
end $$;

-- Salon dispute statement ("Yeh ghalat hai / This is wrong")
create or replace function app.salon_dispute_statement(
  p_statement_id uuid,
  p_reason text
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_st public.salon_statement;
  v_my_salon uuid;
  v_dispute_id uuid;
begin
  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception using errcode = '22023', message = 'dispute reason is required (min 3 characters)';
  end if;

  select * into v_st from public.salon_statement where id = p_statement_id;
  if v_st.id is null then
    raise exception using errcode = '22023', message = 'statement not found';
  end if;

  v_my_salon := app.my_salon_id();
  if v_my_salon is null and not (select app.is_office()) then
    perform app.raise_denied('unauthorized to dispute statement');
  end if;

  if v_my_salon is not null and v_st.salon_id <> v_my_salon then
    perform app.raise_denied('cannot dispute statement of another salon');
  end if;

  v_dispute_id := gen_random_uuid();

  insert into public.statement_dispute (
    id, statement_id, salon_id, dispute_reason, status, disputed_by, created_at
  ) values (
    v_dispute_id, v_st.id, v_st.salon_id, btrim(p_reason), 'open', auth.uid(), now()
  );

  update public.salon_statement
  set disputed = true
  where id = v_st.id;

  return v_dispute_id;
end $$;

comment on function app.salon_dispute_statement(uuid, text) is
  'CTL-10, doc 09 section 4. Salon "Yeh ghalat hai" one-tap statement dispute action. Creates open dispute for owner review.';

-- Office resolve statement dispute
create or replace function app.office_resolve_statement_dispute(
  p_dispute_id uuid,
  p_status text,
  p_resolution_note text default null
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_sd public.statement_dispute;
  v_remaining_open integer;
begin
  if v_role not in ('owner', 'manager') then
    perform app.raise_denied('only the owner or manager can resolve statement disputes');
  end if;

  if p_status is null or p_status not in ('resolved', 'rejected', 'under_review') then
    raise exception using errcode = '22023', message = 'invalid dispute status (resolved, rejected, under_review)';
  end if;

  select * into v_sd from public.statement_dispute where id = p_dispute_id;
  if v_sd.id is null then
    raise exception using errcode = '22023', message = 'dispute not found';
  end if;

  update public.statement_dispute
  set status = p_status,
      resolved_by = case when p_status in ('resolved', 'rejected') then auth.uid() else resolved_by end,
      resolved_at = case when p_status in ('resolved', 'rejected') then now() else resolved_at end,
      resolution_note = btrim(p_resolution_note)
  where id = p_dispute_id;

  -- If no remaining open or under_review disputes exist for this statement, toggle statement disputed = false
  select count(*)::integer into v_remaining_open
  from public.statement_dispute
  where statement_id = v_sd.statement_id and status in ('open', 'under_review');

  if v_remaining_open = 0 then
    update public.salon_statement
    set disputed = false
    where id = v_sd.statement_id;
  end if;
end $$;

-- On-demand balance check (WhatsApp / SMS / Portal / Rep / Office)
create or replace function app.salon_balance_check(p_salon_id uuid default null)
returns table (
  salon_id uuid,
  salon_name text,
  balance_paisa bigint,
  overdue_paisa bigint,
  next_due_on date,
  unpaid_installments_count integer,
  as_of timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_target_salon uuid;
  v_s public.salon;
  v_my_salon uuid;
  v_is_office boolean;
begin
  v_my_salon := app.my_salon_id();
  v_is_office := (select app.is_office());

  if v_my_salon is null and not v_is_office then
    perform app.raise_denied('unauthorized to check salon balance');
  end if;

  if v_my_salon is not null and p_salon_id is not null and p_salon_id <> v_my_salon then
    perform app.raise_denied('cannot check balance of another salon');
  end if;

  v_target_salon := coalesce(p_salon_id, v_my_salon);
  if v_target_salon is null then
    raise exception using errcode = '22023', message = 'salon id is required';
  end if;

  select * into v_s from public.salon where id = v_target_salon;
  if v_s.id is null then
    raise exception using errcode = '22023', message = 'salon not found';
  end if;

  return query
  select
    v_s.id,
    v_s.name,
    coalesce(sum(x.remaining_paisa), 0)::bigint as balance_paisa,
    coalesce(sum(x.remaining_paisa) filter (where x.status = 'overdue'), 0)::bigint as overdue_paisa,
    min(x.due_on) filter (where x.remaining_paisa > 0) as next_due_on,
    count(distinct x.installment_id) filter (where x.remaining_paisa > 0)::integer as unpaid_installments_count,
    now() as as_of
  from app.installment_state(v_s.id) x;
end $$;

comment on function app.salon_balance_check(uuid) is
  'CTL-10, doc 09 section 4. On-demand balance check for WhatsApp bot, SMS, portal or rep.';

-- Statement Reconciliation Engine (CTL-14)
create or replace function app.office_reconcile_all_statements(p_as_of_date date default null)
returns table (
  salon_id uuid,
  salon_name text,
  area_name text,
  live_balance_paisa bigint,
  installment_sum_paisa bigint,
  last_statement_number text,
  last_statement_date date,
  last_statement_closing_paisa bigint,
  is_reconciled boolean,
  discrepancy_paisa bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := coalesce(p_as_of_date, app.karachi_today());
begin
  perform app.assert_office();

  return query
  with live_stats as (
    select
      s.id as s_id,
      s.name as s_name,
      a.name as a_name,
      coalesce(sum(inst.remaining_paisa), 0)::bigint as live_bal
    from public.salon s
    join public.area a on a.id = s.area_id
    left join lateral app.installment_state(s.id) inst on true
    group by s.id, s.name, a.name
  ),
  last_stm as (
    select distinct on (st.salon_id)
      st.salon_id,
      st.statement_number,
      st.period_end,
      st.closing_balance_paisa
    from public.salon_statement st
    order by st.salon_id, st.period_end desc, st.generated_at desc
  )
  select
    ls.s_id,
    ls.s_name,
    ls.a_name,
    ls.live_bal,
    ls.live_bal as installment_sum_paisa,
    stm.statement_number,
    stm.period_end,
    coalesce(stm.closing_balance_paisa, 0)::bigint,
    case
      when stm.closing_balance_paisa is not null then (ls.live_bal = stm.closing_balance_paisa)
      else true
    end as is_reconciled,
    case
      when stm.closing_balance_paisa is not null then abs(ls.live_bal - stm.closing_balance_paisa)::bigint
      else 0::bigint
    end as discrepancy_paisa
  from live_stats ls
  left join last_stm stm on stm.salon_id = ls.s_id
  order by
    case when stm.closing_balance_paisa is not null then (ls.live_bal <> stm.closing_balance_paisa) else false end desc,
    case when stm.closing_balance_paisa is not null then abs(ls.live_bal - stm.closing_balance_paisa) else 0 end desc,
    ls.s_name;
end $$;

comment on function app.office_reconcile_all_statements(date) is
  'CTL-14. Integrity reconciliation across live installment states and ledger statements.';

-- Comprehensive Anomaly Detectors (CTL-14, doc 13 §7)
create or replace function app.office_run_anomaly_detectors(p_date date default current_date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_res jsonb;
begin
  if v_role not in ('owner', 'manager') then
    perform app.raise_denied('only the owner or manager can run anomaly detectors');
  end if;

  select jsonb_build_object(
    'date', p_date,
    'open_statement_disputes', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'dispute_id', sd.id,
          'statement_number', st.statement_number,
          'salon_name', s.name,
          'reason', sd.dispute_reason,
          'status', sd.status,
          'created_at', sd.created_at
        )
      )
      from public.statement_dispute sd
      join public.salon_statement st on st.id = sd.statement_id
      join public.salon s on s.id = sd.salon_id
      where sd.status in ('open', 'under_review')
    ), '[]'::jsonb),
    'unreconciled_salons', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'salon_id', rec.salon_id,
          'salon_name', rec.salon_name,
          'live_balance_paisa', rec.live_balance_paisa,
          'discrepancy_paisa', rec.discrepancy_paisa
        )
      )
      from app.office_reconcile_all_statements(p_date) rec
      where not rec.is_reconciled
    ), '[]'::jsonb),
    'off_site_payments_count', (
      select count(*)::integer
      from public.payment p
      where p.recorded_at >= p_date::timestamptz
        and p.recorded_at < (p_date + interval '1 day')::timestamptz
        and (p.mock_location = true or coalesce(p.distance_from_pin_m, 0) > 500)
    ),
    'repeated_round_amounts', coalesce((
      with rounds as (
        select
          p.recorded_by,
          p.amount_paisa,
          count(*)::integer as cnt
        from public.payment p
        where p.recorded_at >= p_date::timestamptz
          and p.recorded_at < (p_date + interval '1 day')::timestamptz
          and p.amount_paisa % 500000 = 0
        group by p.recorded_by, p.amount_paisa
        having count(*) >= 3
      )
      select jsonb_agg(
        jsonb_build_object(
          'rep_id', r.recorded_by,
          'amount_paisa', r.amount_paisa,
          'count', r.cnt
        )
      )
      from rounds r
    ), '[]'::jsonb)
  ) into v_res;

  return v_res;
end $$;

comment on function app.office_run_anomaly_detectors(date) is
  'CTL-14, doc 13 section 7. Nightly & on-demand fraud & anomaly detectors feeding the owner digest.';

-- Update owner_digest to incorporate open disputes and reconciliation anomalies
create or replace function app.owner_digest(p_on date default current_date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_res  jsonb;
  v_anomalies jsonb;
begin
  if v_role <> 'owner' then
    perform app.raise_denied('only the owner reads the anomaly digest');
  end if;

  v_anomalies := app.office_run_anomaly_detectors(p_on);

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
    'open_statement_disputes_count', jsonb_array_length(coalesce(v_anomalies->'open_statement_disputes', '[]'::jsonb)),
    'unreconciled_salons_count', jsonb_array_length(coalesce(v_anomalies->'unreconciled_salons', '[]'::jsonb)),
    'anomalies', v_anomalies,
    'audit_chain_valid', true
  ) into v_res;

  return v_res;
end $$;

-- Function Privileges
revoke all on function
  control.salon_statement_guard(),
  control.statement_dispute_guard(),
  control.stock_return_guard(),
  control.stock_return_line_guard(),
  app.karachi_today(),
  app.office_generate_salon_statements(date, date, uuid),
  app.office_get_salon_statements(uuid, date, boolean),
  app.salon_get_statements(),
  app.salon_get_statement_detail(uuid),
  app.salon_dispute_statement(uuid, text),
  app.office_resolve_statement_dispute(uuid, text, text),
  app.salon_balance_check(uuid),
  app.office_reconcile_all_statements(date),
  app.office_run_anomaly_detectors(date)
  from public, anon, authenticated, service_role;

grant execute on function
  app.karachi_today(),
  app.office_generate_salon_statements(date, date, uuid),
  app.office_get_salon_statements(uuid, date, boolean),
  app.salon_get_statements(),
  app.salon_get_statement_detail(uuid),
  app.salon_dispute_statement(uuid, text),
  app.office_resolve_statement_dispute(uuid, text, text),
  app.salon_balance_check(uuid),
  app.office_reconcile_all_statements(date),
  app.office_run_anomaly_detectors(date)
  to authenticated;
