-- ============================================================================
-- Migration: 20261128190000_scorecard_commission_onboarding_reports.sql
-- Slice P2-07: Rep Scorecards, Commission Statements, Onboarding Milestones & Accountant Pack (FLD-02, FLD-03, FLD-04, FLD-05, RPT-03, RPT-05)
-- ============================================================================
-- 1. Document Counter Extension:
--    - Extend doc_type check in control.doc_counter to include 'CMS' (Commission Statement)
-- 2. Tables:
--    - public.rep_commission_statement: monthly commission statements for reps (FLD-03 Phase 2)
--    - public.rep_onboarding_milestone: in-app rep onboarding milestone tracker (FLD-04)
-- 3. Append-Only Invariant Triggers:
--    - control.forbid_mutation on rep_commission_statement & rep_onboarding_milestone
--    - control.audit_row audit triggers on both tables
-- 4. RLS:
--    - Deny-by-default, office manager/owner access, reps read their own statements/milestones
-- 5. RPCs:
--    - app.office_rep_scorecard(p_rep_id, p_period) (FLD-02)
--    - app.office_generate_commission_statements(p_month, p_new_salon_bonus_paisa) (FLD-03)
--    - app.office_get_commission_statements(p_month) (FLD-03)
--    - app.rep_my_commission_statements() (FLD-03)
--    - app.record_rep_onboarding_milestone(p_rep_id, p_milestone_code, p_evidence) (FLD-04)
--    - app.office_rep_onboarding_progress(p_rep_id) (FLD-04)
--    - app.rep_my_onboarding_status() (FLD-04)
--    - app.office_live_rep_visits_today() (FLD-05)
--    - app.office_pipeline_funnel() (RPT-03)
--    - app.office_accountant_export_pack(p_export_type, p_from, p_to) (RPT-05)
-- ============================================================================

-- ----------------------------------------------------------------- doc_counter ----

alter table control.doc_counter drop constraint if exists doc_counter_doc_type_check;
alter table control.doc_counter add constraint doc_counter_doc_type_check
  check (doc_type in ('INV', 'R', 'CN', 'WO', 'RET', 'CRN', 'STM', 'CMS'));

-- ----------------------------------------------------------------- tables ----

create table if not exists public.rep_commission_statement (
  id                      uuid primary key default gen_random_uuid(),
  statement_no            text not null unique check (statement_no ~ '^CMS-[0-9]{2}-[0-9]{6}$'),
  client_id               uuid not null unique,
  rep_id                  uuid not null references public.user_profile (id),
  period_month            date not null,
  invoiced_sales_paisa    bigint not null default 0 check (invoiced_sales_paisa >= 0),
  base_commission_paisa   bigint not null default 0 check (base_commission_paisa >= 0),
  new_salons_activated    integer not null default 0 check (new_salons_activated >= 0),
  new_salon_bonus_paisa   bigint not null default 0 check (new_salon_bonus_paisa >= 0),
  total_earned_paisa      bigint not null default 0 check (total_earned_paisa >= 0),
  commission_paid_paisa   bigint not null default 0 check (commission_paid_paisa >= 0),
  net_payable_paisa       bigint not null check (net_payable_paisa >= 0),
  generated_by            uuid not null references public.user_profile (id),
  generated_at            timestamptz not null default now(),
  constraint rep_commission_statement_unique_rep_month unique (rep_id, period_month)
);

comment on table public.rep_commission_statement is
  'FLD-03 Phase 2. Immutable monthly commission statement generated for field sales reps.';

create index if not exists rep_commission_statement_rep_idx on public.rep_commission_statement (rep_id, period_month desc);

create table if not exists public.rep_onboarding_milestone (
  id                      uuid primary key default gen_random_uuid(),
  client_id               uuid not null unique,
  rep_id                  uuid not null references public.user_profile (id),
  milestone_code          text not null check (milestone_code in (
    'profile_completed',
    'device_approved',
    'territory_assigned',
    'training_app_workflow',
    'starter_bag_stock_issued',
    'first_day_shadowed',
    'probation_passed'
  )),
  completed_at            timestamptz not null default now(),
  completed_by            uuid not null references public.user_profile (id),
  evidence_summary        text check (evidence_summary is null or length(evidence_summary) between 3 and 1000),
  constraint rep_onboarding_milestone_unique_rep_code unique (rep_id, milestone_code)
);

