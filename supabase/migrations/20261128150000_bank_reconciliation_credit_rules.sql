-- =============================================================================
-- Migration: 20261128150000_bank_reconciliation_credit_rules.sql
-- Description:
--   - PAY-06: Bank Reconciliation (CSV statement import, auto-match, manual link/unlink)
--   - PAY-08: Overdue Escalation Ladder & Timers (-2d to +60d, automated credit block)
--   - PAY-09: Automatic Credit Limit Rules & Progression (+25% / -30%, graduation to INST4)
-- Invariants:
--   - Deny by default; office AAL2 for modifications
--   - Append-only audit trail with SHA-256 hash chains
--   - Money in integer paisa (bigint)
-- =============================================================================

-- ----------------------------------------------------------------- schema ----

create table if not exists public.bank_statement_import (
  id             uuid primary key default gen_random_uuid(),
  bank_name      text not null check (length(btrim(bank_name)) between 2 and 100),
  account_number text check (account_number is null or length(btrim(account_number)) between 4 and 50),
  filename       text not null check (length(btrim(filename)) between 1 and 255),
  line_count     integer not null default 0 check (line_count >= 0),
  imported_by    uuid not null references public.user_profile (id),
  created_at     timestamptz not null default now()
);

comment on table public.bank_statement_import is
  'PAY-06. Record of imported bank statements for reconciliation against salon transfers and cash deposits.';

create table if not exists public.bank_statement_line (
  id                 uuid primary key default gen_random_uuid(),
  import_id          uuid not null references public.bank_statement_import (id),
  line_no            integer not null check (line_no >= 1),
  txn_date           date not null,
  description        text not null check (length(btrim(description)) >= 1),
  reference          text,
  amount_paisa       bigint not null, -- positive: bank credit/inflow (transfers, deposits); negative: debit
  balance_paisa      bigint,
  status             text not null default 'unmatched' check (status in ('unmatched', 'matched', 'ignored', 'manual_match')),
  matched_payment_id uuid references public.payment (id),
  matched_deposit_id uuid references public.bank_deposit (id),
  match_method       text check (match_method in ('auto_exact', 'auto_fuzzy', 'manual', 'ignored')),
  matched_by         uuid references public.user_profile (id),
  matched_at         timestamptz,
  notes              text,
  created_at         timestamptz not null default now(),
  constraint bank_line_match_target check (
    (status in ('unmatched', 'ignored') and matched_payment_id is null and matched_deposit_id is null) or
    (status in ('matched', 'manual_match') and (matched_payment_id is not null or matched_deposit_id is not null))
  )
);

create index if not exists bank_statement_line_status_idx on public.bank_statement_line (status, txn_date desc);
create index if not exists bank_statement_line_payment_idx on public.bank_statement_line (matched_payment_id) where matched_payment_id is not null;
create index if not exists bank_statement_line_deposit_idx on public.bank_statement_line (matched_deposit_id) where matched_deposit_id is not null;

comment on table public.bank_statement_line is
  'PAY-06. Granular statement lines with link to matched bank transfers or bank cash deposits.';

-- ----------------------------------------------------------------- security & triggers ----

alter table public.bank_statement_import enable row level security;
alter table public.bank_statement_import force row level security;

alter table public.bank_statement_line enable row level security;
alter table public.bank_statement_line force row level security;

create policy bank_statement_import_select on public.bank_statement_import for select to authenticated
  using ((select app.is_office()));

create policy bank_statement_line_select on public.bank_statement_line for select to authenticated
  using ((select app.is_office()));

create trigger no_truncate before truncate on public.bank_statement_import
  for each statement execute function control.forbid_mutation();

create trigger audit after insert or update or delete on public.bank_statement_import
  for each row execute function control.audit_row();

create trigger no_truncate before truncate on public.bank_statement_line
  for each statement execute function control.forbid_mutation();

create trigger audit after insert or update or delete on public.bank_statement_line
  for each row execute function control.audit_row();

revoke all on public.bank_statement_import from public, anon, authenticated, service_role;
revoke all on public.bank_statement_line from public, anon, authenticated, service_role;

grant select on public.bank_statement_import to authenticated, service_role;
grant select on public.bank_statement_line to authenticated, service_role;


-- Allow fixture setup / backfills to preserve issued_at when provided
create or replace function control.invoice_issue() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('payment:' || new.salon_id::text, 0));
  if new.issued_at is null then
    new.issued_at := clock_timestamp();
  end if;
  return new;
end $$;

-- ----------------------------------------------------------------- RPCs: Bank Reconciliation ----