comment on table public.rep_onboarding_milestone is
  'FLD-04, doc 08 section 2. In-app onboarding checklist milestones for sales reps.';

create index if not exists rep_onboarding_milestone_rep_idx on public.rep_onboarding_milestone (rep_id, completed_at asc);

-- ----------------------------------------------------------------- triggers ----

create trigger append_only before update or delete on public.rep_commission_statement
  for each row execute function control.forbid_mutation();
create trigger no_truncate before truncate on public.rep_commission_statement
  for each statement execute function control.forbid_mutation();
create trigger audit after insert or update or delete on public.rep_commission_statement
  for each row execute function control.audit_row();

create trigger append_only before update or delete on public.rep_onboarding_milestone
  for each row execute function control.forbid_mutation();
create trigger no_truncate before truncate on public.rep_onboarding_milestone
  for each statement execute function control.forbid_mutation();
create trigger audit after insert or update or delete on public.rep_onboarding_milestone
  for each row execute function control.audit_row();

-- ----------------------------------------------------------------- RLS & Grants ----

alter table public.rep_commission_statement enable row level security;
alter table public.rep_commission_statement force  row level security;

alter table public.rep_onboarding_milestone  enable row level security;
alter table public.rep_onboarding_milestone  force  row level security;

-- Policies for rep_commission_statement
create policy rep_commission_statement_office_all on public.rep_commission_statement
  for all to authenticated
  using (app.is_office())
  with check (app.is_office());

create policy rep_commission_statement_rep_select on public.rep_commission_statement
  for select to authenticated
  using (rep_id = (select auth.uid()));

-- Policies for rep_onboarding_milestone
create policy rep_onboarding_milestone_office_all on public.rep_onboarding_milestone
  for all to authenticated
  using (app.is_office())
  with check (app.is_office());

create policy rep_onboarding_milestone_rep_select on public.rep_onboarding_milestone
  for select to authenticated
  using (rep_id = (select auth.uid()));

revoke all on public.rep_commission_statement, public.rep_onboarding_milestone from public, anon, authenticated, service_role;
grant select on public.rep_commission_statement, public.rep_onboarding_milestone to authenticated, service_role;

-- ----------------------------------------------------------------- RPC Functions ----