-- 1. Import statement CSV lines and perform initial automatic matching
create or replace function app.office_import_bank_statement(
  p_bank_name text,
  p_account_number text,
  p_filename text,
  p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_import_id uuid;
  v_elem jsonb;
  v_line_no integer := 0;
  v_total_lines integer := 0;
  v_auto_matched integer := 0;
  v_date date;
  v_desc text;
  v_ref text;
  v_amount bigint;
  v_balance bigint;
  v_matched_payment uuid;
  v_matched_deposit uuid;
  v_match_method text;
  v_line_id uuid;
begin
  if not app.is_office() then
    perform app.raise_denied('bank statement import requires office role');
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception using errcode = '22023', message = 'statement lines array cannot be empty';
  end if;

  v_total_lines := jsonb_array_length(p_lines);

  insert into public.bank_statement_import (bank_name, account_number, filename, line_count, imported_by)
  values (btrim(p_bank_name), nullif(btrim(p_account_number), ''), btrim(p_filename), v_total_lines, v_actor_id)
  returning id into v_import_id;

  for v_elem in select * from jsonb_array_elements(p_lines)
  loop
    v_line_no := v_line_no + 1;
    v_date := (v_elem->>'txn_date')::date;
    v_desc := coalesce(btrim(v_elem->>'description'), 'Transaction');
    v_ref := nullif(btrim(v_elem->>'reference'), '');
    v_amount := (v_elem->>'amount_paisa')::bigint;
    v_balance := (v_elem->>'balance_paisa')::bigint;

    v_matched_payment := null;
    v_matched_deposit := null;
    v_match_method := null;

    -- Only attempt match for inflow (positive amount)
    if v_amount > 0 then
      -- 1. Check for matching un-matched bank transfer payment
      select p.id into v_matched_payment
      from public.payment p
      left join public.bank_statement_line bsl on bsl.matched_payment_id = p.id
      where p.method = 'bank_transfer'
        and p.amount_paisa = v_amount
        and bsl.id is null
        and (
          (v_ref is not null and p.bank_reference is not null and btrim(lower(p.bank_reference)) = btrim(lower(v_ref)))
          or (abs(p.recorded_at::date - v_date) <= 3)
        )
      order by
        case when v_ref is not null and p.bank_reference is not null and btrim(lower(p.bank_reference)) = btrim(lower(v_ref)) then 0 else 1 end,
        abs(p.recorded_at::date - v_date) asc
      limit 1;

      if v_matched_payment is not null then
        v_match_method := 'auto_exact';
        v_auto_matched := v_auto_matched + 1;
      else
        -- 2. Check for matching un-matched bank deposit
        select bd.id into v_matched_deposit
        from public.bank_deposit bd
        left join public.bank_statement_line bsl on bsl.matched_deposit_id = bd.id
        where bd.amount_paisa = v_amount
          and bsl.id is null
          and (
            (v_ref is not null and bd.reference is not null and btrim(lower(bd.reference)) = btrim(lower(v_ref)))
            or (abs(bd.deposited_on - v_date) <= 3)
          )
        order by
          case when v_ref is not null and bd.reference is not null and btrim(lower(bd.reference)) = btrim(lower(v_ref)) then 0 else 1 end,
          abs(bd.deposited_on - v_date) asc
        limit 1;

        if v_matched_deposit is not null then
          v_match_method := 'auto_exact';
          v_auto_matched := v_auto_matched + 1;
        end if;
      end if;
    end if;

    insert into public.bank_statement_line (
      import_id, line_no, txn_date, description, reference, amount_paisa, balance_paisa,
      status, matched_payment_id, matched_deposit_id, match_method, matched_by, matched_at
    )
    values (
      v_import_id, v_line_no, v_date, v_desc, v_ref, v_amount, v_balance,
      case when v_match_method is not null then 'matched' else 'unmatched' end,
      v_matched_payment, v_matched_deposit, v_match_method,
      case when v_match_method is not null then v_actor_id else null end,
      case when v_match_method is not null then now() else null end
    );
  end loop;

  return jsonb_build_object(
    'import_id', v_import_id,
    'line_count', v_total_lines,
    'auto_matched_count', v_auto_matched,
    'unmatched_count', v_total_lines - v_auto_matched
  );
end;
$$;

-- 2. Manual Match of a statement line
create or replace function app.office_match_statement_line(
  p_line_id uuid,
  p_payment_id uuid default null,
  p_deposit_id uuid default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_line public.bank_statement_line%rowtype;
begin
  if not app.is_office() then
    perform app.raise_denied('matching statement line requires office role');
  end if;

  if (p_payment_id is null and p_deposit_id is null) or (p_payment_id is not null and p_deposit_id is not null) then
    raise exception using errcode = '22023', message = 'must provide exactly one of payment_id or deposit_id';
  end if;

  select * into v_line from public.bank_statement_line where id = p_line_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'bank statement line not found';
  end if;

  if p_payment_id is not null then
    perform 1 from public.bank_statement_line where matched_payment_id = p_payment_id and id <> p_line_id;
    if found then
      raise exception using errcode = '23505', message = 'payment is already matched to another statement line';
    end if;

    perform 1 from public.payment where id = p_payment_id;
    if not found then
      raise exception using errcode = 'P0002', message = 'target payment does not exist';
    end if;

    update public.bank_statement_line
    set status = 'manual_match',
        matched_payment_id = p_payment_id,
        matched_deposit_id = null,
        match_method = 'manual',
        matched_by = v_actor_id,
        matched_at = now(),
        notes = p_notes
    where id = p_line_id;
  else
    perform 1 from public.bank_statement_line where matched_deposit_id = p_deposit_id and id <> p_line_id;
    if found then
      raise exception using errcode = '23505', message = 'bank deposit is already matched to another statement line';
    end if;

    perform 1 from public.bank_deposit where id = p_deposit_id;
    if not found then
      raise exception using errcode = 'P0002', message = 'target bank deposit does not exist';
    end if;

    update public.bank_statement_line
    set status = 'manual_match',
        matched_payment_id = null,
        matched_deposit_id = p_deposit_id,
        match_method = 'manual',
        matched_by = v_actor_id,
        matched_at = now(),
        notes = p_notes
    where id = p_line_id;
  end if;

  return jsonb_build_object('line_id', p_line_id, 'status', 'manual_match');
end;
$$;

-- 3. Unmatch a statement line
create or replace function app.office_unmatch_statement_line(
  p_line_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
begin
  if not app.is_office() then
    perform app.raise_denied('unmatching statement line requires office role');
  end if;

  update public.bank_statement_line
  set status = 'unmatched',
      matched_payment_id = null,
      matched_deposit_id = null,
      match_method = null,
      matched_by = null,
      matched_at = null,
      notes = coalesce(p_reason, notes)
  where id = p_line_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'statement line not found';
  end if;

  return jsonb_build_object('line_id', p_line_id, 'status', 'unmatched');
end;
$$;

-- 4. Ignore a non-business statement line (e.g. bank fee)
create or replace function app.office_ignore_statement_line(
  p_line_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_office() then
    perform app.raise_denied('ignoring statement line requires office role');
  end if;

  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception using errcode = '22023', message = 'reason must be at least 3 characters';
  end if;

  update public.bank_statement_line
  set status = 'ignored',
      matched_payment_id = null,
      matched_deposit_id = null,
      match_method = 'ignored',
      matched_by = auth.uid(),
      matched_at = now(),
      notes = p_reason
  where id = p_line_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'statement line not found';
  end if;

  return jsonb_build_object('line_id', p_line_id, 'status', 'ignored');
end;
$$;

-- 5. List statement lines with matched context
create or replace function app.office_list_statement_lines(
  p_status text default null,
  p_import_id uuid default null,
  p_limit integer default 100
)
returns table (
  id uuid,
  import_id uuid,
  line_no integer,
  txn_date date,
  description text,
  reference text,
  amount_paisa bigint,
  balance_paisa bigint,
  status text,
  match_method text,
  matched_payment_id uuid,
  matched_deposit_id uuid,
  notes text,
  matched_salon_name text,
  matched_receipt_number text,
  matched_deposit_ref text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_office() then
    perform app.raise_denied('viewing bank statement lines requires office role');
  end if;

  return query
  select
    bsl.id,
    bsl.import_id,
    bsl.line_no,
    bsl.txn_date,
    bsl.description,
    bsl.reference,
    bsl.amount_paisa,
    bsl.balance_paisa,
    bsl.status,
    bsl.match_method,
    bsl.matched_payment_id,
    bsl.matched_deposit_id,
    bsl.notes,
    s.name as matched_salon_name,
    r.number as matched_receipt_number,
    bd.reference as matched_deposit_ref
  from public.bank_statement_line bsl
  left join public.payment p on p.id = bsl.matched_payment_id
  left join public.salon s on s.id = p.salon_id
  left join public.receipt r on r.payment_id = p.id
  left join public.bank_deposit bd on bd.id = bsl.matched_deposit_id
  where (p_status is null or bsl.status = p_status)
    and (p_import_id is null or bsl.import_id = p_import_id)
  order by bsl.txn_date desc, bsl.line_no asc
  limit coalesce(greatest(least(p_limit, 500), 1), 100);
end;
$$;

-- 6. Reconciliation summary
create or replace function app.office_reconciliation_summary()
returns table (
  total_statement_lines integer,
  matched_lines_count integer,
  unmatched_lines_count integer,
  ignored_lines_count integer,
  unmatched_transfers_count integer,
  unmatched_transfers_paisa bigint,
  unmatched_deposits_count integer,
  unmatched_deposits_paisa bigint
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_office() then
    perform app.raise_denied('reconciliation summary requires office role');
  end if;

  return query
  with line_stats as (
    select
      count(*)::integer as tot,
      count(*) filter (where status in ('matched', 'manual_match'))::integer as m,
      count(*) filter (where status = 'unmatched')::integer as u,
      count(*) filter (where status = 'ignored')::integer as ig
    from public.bank_statement_line
  ),
  unmatched_transfers as (
    select
      count(*)::integer as cnt,
      coalesce(sum(p.amount_paisa), 0)::bigint as amt
    from public.payment p
    left join public.bank_statement_line bsl on bsl.matched_payment_id = p.id
    where p.method = 'bank_transfer'
      and bsl.id is null
  ),
  unmatched_deposits as (
    select
      count(*)::integer as cnt,
      coalesce(sum(bd.amount_paisa), 0)::bigint as amt
    from public.bank_deposit bd
    left join public.bank_statement_line bsl on bsl.matched_deposit_id = bd.id
    where bsl.id is null
  )
  select
    coalesce(ls.tot, 0),
    coalesce(ls.m, 0),
    coalesce(ls.u, 0),
    coalesce(ls.ig, 0),
    coalesce(ut.cnt, 0),
    coalesce(ut.amt, 0),
    coalesce(ud.cnt, 0),
    coalesce(ud.amt, 0)
  from line_stats ls
  cross join unmatched_transfers ut
  cross join unmatched_deposits ud;
end;
$$;


-- ----------------------------------------------------------------- RPCs: Overdue Escalation Ladder (PAY-08) ----

create or replace function app.office_overdue_escalation_board()
returns table (
  salon_id uuid,
  salon_name text,
  territory_name text,
  rep_name text,
  invoice_id uuid,
  invoice_number text,
  installment_id uuid,
  installment_seq integer,
  amount_due_paisa bigint,
  amount_paid_paisa bigint,
  balance_paisa bigint,
  due_date date,
  days_overdue integer,
  escalation_tier text,
  action_required text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := app.karachi_today();
begin
  if not app.is_office() then
    perform app.raise_denied('overdue escalation board requires office role');
  end if;

  return query
  with unpaid_installments as (
    select
      i.id as inst_id,
      i.invoice_id as inv_id,
      i.salon_id as sal_id,
      i.seq as inst_seq,
      i.amount_due_paisa as due_paisa,
      coalesce(sum(pa.amount_paisa), 0)::bigint as paid_paisa,
      (i.amount_due_paisa - coalesce(sum(pa.amount_paisa), 0))::bigint as bal_paisa,
      i.due_on as d_date,
      (v_today - i.due_on)::integer as ov_days
    from public.installment i
    left join public.payment_allocation pa on pa.installment_id = i.id
    group by i.id, i.invoice_id, i.salon_id, i.seq, i.amount_due_paisa, i.due_on
    having (i.amount_due_paisa - coalesce(sum(pa.amount_paisa), 0)) > 0
  )
  select
    s.id as salon_id,
    s.name as salon_name,
    t.name as territory_name,
    up.full_name as rep_name,
    inv.id as invoice_id,
    inv.number as invoice_number,
    ui.inst_id as installment_id,
    ui.inst_seq as installment_seq,
    ui.due_paisa as amount_due_paisa,
    ui.paid_paisa as amount_paid_paisa,
    ui.bal_paisa as balance_paisa,
    ui.d_date as due_date,
    ui.ov_days as days_overdue,
    case
      when ui.ov_days between -2 and 0 then 'reminders_due'
      when ui.ov_days between 1 and 6 then 'rep_red_flags'
      when ui.ov_days between 7 and 14 then 'manager_calls'
      when ui.ov_days between 15 and 29 then 'installment_blocked'
      when ui.ov_days between 30 and 59 then 'hard_blocked'
      when ui.ov_days >= 60 then 'write_off_candidates'
      else 'current'
    end as escalation_tier,
    case
      when ui.ov_days between -2 and 0 then 'Send reminder (Yad-dihani bhejein)'
      when ui.ov_days between 1 and 6 then 'Rep collection priority (Field Rep wasooli kare)'
      when ui.ov_days between 7 and 14 then 'Manager phone call required (Manager call kare)'
      when ui.ov_days between 15 and 29 then 'Cash only, installments hold (Naya udhaar band)'
      when ui.ov_days between 30 and 59 then 'Automatic hard block (Salon mukammal block)'
      when ui.ov_days >= 60 then 'Owner write-off review (Bad debt review)'
      else 'On schedule'
    end as action_required
  from unpaid_installments ui
  join public.salon s on s.id = ui.sal_id
  join public.area a on a.id = s.area_id
  join public.territory t on t.id = a.territory_id
  left join public.rep_territory rt on rt.territory_id = t.id and rt.to_date is null
  left join public.user_profile up on up.id = rt.rep_id
  join public.invoice inv on inv.id = ui.inv_id
  where ui.ov_days >= -2
  order by ui.ov_days desc, ui.bal_paisa desc;
end;
$$;

-- Evaluate overdue debt and apply automatic credit blocks (>30 days overdue)
create or replace function app.evaluate_overdue_escalations(
  p_salon_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := app.karachi_today();
  v_rec record;
  v_blocked_count integer := 0;
  v_actor_id uuid := auth.uid();
begin
  if not app.is_office() then
    perform app.raise_denied('evaluating overdue escalations requires office role');
  end if;

  for v_rec in
    select
      s.id as s_id,
      s.name as s_name,
      coalesce(sc.blocked, false) as is_blocked,
      max(v_today - i.due_on) as max_overdue
    from public.installment i
    left join (
      select pa0.installment_id, sum(pa0.amount_paisa) as paid
      from public.payment_allocation pa0
      group by pa0.installment_id
    ) pa on pa.installment_id = i.id
    join public.salon s on s.id = i.salon_id
    left join public.salon_credit sc on sc.salon_id = s.id
    where (p_salon_id is null or s.id = p_salon_id)
      and (i.amount_due_paisa - coalesce(pa.paid, 0)) > 0
    group by s.id, s.name, sc.blocked
    having max(v_today - i.due_on) >= 30
  loop
    if not v_rec.is_blocked then
      -- Apply automatic block
      perform app.write_credit(
        v_rec.s_id,
        'block'::public.credit_event_kind,
        'CASH'::public.plan_code,
        0::bigint,
        true,
        'Automatic block: installment overdue ' || v_rec.max_overdue || ' days (> 30d threshold, PAY-08)'
      );
      v_blocked_count := v_blocked_count + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'evaluated_at', v_today,
    'blocked_applied_count', v_blocked_count
  );
end;
$$;


-- ----------------------------------------------------------------- RPCs: Credit Rules & Progression (PAY-09) ----

-- Evaluates single salon credit progression/demotion
create or replace function app.evaluate_salon_credit_rule(
  p_salon_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := app.karachi_today();
  v_salon public.salon%rowtype;
  v_credit public.salon_credit%rowtype;
  v_type_ceiling bigint;
  v_type_starting bigint;
  v_on_time_cycles integer := 0;
  v_late_recent_count integer := 0;
  v_max_overdue integer := 0;
  v_action text := 'none';
  v_reason text := 'Credit rules in order';
  v_new_limit bigint;
  v_new_plan public.plan_code;
begin
  if not app.is_office() then
    perform app.raise_denied('evaluating credit rules requires office role');
  end if;

  select * into v_salon from public.salon where id = p_salon_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'salon not found';
  end if;

  select * into v_credit from public.salon_credit where salon_id = p_salon_id;
  if not found then
    v_credit.plan_eligibility := 'CASH';
    v_credit.credit_limit_paisa := 0;
    v_credit.blocked := false;
  end if;

  -- Default limits & ceilings by salon type
  case
    when v_salon.type in ('bridal_studio', 'spa_wellness', 'academy', 'unisex') then
      v_type_starting := 10000000; -- Tier A: Rs 100,000
      v_type_ceiling  := 50000000; -- Rs 500,000
    when v_salon.type in ('ladies_parlor', 'hair_studio', 'mens_salon') then
      v_type_starting := 5000000;  -- Tier B: Rs 50,000
      v_type_ceiling  := 25000000; -- Rs 250,000
    else
      v_type_starting := 2500000;  -- Tier C: Rs 25,000
      v_type_ceiling  := 10000000; -- Rs 100,000
  end case;

  -- Count on-time completed orders (every installment paid within 3 days of due date)
  with order_eval as (
    select
      inv.order_id,
      bool_and(coalesce(pa.paid, 0) >= i.amount_due_paisa and coalesce(pa.max_pay_date, v_today) <= (i.due_on + 3)) as all_on_time
    from public.invoice inv
    join public.installment i on i.invoice_id = inv.id
    left join (
      select pa2.installment_id, sum(pa2.amount_paisa) as paid, max(p2.recorded_at::date) as max_pay_date
      from public.payment_allocation pa2
      join public.payment p2 on p2.id = pa2.payment_id
      group by pa2.installment_id
    ) pa on pa.installment_id = i.id
    where inv.salon_id = p_salon_id
    group by inv.order_id
  )
  select count(*) filter (where all_on_time) into v_on_time_cycles
  from order_eval;

  -- Count late installments in last 60 days (> 7 days late)
  select count(*) into v_late_recent_count
  from public.installment i
  left join (
    select pa1.installment_id, sum(pa1.amount_paisa) as paid, max(p.recorded_at::date) as max_pay_date
    from public.payment_allocation pa1
    join public.payment p on p.id = pa1.payment_id
    group by pa1.installment_id
  ) pa on pa.installment_id = i.id
  where i.salon_id = p_salon_id
    and i.due_on >= (v_today - 60)
    and (
      (coalesce(pa.paid, 0) < i.amount_due_paisa and (v_today - i.due_on) > 7)
      or (coalesce(pa.paid, 0) >= i.amount_due_paisa and (pa.max_pay_date - i.due_on) > 7)
    );

  -- Max current overdue days
  select coalesce(max(v_today - i.due_on), 0) into v_max_overdue
  from public.installment i
  left join (
    select pa2.installment_id, sum(pa2.amount_paisa) as paid
    from public.payment_allocation pa2
    group by pa2.installment_id
  ) pa on pa.installment_id = i.id
  where i.salon_id = p_salon_id
    and (i.amount_due_paisa - coalesce(pa.paid, 0)) > 0;

  -- Evaluate rule actions:
  -- 1. Hard Block if overdue > 30 days
  if v_max_overdue >= 30 and not v_credit.blocked then
    v_action := 'block';
    v_reason := 'Auto-block: installment overdue ' || v_max_overdue || ' days (> 30d threshold, PAY-09)';
    perform app.write_credit(p_salon_id, 'block'::public.credit_event_kind, 'CASH'::public.plan_code, 0, true, v_reason);
    return jsonb_build_object('salon_id', p_salon_id, 'action', v_action, 'reason', v_reason);
  end if;

  -- 2. Decrease limit if >= 2 late installments in last 60 days or severe lateness (> 7d)
  if v_late_recent_count >= 2 and v_credit.credit_limit_paisa > 0 then
    v_new_limit := greatest((v_credit.credit_limit_paisa * 70) / 100, 0);
    v_new_plan := case when v_credit.plan_eligibility = 'INST4' then 'INST2'::public.plan_code else 'CASH'::public.plan_code end;
    v_action := 'auto_decrease';
    v_reason := 'Auto-decrease: ' || v_late_recent_count || ' late installments in last 60 days (-30% limit, PAY-09)';
    perform app.write_credit(p_salon_id, 'auto_decrease'::public.credit_event_kind, v_new_plan, v_new_limit, v_credit.blocked, v_reason);
    return jsonb_build_object('salon_id', p_salon_id, 'action', v_action, 'new_limit_paisa', v_new_limit, 'new_plan', v_new_plan, 'reason', v_reason);
  end if;

  -- 3. Increase limit / graduate if >= 3 on-time cycles
  if v_on_time_cycles >= 3 and not v_credit.blocked and v_max_overdue = 0 then
    if v_credit.credit_limit_paisa = 0 then
      v_new_limit := v_type_starting;
      v_new_plan := 'INST2';
    else
      v_new_limit := least((v_credit.credit_limit_paisa * 125) / 100, v_type_ceiling);
      v_new_plan := 'INST4';
    end if;

    if v_new_limit > v_credit.credit_limit_paisa or v_new_plan <> v_credit.plan_eligibility then
      v_action := 'auto_increase';
      v_reason := 'Auto-increase: ' || v_on_time_cycles || ' completed on-time cycles (+25% limit, graduated to ' || v_new_plan || ', PAY-09)';
      perform app.write_credit(p_salon_id, 'auto_increase'::public.credit_event_kind, v_new_plan, v_new_limit, false, v_reason);
      return jsonb_build_object('salon_id', p_salon_id, 'action', v_action, 'new_limit_paisa', v_new_limit, 'new_plan', v_new_plan, 'reason', v_reason);
    end if;
  end if;

  return jsonb_build_object(
    'salon_id', p_salon_id,
    'action', 'none',
    'on_time_cycles', v_on_time_cycles,
    'late_recent_count', v_late_recent_count,
    'max_overdue_days', v_max_overdue,
    'current_limit_paisa', v_credit.credit_limit_paisa,
    'current_plan', v_credit.plan_eligibility,
    'reason', v_reason
  );
end;
$$;

-- Recalculate all credit rules across salons
create or replace function app.recalculate_all_credit_rules()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rec record;
  v_count integer := 0;
  v_changes integer := 0;
  v_res jsonb;
begin
  if not app.is_office() then
    perform app.raise_denied('recalculating all credit rules requires office role');
  end if;

  for v_rec in select id from public.salon where stage not in ('dormant', 'parked') loop
    v_count := v_count + 1;
    v_res := app.evaluate_salon_credit_rule(v_rec.id);
    if (v_res->>'action') in ('auto_increase', 'auto_decrease', 'block') then
      v_changes := v_changes + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'evaluated_salons_count', v_count,
    'credit_adjustments_count', v_changes
  );
end;
$$;

-- Office Credit Suggestions / Analytics
create or replace function app.office_credit_suggestions()
returns table (
  salon_id uuid,
  salon_name text,
  salon_type public.salon_type,
  current_plan public.plan_code,
  current_limit_paisa bigint,
  is_blocked boolean,
  completed_on_time_cycles integer,
  late_installments_60d integer,
  max_overdue_days integer,
  suggested_action text,
  suggested_limit_paisa bigint,
  suggested_plan text,
  reason text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := app.karachi_today();
begin
  if not app.is_office() then
    perform app.raise_denied('viewing credit suggestions requires office role');
  end if;

  return query
  with salon_stats as (
    select
      s.id as s_id,
      s.name as s_name,
      s.type as s_type,
      coalesce(sc.plan_eligibility, 'CASH'::public.plan_code) as c_plan,
      coalesce(sc.credit_limit_paisa, 0)::bigint as c_limit,
      coalesce(sc.blocked, false) as c_blocked,
      (
        select count(*)::integer
        from (
          select inv.order_id
          from public.invoice inv
          join public.installment i on i.invoice_id = inv.id
          left join (
            select pa2.installment_id, sum(pa2.amount_paisa) as paid, max(p2.recorded_at::date) as max_pay_date
            from public.payment_allocation pa2
            join public.payment p2 on p2.id = pa2.payment_id
            group by pa2.installment_id
          ) pa on pa.installment_id = i.id
          where inv.salon_id = s.id
          group by inv.order_id
          having bool_and(coalesce(pa.paid, 0) >= i.amount_due_paisa and coalesce(pa.max_pay_date, v_today) <= (i.due_on + 3))
        ) sub
      ) as on_time_cnt,
      (
        select count(*)::integer
        from public.installment i
        left join (
          select pa1.installment_id, sum(pa1.amount_paisa) as paid, max(p.recorded_at::date) as max_pay_date
          from public.payment_allocation pa1
          join public.payment p on p.id = pa1.payment_id
          group by pa1.installment_id
        ) pa on pa.installment_id = i.id
        where i.salon_id = s.id
          and i.due_on >= (v_today - 60)
          and (
            (coalesce(pa.paid, 0) < i.amount_due_paisa and (v_today - i.due_on) > 7)
            or (coalesce(pa.paid, 0) >= i.amount_due_paisa and (pa.max_pay_date - i.due_on) > 7)
          )
      ) as late_cnt,
      (
        select coalesce(max(v_today - i.due_on), 0)::integer
        from public.installment i
        left join (
          select pa2.installment_id, sum(pa2.amount_paisa) as paid
          from public.payment_allocation pa2
          group by pa2.installment_id
        ) pa on pa.installment_id = i.id
        where i.salon_id = s.id
          and (i.amount_due_paisa - coalesce(pa.paid, 0)) > 0
      ) as max_ov
    from public.salon s
    left join public.salon_credit sc on sc.salon_id = s.id
    where s.stage not in ('dormant', 'parked')
  )
  select
    ss.s_id as salon_id,
    ss.s_name as salon_name,
    ss.s_type as salon_type,
    ss.c_plan as current_plan,
    ss.c_limit as current_limit_paisa,
    ss.c_blocked as is_blocked,
    ss.on_time_cnt as completed_on_time_cycles,
    ss.late_cnt as late_installments_60d,
    ss.max_ov as max_overdue_days,
    case
      when (ss.max_ov >= 30 or ss.c_blocked) then 'block'
      when ss.late_cnt >= 2 and ss.c_limit > 0 then 'decrease'
      when ss.on_time_cnt >= 3 and ss.max_ov = 0 then 'increase'
      else 'maintain'
    end as suggested_action,
    case
      when (ss.max_ov >= 30 or ss.c_blocked) then 0::bigint
      when ss.late_cnt >= 2 then greatest((ss.c_limit * 70) / 100, 0)::bigint
      when ss.on_time_cnt >= 3 and ss.c_limit = 0 then
        case when ss.s_type in ('bridal_studio', 'spa_wellness', 'academy', 'unisex') then 10000000::bigint when ss.s_type in ('ladies_parlor', 'hair_studio', 'mens_salon') then 5000000::bigint else 2500000::bigint end
      when ss.on_time_cnt >= 3 then
        least((ss.c_limit * 125) / 100, case when ss.s_type in ('bridal_studio', 'spa_wellness', 'academy', 'unisex') then 50000000::bigint when ss.s_type in ('ladies_parlor', 'hair_studio', 'mens_salon') then 25000000::bigint else 10000000::bigint end)::bigint
      else ss.c_limit
    end as suggested_limit_paisa,
    case
      when (ss.max_ov >= 30 or ss.c_blocked) then 'CASH'
      when ss.late_cnt >= 2 then case when ss.c_plan = 'INST4' then 'INST2' else 'CASH' end
      when ss.on_time_cnt >= 3 then case when ss.c_limit = 0 then 'INST2' else 'INST4' end
      else ss.c_plan::text
    end as suggested_plan,
    case
      when (ss.max_ov >= 30 or ss.c_blocked) then 'Overdue >30 days (Ziyada takheer / Blocked)'
      when ss.late_cnt >= 2 and ss.c_limit > 0 then 'Multiple late payments in 60d (Bar bar der se adaigi)'
      when ss.on_time_cnt >= 3 and ss.max_ov = 0 then 'Consistently on-time 3+ cycles (Waqt par adaigi)'
      else 'Stable credit profile (Munāsib record)'
    end as reason
  from salon_stats ss
  order by
    case
      when (ss.max_ov >= 30 or ss.c_blocked) then 1
      when ss.late_cnt >= 2 then 2
      when ss.on_time_cnt >= 3 then 3
      else 4
    end asc,
    ss.s_name asc;
end;
$$;


-- ----------------------------------------------------------------- Grant execute privileges ----

revoke all on function app.office_import_bank_statement(text, text, text, jsonb) from public, anon, service_role;
revoke all on function app.office_match_statement_line(uuid, uuid, uuid, text) from public, anon, service_role;
revoke all on function app.office_unmatch_statement_line(uuid, text) from public, anon, service_role;
revoke all on function app.office_ignore_statement_line(uuid, text) from public, anon, service_role;
revoke all on function app.office_list_statement_lines(text, uuid, integer) from public, anon, service_role;
revoke all on function app.office_reconciliation_summary() from public, anon, service_role;
revoke all on function app.office_overdue_escalation_board() from public, anon, service_role;
revoke all on function app.evaluate_overdue_escalations(uuid) from public, anon, service_role;
revoke all on function app.evaluate_salon_credit_rule(uuid) from public, anon, service_role;
revoke all on function app.recalculate_all_credit_rules() from public, anon, service_role;
revoke all on function app.office_credit_suggestions() from public, anon, service_role;

grant execute on function app.office_import_bank_statement(text, text, text, jsonb) to authenticated;
grant execute on function app.office_match_statement_line(uuid, uuid, uuid, text) to authenticated;
grant execute on function app.office_unmatch_statement_line(uuid, text) to authenticated;
grant execute on function app.office_ignore_statement_line(uuid, text) to authenticated;
grant execute on function app.office_list_statement_lines(text, uuid, integer) to authenticated;
grant execute on function app.office_reconciliation_summary() to authenticated;
grant execute on function app.office_overdue_escalation_board() to authenticated;
grant execute on function app.evaluate_overdue_escalations(uuid) to authenticated;
grant execute on function app.evaluate_salon_credit_rule(uuid) to authenticated;
grant execute on function app.recalculate_all_credit_rules() to authenticated;
grant execute on function app.office_credit_suggestions() to authenticated;