-- 1. app.office_rep_scorecard (FLD-02)
create or replace function app.office_rep_scorecard(
  p_rep_id uuid,
  p_period text default 'monthly'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_off boolean := (select app.is_office());
  v_start_date date;
  v_end_date date := (now() at time zone 'Asia/Karachi')::date;
  v_rep_name text;
  v_visits_count bigint := 0;
  v_unique_salons_visited bigint := 0;
  v_orders_count bigint := 0;
  v_booked_paisa bigint := 0;
  v_delivered_orders_count bigint := 0;
  v_delivered_paisa bigint := 0;
  v_strike_rate_pct numeric := 0;
  v_collections_count bigint := 0;
  v_collected_paisa bigint := 0;
  v_new_salons_activated bigint := 0;
begin
  if not v_is_off and v_caller <> p_rep_id then
    perform app.raise_denied('unauthorized to view rep scorecard');
  end if;

  select u.full_name into v_rep_name
  from public.user_profile u
  where u.id = p_rep_id;

  if v_rep_name is null then
    raise exception using errcode = '22023', message = 'rep not found';
  end if;

  if p_period = 'daily' then
    v_start_date := v_end_date;
  elsif p_period = 'weekly' then
    v_start_date := date_trunc('week', v_end_date::timestamp)::date;
  else -- 'monthly' default
    v_start_date := date_trunc('month', v_end_date::timestamp)::date;
  end if;

  -- 1. Visits metrics
  select
    coalesce(count(*), 0),
    coalesce(count(distinct v.salon_id), 0)
  into v_visits_count, v_unique_salons_visited
  from public.visit v
  where v.rep_id = p_rep_id
    and (v.arrived_at at time zone 'Asia/Karachi')::date >= v_start_date
    and (v.arrived_at at time zone 'Asia/Karachi')::date <= v_end_date;

  -- 2. Orders booked metrics
  select
    coalesce(count(*), 0),
    coalesce(sum(o.total_paisa), 0)
  into v_orders_count, v_booked_paisa
  from public.sales_order o
  where o.rep_id = p_rep_id
    and (coalesce(o.confirmed_at, o.created_at) at time zone 'Asia/Karachi')::date >= v_start_date
    and (coalesce(o.confirmed_at, o.created_at) at time zone 'Asia/Karachi')::date <= v_end_date
    and o.status not in ('cancelled');

  -- 3. Delivered invoices metrics
  select
    coalesce(count(*), 0),
    coalesce(sum(i.total_paisa), 0)
  into v_delivered_orders_count, v_delivered_paisa
  from public.invoice i
  where (i.rep_id = p_rep_id or i.commission_rep_id = p_rep_id)
    and (i.issued_at at time zone 'Asia/Karachi')::date >= v_start_date
    and (i.issued_at at time zone 'Asia/Karachi')::date <= v_end_date;

  -- 4. Strike rate
  if v_visits_count > 0 then
    v_strike_rate_pct := round((v_orders_count::numeric / v_visits_count::numeric) * 100, 1);
  else
    v_strike_rate_pct := 0;
  end if;

  -- 5. Collections metrics (via payment recorded_by or rep_day)
  select
    coalesce(count(*), 0),
    coalesce(sum(p.amount_paisa), 0)
  into v_collections_count, v_collected_paisa
  from public.payment p
  where (p.recorded_by = p_rep_id or p.rep_day_id in (select id from public.rep_day where rep_id = p_rep_id))
    and (p.recorded_at at time zone 'Asia/Karachi')::date >= v_start_date
    and (p.recorded_at at time zone 'Asia/Karachi')::date <= v_end_date;

  -- 6. New salons activated in this period
  select coalesce(count(distinct s.id), 0)
  into v_new_salons_activated
  from public.salon s
  join public.invoice i on i.salon_id = s.id
  where (i.rep_id = p_rep_id or i.commission_rep_id = p_rep_id)
    and (i.issued_at at time zone 'Asia/Karachi')::date >= v_start_date
    and (i.issued_at at time zone 'Asia/Karachi')::date <= v_end_date
    and not exists (
      select 1 from public.invoice i_prev
      where i_prev.salon_id = s.id
        and (i_prev.issued_at at time zone 'Asia/Karachi')::date < v_start_date
    );

  return jsonb_build_object(
    'rep_id', p_rep_id,
    'rep_name', v_rep_name,
    'period', p_period,
    'start_date', v_start_date,
    'end_date', v_end_date,
    'visits_count', v_visits_count,
    'unique_salons_visited', v_unique_salons_visited,
    'orders_count', v_orders_count,
    'booked_paisa', v_booked_paisa,
    'delivered_orders_count', v_delivered_orders_count,
    'delivered_paisa', v_delivered_paisa,
    'strike_rate_pct', v_strike_rate_pct,
    'collections_count', v_collections_count,
    'collected_paisa', v_collected_paisa,
    'new_salons_activated', v_new_salons_activated
  );
end;
$$;

-- 2. app.office_generate_commission_statements (FLD-03)
create or replace function app.office_generate_commission_statements(
  p_month date,
  p_new_salon_bonus_paisa bigint default 500000 -- default Rs. 5,000 in paisa
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_month_start date := date_trunc('month', p_month::timestamp)::date;
  v_month_end date := (date_trunc('month', p_month::timestamp) + interval '1 month' - interval '1 day')::date;
  v_rep record;
  v_invoiced_paisa bigint;
  v_base_comm_paisa bigint;
  v_new_salons_count integer;
  v_bonus_paisa bigint;
  v_total_earned_paisa bigint;
  v_comm_paid_paisa bigint;
  v_net_payable_paisa bigint;
  v_doc_no text;
  v_client_id uuid;
  v_created_count integer := 0;
begin
  perform app.assert_office();

  for v_rep in
    select u.id, u.full_name
    from public.user_profile u
    where u.role = 'rep'
  loop
    -- Check if statement already exists for this month
    if not exists (
      select 1 from public.rep_commission_statement
      where rep_id = v_rep.id and period_month = v_month_start
    ) then
      -- 1. Invoiced sales & base commission for the month
      select
        coalesce(sum(i.total_paisa), 0),
        coalesce(sum((i.total_paisa * coalesce(i.commission_rate_bp, sra.rate_bp, rcr.rate_bp, 500)) / 10000), 0)
      into v_invoiced_paisa, v_base_comm_paisa
      from public.invoice i
      left join public.salon_rep_assignment sra on sra.salon_id = i.salon_id and sra.rep_id = v_rep.id
      left join lateral (
        select rate_bp from public.rep_commission_rate
        where rep_id = v_rep.id order by seq desc limit 1
      ) rcr on true
      where (i.rep_id = v_rep.id or i.commission_rep_id = v_rep.id)
        and (i.issued_at at time zone 'Asia/Karachi')::date >= v_month_start
        and (i.issued_at at time zone 'Asia/Karachi')::date <= v_month_end;

      -- 2. New salons activated
      select count(distinct s.id)
      into v_new_salons_count
      from public.salon s
      join public.invoice i on i.salon_id = s.id
      where (i.rep_id = v_rep.id or i.commission_rep_id = v_rep.id)
        and (i.issued_at at time zone 'Asia/Karachi')::date >= v_month_start
        and (i.issued_at at time zone 'Asia/Karachi')::date <= v_month_end
        and not exists (
          select 1 from public.invoice i_prev
          where i_prev.salon_id = s.id
            and (i_prev.issued_at at time zone 'Asia/Karachi')::date < v_month_start
        );

      v_bonus_paisa := v_new_salons_count * coalesce(p_new_salon_bonus_paisa, 0);
      v_total_earned_paisa := v_base_comm_paisa + v_bonus_paisa;

      -- 3. Commission already paid in this period (payments minus reversals)
      v_comm_paid_paisa := app.commission_paid_paisa(v_rep.id, v_month_start, v_month_end);

      if v_total_earned_paisa > v_comm_paid_paisa then
        v_net_payable_paisa := v_total_earned_paisa - v_comm_paid_paisa;
      else
        v_net_payable_paisa := 0;
      end if;

      v_doc_no := app.next_doc_number('CMS');
      v_client_id := gen_random_uuid();

      insert into public.rep_commission_statement (
        statement_no,
        client_id,
        rep_id,
        period_month,
        invoiced_sales_paisa,
        base_commission_paisa,
        new_salons_activated,
        new_salon_bonus_paisa,
        total_earned_paisa,
        commission_paid_paisa,
        net_payable_paisa,
        generated_by
      ) values (
        v_doc_no,
        v_client_id,
        v_rep.id,
        v_month_start,
        v_invoiced_paisa,
        v_base_comm_paisa,
        v_new_salons_count,
        v_bonus_paisa,
        v_total_earned_paisa,
        v_comm_paid_paisa,
        v_net_payable_paisa,
        v_caller
      );

      v_created_count := v_created_count + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'period_month', v_month_start,
    'generated_statements_count', v_created_count
  );
end;
$$;

-- 3. app.office_get_commission_statements (FLD-03)
create or replace function app.office_get_commission_statements(
  p_month date default null
)
returns table (
  id uuid,
  statement_no text,
  rep_id uuid,
  rep_name text,
  period_month date,
  invoiced_sales_paisa bigint,
  base_commission_paisa bigint,
  new_salons_activated integer,
  new_salon_bonus_paisa bigint,
  total_earned_paisa bigint,
  commission_paid_paisa bigint,
  net_payable_paisa bigint,
  generated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.assert_office();

  return query
  select
    cs.id,
    cs.statement_no,
    cs.rep_id,
    u.full_name as rep_name,
    cs.period_month,
    cs.invoiced_sales_paisa,
    cs.base_commission_paisa,
    cs.new_salons_activated,
    cs.new_salon_bonus_paisa,
    cs.total_earned_paisa,
    cs.commission_paid_paisa,
    cs.net_payable_paisa,
    cs.generated_at
  from public.rep_commission_statement cs
  join public.user_profile u on u.id = cs.rep_id
  where (p_month is null or cs.period_month = date_trunc('month', p_month::timestamp)::date)
  order by cs.period_month desc, cs.statement_no desc;
end;
$$;

-- 4. app.rep_my_commission_statements (FLD-03)
create or replace function app.rep_my_commission_statements()
returns table (
  id uuid,
  statement_no text,
  period_month date,
  invoiced_sales_paisa bigint,
  base_commission_paisa bigint,
  new_salons_activated integer,
  new_salon_bonus_paisa bigint,
  total_earned_paisa bigint,
  commission_paid_paisa bigint,
  net_payable_paisa bigint,
  generated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
begin
  if app.user_role() is distinct from 'rep' or not coalesce(app.self_ok(), false) then
    perform app.raise_denied('rep_only');
  end if;

  return query
  select
    cs.id,
    cs.statement_no,
    cs.period_month,
    cs.invoiced_sales_paisa,
    cs.base_commission_paisa,
    cs.new_salons_activated,
    cs.new_salon_bonus_paisa,
    cs.total_earned_paisa,
    cs.commission_paid_paisa,
    cs.net_payable_paisa,
    cs.generated_at
  from public.rep_commission_statement cs
  where cs.rep_id = v_caller
  order by cs.period_month desc;
end;
$$;

-- 5. app.record_rep_onboarding_milestone (FLD-04)
create or replace function app.record_rep_onboarding_milestone(
  p_rep_id uuid,
  p_milestone_code text,
  p_evidence text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_rec public.rep_onboarding_milestone;
  v_client_id uuid := gen_random_uuid();
begin
  perform app.assert_office();

  if not exists (select 1 from public.user_profile where id = p_rep_id and role = 'rep') then
    raise exception using errcode = '22023', message = 'invalid sales rep';
  end if;

  select * into v_rec
  from public.rep_onboarding_milestone
  where rep_id = p_rep_id and milestone_code = p_milestone_code;

  if v_rec.id is null then
    insert into public.rep_onboarding_milestone (
      client_id,
      rep_id,
      milestone_code,
      completed_by,
      evidence_summary
    ) values (
      v_client_id,
      p_rep_id,
      p_milestone_code,
      v_caller,
      btrim(p_evidence)
    )
    returning * into v_rec;
  end if;

  return jsonb_build_object(
    'id', v_rec.id,
    'rep_id', v_rec.rep_id,
    'milestone_code', v_rec.milestone_code,
    'completed_at', v_rec.completed_at,
    'evidence_summary', v_rec.evidence_summary
  );
end;
$$;

-- 6. app.office_rep_onboarding_progress (FLD-04)
create or replace function app.office_rep_onboarding_progress(
  p_rep_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_off boolean := (select app.is_office());
  v_milestones jsonb := '[]'::jsonb;
  v_m record;
  v_codes text[] := array[
    'profile_completed',
    'device_approved',
    'territory_assigned',
    'training_app_workflow',
    'starter_bag_stock_issued',
    'first_day_shadowed',
    'probation_passed'
  ];
  v_titles text[] := array[
    '1. Rep Profile & CNIC Verification',
    '2. Device Registration & Office Approval',
    '3. Primary Territory & Route Assignment',
    '4. In-App Sales & Cash Training Walkthrough',
    '5. Starter Bag Stock Issuance & Confirmation',
    '6. First Route Day Shadowed by Manager',
    '7. 30-Day Probation & Final Sign-Off'
  ];
  v_idx integer;
  v_completed_count integer := 0;
begin
  if not v_is_off and v_caller <> p_rep_id then
    perform app.raise_denied('unauthorized');
  end if;

  for v_idx in 1 .. array_length(v_codes, 1) loop
    select
      m.completed_at,
      u.full_name as completed_by_name,
      m.evidence_summary
    into v_m
    from public.rep_onboarding_milestone m
    join public.user_profile u on u.id = m.completed_by
    where m.rep_id = p_rep_id and m.milestone_code = v_codes[v_idx];

    if v_m.completed_at is not null then
      v_completed_count := v_completed_count + 1;
      v_milestones := v_milestones || jsonb_build_object(
        'code', v_codes[v_idx],
        'title', v_titles[v_idx],
        'completed', true,
        'completed_at', v_m.completed_at,
        'completed_by', v_m.completed_by_name,
        'evidence', v_m.evidence_summary
      );
    else
      v_milestones := v_milestones || jsonb_build_object(
        'code', v_codes[v_idx],
        'title', v_titles[v_idx],
        'completed', false,
        'completed_at', null,
        'completed_by', null,
        'evidence', null
      );
    end if;
  end loop;

  return jsonb_build_object(
    'rep_id', p_rep_id,
    'total_milestones', array_length(v_codes, 1),
    'completed_milestones', v_completed_count,
    'progress_pct', round((v_completed_count::numeric / array_length(v_codes, 1)::numeric) * 100, 0),
    'milestones', v_milestones
  );
end;
$$;

-- 7. app.rep_my_onboarding_status (FLD-04)
create or replace function app.rep_my_onboarding_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
begin
  if app.user_role() is distinct from 'rep' or not coalesce(app.self_ok(), false) then
    perform app.raise_denied('rep_only');
  end if;

  return app.office_rep_onboarding_progress(v_caller);
end;
$$;

-- 8. app.office_live_rep_visits_today (FLD-05)
create or replace function app.office_live_rep_visits_today()
returns table (
  visit_id uuid,
  rep_id uuid,
  rep_name text,
  salon_id uuid,
  salon_name text,
  address text,
  lat numeric,
  lng numeric,
  arrived_at timestamptz,
  outcome text,
  notes text,
  has_order boolean,
  order_total_paisa bigint,
  has_payment boolean,
  payment_amount_paisa bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Karachi')::date;
begin
  perform app.assert_office();

  return query
  select
    v.id as visit_id,
    v.rep_id,
    u.full_name as rep_name,
    s.id as salon_id,
    s.name as salon_name,
    s.address,
    v.lat,
    v.lng,
    v.arrived_at,
    v.outcome::text,
    v.notes,
    exists(select 1 from public.sales_order o where o.salon_id = s.id and (o.created_at at time zone 'Asia/Karachi')::date = v_today) as has_order,
    coalesce((select sum(o.total_paisa) from public.sales_order o where o.salon_id = s.id and (o.created_at at time zone 'Asia/Karachi')::date = v_today), 0)::bigint as order_total_paisa,
    exists(select 1 from public.payment p where p.visit_id = v.id) as has_payment,
    coalesce((select sum(p.amount_paisa) from public.payment p where p.visit_id = v.id), 0)::bigint as payment_amount_paisa
  from public.visit v
  join public.user_profile u on u.id = v.rep_id
  join public.salon s on s.id = v.salon_id
  where (v.arrived_at at time zone 'Asia/Karachi')::date = v_today
  order by v.arrived_at desc;
end;
$$;

-- 9. app.office_pipeline_funnel (RPT-03)
create or replace function app.office_pipeline_funnel()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_prospect_count bigint := 0;
  v_visited_count bigint := 0;
  v_trial_count bigint := 0;
  v_active_new_count bigint := 0;
  v_active_regular_count bigint := 0;
  v_at_risk_count bigint := 0;
  v_dormant_count bigint := 0;
  v_total_salons bigint := 0;
begin
  perform app.assert_office();

  select coalesce(count(*), 0) into v_total_salons from public.salon;

  select coalesce(count(*), 0) into v_prospect_count from public.salon where stage = 'prospect';
  select coalesce(count(*), 0) into v_visited_count from public.salon where stage = 'visited';
  select coalesce(count(*), 0) into v_trial_count from public.salon where stage = 'trial';
  select coalesce(count(*), 0) into v_active_new_count from public.salon where stage = 'active_new';
  select coalesce(count(*), 0) into v_active_regular_count from public.salon where stage = 'active_regular';
  select coalesce(count(*), 0) into v_at_risk_count from public.salon where stage = 'at_risk';
  select coalesce(count(*), 0) into v_dormant_count from public.salon where stage in ('dormant', 'parked', 'blocked');

  return jsonb_build_object(
    'total_salons', v_total_salons,
    'stages', jsonb_build_array(
      jsonb_build_object('stage', 'prospect', 'label', '1. Prospect', 'count', v_prospect_count),
      jsonb_build_object('stage', 'visited', 'label', '2. First Visited', 'count', v_visited_count),
      jsonb_build_object('stage', 'trial', 'label', '3. Trial / Sample Testing', 'count', v_trial_count),
      jsonb_build_object('stage', 'active_new', 'label', '4. First Order (Active New)', 'count', v_active_new_count),
      jsonb_build_object('stage', 'active_regular', 'label', '5. Active Regular Client', 'count', v_active_regular_count),
      jsonb_build_object('stage', 'at_risk', 'label', '6. At Risk (Overdue / Missed)', 'count', v_at_risk_count),
      jsonb_build_object('stage', 'dormant', 'label', '7. Dormant / Churned', 'count', v_dormant_count)
    ),
    'conversion_rate_pct', case
      when v_total_salons > 0 then round(((v_active_new_count + v_active_regular_count)::numeric / v_total_salons::numeric) * 100, 1)
      else 0
    end
  );
end;
$$;

-- 10. app.office_accountant_export_pack (RPT-05)
create or replace function app.office_accountant_export_pack(
  p_export_type text,
  p_from date default null,
  p_to date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from date := coalesce(p_from, date_trunc('month', (now() at time zone 'Asia/Karachi'))::date);
  v_to date := coalesce(p_to, (now() at time zone 'Asia/Karachi')::date);
  v_rows jsonb := '[]'::jsonb;
begin
  perform app.assert_office();

  if p_export_type = 'sales_register' then
    select coalesce(jsonb_agg(r), '[]'::jsonb)
    into v_rows
    from (
      select
        i.number as "Invoice Number",
        (i.issued_at at time zone 'Asia/Karachi')::date as "Date",
        s.name as "Salon Name",
        sc.phone as "Salon Phone",
        u.full_name as "Sales Rep",
        round(i.subtotal_paisa::numeric / 100, 2) as "Subtotal (PKR)",
        round(i.discount_paisa::numeric / 100, 2) as "Discount (PKR)",
        round(i.total_paisa::numeric / 100, 2) as "Total Amount (PKR)"
      from public.invoice i
      join public.salon s on s.id = i.salon_id
      left join lateral (
        select phone from public.salon_contact
        where salon_id = s.id and active
        order by is_primary desc
        limit 1
      ) sc on true
      left join public.user_profile u on u.id = i.rep_id
      where (i.issued_at at time zone 'Asia/Karachi')::date >= v_from
        and (i.issued_at at time zone 'Asia/Karachi')::date <= v_to
      order by i.issued_at asc
    ) r;

  elsif p_export_type = 'receipts_register' then
    select coalesce(jsonb_agg(r), '[]'::jsonb)
    into v_rows
    from (
      select
        'REC-' || p.id::text as "Receipt Number",
        (p.recorded_at at time zone 'Asia/Karachi')::date as "Date",
        s.name as "Salon Name",
        p.method::text as "Payment Method",
        u.full_name as "Collected By",
        round(p.amount_paisa::numeric / 100, 2) as "Amount Received (PKR)"
      from public.payment p
      join public.salon s on s.id = p.salon_id
      left join public.user_profile u on u.id = p.recorded_by
      where (p.recorded_at at time zone 'Asia/Karachi')::date >= v_from
        and (p.recorded_at at time zone 'Asia/Karachi')::date <= v_to
      order by p.recorded_at asc
    ) r;

  elsif p_export_type = 'aged_receivables' then
    select coalesce(jsonb_agg(r), '[]'::jsonb)
    into v_rows
    from (
      select
        s.name as "Salon Name",
        sc.phone as "Phone",
        s.address as "Area / Address",
        round(coalesce(bal.outstanding_paisa, 0)::numeric / 100, 2) as "Total Outstanding (PKR)",
        round(coalesce(bal.current_paisa, 0)::numeric / 100, 2) as "0-30 Days (PKR)",
        round(coalesce(bal.overdue_30_paisa, 0)::numeric / 100, 2) as "31-60 Days (PKR)",
        round(coalesce(bal.overdue_60_paisa, 0)::numeric / 100, 2) as "61-90 Days (PKR)",
        round(coalesce(bal.overdue_90_paisa, 0)::numeric / 100, 2) as "90+ Days (PKR)"
      from public.salon s
      left join lateral (
        select phone from public.salon_contact
        where salon_id = s.id and active
        order by is_primary desc
        limit 1
      ) sc on true
      left join lateral (
        select
          sum(case when (v_to - (i.issued_at at time zone 'Asia/Karachi')::date) <= 30 then (i.total_paisa - coalesce(pay.paid_paisa, 0)) else 0 end) as current_paisa,
          sum(case when (v_to - (i.issued_at at time zone 'Asia/Karachi')::date) between 31 and 60 then (i.total_paisa - coalesce(pay.paid_paisa, 0)) else 0 end) as overdue_30_paisa,
          sum(case when (v_to - (i.issued_at at time zone 'Asia/Karachi')::date) between 61 and 90 then (i.total_paisa - coalesce(pay.paid_paisa, 0)) else 0 end) as overdue_60_paisa,
          sum(case when (v_to - (i.issued_at at time zone 'Asia/Karachi')::date) > 90 then (i.total_paisa - coalesce(pay.paid_paisa, 0)) else 0 end) as overdue_90_paisa,
          sum(i.total_paisa - coalesce(pay.paid_paisa, 0)) as outstanding_paisa
        from public.invoice i
        left join lateral (
          select coalesce(sum(pa.amount_paisa), 0)::bigint as paid_paisa
          from public.installment inst
          left join public.payment_allocation pa on pa.installment_id = inst.id
          where inst.invoice_id = i.id
        ) pay on true
        where i.salon_id = s.id
          and (i.total_paisa - coalesce(pay.paid_paisa, 0)) > 0
      ) bal on true
      where coalesce(bal.outstanding_paisa, 0) > 0
      order by bal.outstanding_paisa desc
    ) r;

  elsif p_export_type = 'inventory_valuation' then
    select coalesce(jsonb_agg(r), '[]'::jsonb)
    into v_rows
    from (
      select
        k.code as "SKU",
        p.name as "Product Name",
        k.variant as "Variant",
        pg.name as "Category",
        coalesce(stk.qty_on_hand, 0) as "In-Stock Quantity",
        round(coalesce(k.list_price_paisa, 0)::numeric / 100, 2) as "List Unit Price (PKR)",
        round((coalesce(stk.qty_on_hand, 0) * coalesce(k.list_price_paisa, 0))::numeric / 100, 2) as "Total Valuation (PKR)"
      from public.sku k
      join public.product p on p.id = k.product_id
      join public.product_group pg on pg.id = p.product_group_id
      left join lateral (
        select
          coalesce(sum(case when m.to_location_id is not null then m.qty else 0 end) -
                   sum(case when m.from_location_id is not null then m.qty else 0 end), 0) as qty_on_hand
        from public.stock_movement m
        where m.sku_id = k.id
      ) stk on true
      where k.active = true
      order by pg.name, p.name, k.code
    ) r;

  else
    raise exception using errcode = '22023', message = 'invalid export type: must be sales_register, receipts_register, aged_receivables, or inventory_valuation';
  end if;

  return jsonb_build_object(
    'export_type', p_export_type,
    'from_date', v_from,
    'to_date', v_to,
    'row_count', jsonb_array_length(v_rows),
    'records', v_rows
  );
end;
$$;

-- ----------------------------------------------------------------- Function Grants ----

revoke execute on function
  app.office_rep_scorecard(uuid, text),
  app.office_generate_commission_statements(date, bigint),
  app.office_get_commission_statements(date),
  app.rep_my_commission_statements(),
  app.record_rep_onboarding_milestone(uuid, text, text),
  app.office_rep_onboarding_progress(uuid),
  app.rep_my_onboarding_status(),
  app.office_live_rep_visits_today(),
  app.office_pipeline_funnel(),
  app.office_accountant_export_pack(text, date, date)
  from public, anon, authenticated, service_role;

grant execute on function
  app.office_rep_scorecard(uuid, text),
  app.office_generate_commission_statements(date, bigint),
  app.office_get_commission_statements(date),
  app.rep_my_commission_statements(),
  app.record_rep_onboarding_milestone(uuid, text, text),
  app.office_rep_onboarding_progress(uuid),
  app.rep_my_onboarding_status(),
  app.office_live_rep_visits_today(),
  app.office_pipeline_funnel(),
  app.office_accountant_export_pack(text, date, date)
  to authenticated;

-- End of migration
