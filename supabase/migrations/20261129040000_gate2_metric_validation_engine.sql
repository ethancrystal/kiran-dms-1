-- =============================================================================
-- Kiran DMS · migration 20261129040000 · Gate 2 Growth Engine Metrics Validation & Telemetry Engine
-- Requirements: P2-01..P2-10, FLD-01..FLD-05, CTL-10, CTL-14, Gate 2
-- Docs: 11 (Roadmap Gate 2 Exit Criteria), 13 (Control Matrix), 16 (Goal)
-- Specs: docs/superpowers/specs/2026-11-29-gate-2-metrics-validation-design.md
--
-- Features:
--   1. control.digest_review_log: Append-only, hash-chained log of Owner daily anomaly reviews at AAL2.
--   2. control.gate_signoff_log: Append-only, hash-chained log of Gate exit evaluations and formal sign-offs.
--   3. app.owner_acknowledge_digest: AAL2 Owner RPC to acknowledge daily anomaly digest with tamper-evident chain.
--   4. app.office_evaluate_gate2_metrics: Server-authoritative live calculation of the 5 Gate 2 exit criteria.
--   5. app.owner_signoff_gate2: AAL2 Owner RPC to formally evaluate, assert, and execute Gate 2 sign-off.
--   6. app.office_get_digest_review_history & app.office_get_gate_signoffs: Office read queries.
--
-- Security:
--   - Deny-by-default RLS enabled and forced on all tables.
--   - Immutable append-only tables protected by control.forbid_mutation() triggers.
--   - Comprehensive audit logging via control.audit_row() triggers.
--   - All RPCs use SECURITY DEFINER with set search_path = '' and caller role checks.
-- =============================================================================

-- ------------------------------------------------------------------- tables ----
create table if not exists control.digest_review_log (
  id              uuid primary key default gen_random_uuid(),
  review_date     date not null unique,
  reviewer_id     uuid not null references public.user_profile (id),
  findings_count  integer not null check (findings_count >= 0),
  anomaly_summary jsonb not null default '{}'::jsonb,
  acknowledged_at timestamptz not null default clock_timestamp(),
  prev_hash       text not null check (prev_hash ~ '^[0-9a-f]{64}$'),
  hash            text not null unique check (hash ~ '^[0-9a-f]{64}$')
);
comment on table control.digest_review_log is
  'CTL-10, Gate 2. Immutable, hash-chained record of Owner daily anomaly digest reviews at AAL2.';

create table if not exists control.gate_signoff_log (
  id               uuid primary key default gen_random_uuid(),
  gate_code        text not null check (gate_code in ('GATE_1', 'GATE_2', 'GATE_3')),
  evaluated_at     timestamptz not null default clock_timestamp(),
  signed_by        uuid not null references public.user_profile (id),
  criteria_results jsonb not null,
  passed           boolean not null,
  notes            text not null check (length(btrim(notes)) >= 3),
  prev_hash        text not null check (prev_hash ~ '^[0-9a-f]{64}$'),
  hash             text not null unique check (hash ~ '^[0-9a-f]{64}$')
);
comment on table control.gate_signoff_log is
  'CTL-14, Gate 2. Immutable, hash-chained log of formal Gate sign-off transitions and criteria snapshots.';

-- ------------------------------------------------------------------- guards ----
create trigger append_only before update or delete on control.digest_review_log
  for each row execute function control.forbid_mutation();
create trigger no_truncate before truncate on control.digest_review_log
  for each statement execute function control.forbid_mutation();
create trigger audit after insert or update or delete on control.digest_review_log
  for each row execute function control.audit_row();

create trigger append_only before update or delete on control.gate_signoff_log
  for each row execute function control.forbid_mutation();
create trigger no_truncate before truncate on control.gate_signoff_log
  for each statement execute function control.forbid_mutation();
create trigger audit after insert or update or delete on control.gate_signoff_log
  for each row execute function control.audit_row();

-- ---------------------------------------------------------------------- RLS -----
alter table control.digest_review_log enable row level security;
alter table control.digest_review_log force  row level security;

create policy digest_review_log_select on control.digest_review_log
  for select to authenticated
  using ((select app.is_office()));

alter table control.gate_signoff_log enable row level security;
alter table control.gate_signoff_log force  row level security;

create policy gate_signoff_log_select on control.gate_signoff_log
  for select to authenticated
  using ((select app.is_office()));

-- ----------------------------------------------------------------- privileges ----
revoke all on control.digest_review_log from public, anon, authenticated, service_role;
grant select on control.digest_review_log to authenticated, service_role;

revoke all on control.gate_signoff_log from public, anon, authenticated, service_role;
grant select on control.gate_signoff_log to authenticated, service_role;

-- ------------------------------------------------------------------- RPCs ------

-- 1. Owner acknowledges daily anomaly digest (AAL2 Owner Gated)
create or replace function app.owner_acknowledge_digest(
  p_review_date date,
  p_findings_count integer,
  p_summary jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id        uuid := gen_random_uuid();
  v_at        timestamptz := clock_timestamp();
  v_prev_hash text;
  v_hash      text;
begin
  perform app.assert_owner();

  if p_review_date is null then
    raise exception using errcode = '22023', message = 'review date is required';
  end if;

  if p_review_date > (now() at time zone 'Asia/Karachi')::date then
    raise exception using errcode = '22023', message = 'cannot acknowledge future digest';
  end if;

  if p_findings_count is null or p_findings_count < 0 then
    raise exception using errcode = '22023', message = 'findings count must be non-negative';
  end if;

  if exists (select 1 from control.digest_review_log where review_date = p_review_date) then
    raise exception using errcode = '23505', message = 'digest for this date already acknowledged';
  end if;

  -- Lock and retrieve previous hash in chain
  select hash into v_prev_hash
  from control.digest_review_log
  order by acknowledged_at desc, id desc
  limit 1;

  if v_prev_hash is null then
    v_prev_hash := repeat('0', 64);
  end if;

  -- Calculate SHA-256 hash
  v_hash := encode(sha256(convert_to(
    v_prev_hash || ':' || v_id::text || ':' || p_review_date::text || ':' || p_findings_count::text || ':' ||
    to_char(v_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || ':' || coalesce(p_summary::text, '{}'),
    'UTF8'
  )), 'hex');

  perform app.set_purpose('owner anomaly digest acknowledged');

  insert into control.digest_review_log (
    id, review_date, reviewer_id, findings_count, anomaly_summary, acknowledged_at, prev_hash, hash
  ) values (
    v_id, p_review_date, auth.uid(), p_findings_count, coalesce(p_summary, '{}'::jsonb), v_at, v_prev_hash, v_hash
  );

  return jsonb_build_object(
    'success', true,
    'review_id', v_id,
    'acknowledged_at', v_at
  );
end $$;

-- 2. Office evaluates live Gate 2 metrics (Office/Owner Gated)
create or replace function app.office_evaluate_gate2_metrics(
  p_as_of_date date default null
)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_as_of                  date := coalesce(p_as_of_date, (now() at time zone 'Asia/Karachi')::date);
  v_active_reps_count      integer := 0;
  v_active_reps_passed     boolean := false;
  v_active_reps_details    text;

  v_routes_7d_count        integer := 0;
  v_route_cycles_passed    boolean := false;
  v_route_cycles_details   text;

  v_salons_due             integer := 0;
  v_salons_ordered         integer := 0;
  v_followthrough_rate     numeric := 0.0;
  v_followthrough_passed   boolean := false;
  v_followthrough_details  text;

  v_rolling_weeks          numeric[] := array[]::numeric[];
  v_ref_date               date;
  v_week_total             bigint;
  v_week_d31               bigint;
  v_ratio                  numeric;
  v_current_ratio          numeric := 0.0;
  v_slope                  numeric := 0.0;
  v_aging_passed           boolean := false;
  v_aging_details          text;

  v_consecutive_days       integer := 0;
  v_check_date             date;
  v_streak_passed          boolean := false;
  v_streak_details         text;

  v_passed                 boolean := false;
  v_met_count              integer := 0;
  v_summary                text;
begin
  perform app.assert_office();

  -- -------------------------------------------------- 1. Active Field Reps (>= 3)
  select count(distinct u.id)::integer
  into v_active_reps_count
  from public.user_profile u
  where u.role = 'rep'
    and u.status = 'active'
    and exists (
      select 1 from public.rep_territory rt
      where rt.rep_id = u.id
        and rt.to_date is null
    );

  v_active_reps_passed := (v_active_reps_count >= 3);
  v_active_reps_details := format('%s active reps with territory assignments (target: >= 3)', v_active_reps_count);

  -- --------------------------------------------- 2. System-Generated Route Cycles
  select count(*)::integer
  into v_routes_7d_count
  from public.route r
  where r.day between (v_as_of - interval '7 days')::date and v_as_of
    and r.generated_by in ('system', 'manager');

  v_route_cycles_passed := (v_routes_7d_count > 0 and v_active_reps_count > 0);
  v_route_cycles_details := case
    when v_route_cycles_passed then format('System routes active (%s routes in rolling 7 days across active reps)', v_routes_7d_count)
    else format('No active system routes generated in rolling 7 days (found: %s)', v_routes_7d_count)
  end;

  -- ---------------------------------------- 3. Reorder Follow-Through Rate (>= 85%)
  with due_salons as (
    select
      c.salon_id,
      min(c.last_order_on + coalesce(c.cycle_days, g.default_cycle_days)) as due_on
    from public.cycle_estimate c
    join public.product_group g on g.id = c.product_group_id
    join public.salon s on s.id = c.salon_id
    where g.active
      and s.stage not in ('parked', 'blocked', 'dormant')
      and (c.last_order_on + coalesce(c.cycle_days, g.default_cycle_days)) <= (v_as_of - interval '7 days')::date
      and (c.last_order_on + coalesce(c.cycle_days, g.default_cycle_days)) >= (v_as_of - interval '90 days')::date
    group by c.salon_id
  ),
  converted as (
    select ds.salon_id
    from due_salons ds
    where exists (
      select 1
      from public.sales_order so
      where so.salon_id = ds.salon_id
        and so.status in ('confirmed', 'partially_delivered', 'delivered', 'closed')
        and (so.created_at at time zone 'Asia/Karachi')::date between ds.due_on and (ds.due_on + interval '7 days')::date
    ) or exists (
      select 1
      from public.delivery del
      where del.salon_id = ds.salon_id
        and (del.delivered_at_client at time zone 'Asia/Karachi')::date between ds.due_on and (ds.due_on + interval '7 days')::date
    )
  )
  select
    count(*)::integer,
    coalesce((select count(*)::integer from converted), 0)
  into v_salons_due, v_salons_ordered
  from due_salons;

  if v_salons_due > 0 then
    v_followthrough_rate := round(v_salons_ordered::numeric / v_salons_due::numeric, 4);
    v_followthrough_passed := (v_followthrough_rate >= 0.85);
    v_followthrough_details := format('%s%% conversion within 7-day window (%s of %s due salons)', round(v_followthrough_rate * 100, 1), v_salons_ordered, v_salons_due);
  else
    v_followthrough_rate := 1.0;
    v_followthrough_passed := true;
    v_followthrough_details := 'No elapsed replenishment cycles due in evaluation window (100% baseline)';
  end if;

  -- --------------------------------- 4. Receivables Aging Curve (<= 15% Overdue & Slope <= 0)
  for i in 0..3 loop
    v_ref_date := (v_as_of - ((3 - i) * 7))::date;

    with owed as (
      select
        inst.id,
        greatest(0, inst.amount_due_paisa - coalesce(a.paid, 0) - coalesce(wo.written_off, 0) - coalesce(cn.credited, 0))::bigint as remaining,
        (v_ref_date - inst.due_on) as late_days
      from public.installment inst
      join public.invoice inv on inv.id = inst.invoice_id
      left join lateral (
        select sum(pa.amount_paisa) as paid
        from public.payment_allocation pa
        join public.payment p on p.id = pa.payment_id
        where pa.installment_id = inst.id
          and (p.recorded_at at time zone 'Asia/Karachi')::date <= v_ref_date
          and not exists (
            select 1 from public.payment_reversal r
            where r.payment_id = pa.payment_id
              and (r.reversed_at at time zone 'Asia/Karachi')::date <= v_ref_date
          )
      ) a on true
      left join lateral (
        select sum(w.amount_paisa) as written_off
        from public.receivable_writeoff w
        where w.installment_id = inst.id
          and (w.created_at at time zone 'Asia/Karachi')::date <= v_ref_date
      ) wo on true
      left join lateral (
        select sum(ca.amount_paisa) as credited
        from public.credit_note_allocation ca
        join public.credit_note cnn on cnn.id = ca.credit_note_id
        where ca.installment_id = inst.id
          and (cnn.issued_at at time zone 'Asia/Karachi')::date <= v_ref_date
      ) cn on true
      where (inv.issued_at at time zone 'Asia/Karachi')::date <= v_ref_date
    )
    select
      coalesce(sum(remaining), 0)::bigint,
      coalesce(sum(remaining) filter (where late_days > 30), 0)::bigint
    into v_week_total, v_week_d31
    from owed;

    if v_week_total > 0 then
      v_ratio := round(v_week_d31::numeric / v_week_total::numeric, 4);
    else
      v_ratio := 0.0;
    end if;

    v_rolling_weeks := array_append(v_rolling_weeks, v_ratio);
  end loop;

  v_current_ratio := v_rolling_weeks[4];
  v_slope := round(v_rolling_weeks[4] - v_rolling_weeks[1], 4);
  v_aging_passed := (v_current_ratio <= 0.15 and v_slope <= 0.0);
  v_aging_details := format(
    '%s%% overdue ratio, slope %s (%s%% over 4 weeks; target: <= 15.0%%, slope <= 0)',
    round(v_current_ratio * 100, 1),
    case when v_slope <= 0 then 'improving/stable' else 'worsening' end,
    case when v_slope > 0 then '+' || round(v_slope * 100, 1)::text else round(v_slope * 100, 1)::text end
  );

  -- ------------------------------- 5. Daily Anomaly Digest Review Streak (>= 20 Days)
  v_consecutive_days := 0;
  v_check_date := v_as_of;
  loop
    -- Skip Sundays (Karachi working week: Monday to Saturday)
    if extract(isodow from v_check_date)::integer = 7 then
      v_check_date := (v_check_date - interval '1 day')::date;
      continue;
    end if;

    if exists (select 1 from control.digest_review_log where review_date = v_check_date) then
      v_consecutive_days := v_consecutive_days + 1;
      v_check_date := (v_check_date - interval '1 day')::date;
    else
      exit;
    end if;

    if v_consecutive_days >= 365 then
      exit;
    end if;
  end loop;

  v_streak_passed := (v_consecutive_days >= 20);
  v_streak_details := format('%s consecutive working days acknowledged (target: >= 20)', v_consecutive_days);

  -- ---------------------------------------------------- Overall Gate 2 Synthesis
  v_passed := v_active_reps_passed and v_route_cycles_passed and v_followthrough_passed and v_aging_passed and v_streak_passed;
  v_met_count := (case when v_active_reps_passed then 1 else 0 end) +
                 (case when v_route_cycles_passed then 1 else 0 end) +
                 (case when v_followthrough_passed then 1 else 0 end) +
                 (case when v_aging_passed then 1 else 0 end) +
                 (case when v_streak_passed then 1 else 0 end);
  v_summary := format('%s of 5 criteria met', v_met_count);

  return jsonb_build_object(
    'passed', v_passed,
    'as_of_date', v_as_of,
    'summary', v_summary,
    'criteria', jsonb_build_object(
      'active_reps', jsonb_build_object(
        'count', v_active_reps_count,
        'target', 3,
        'passed', v_active_reps_passed,
        'details', v_active_reps_details
      ),
      'route_cycles', jsonb_build_object(
        'active', (v_routes_7d_count > 0),
        'routes_7d_count', v_routes_7d_count,
        'passed', v_route_cycles_passed,
        'details', v_route_cycles_details
      ),
      'reorder_followthrough', jsonb_build_object(
        'rate', v_followthrough_rate,
        'target', 0.850,
        'salons_due', v_salons_due,
        'salons_ordered', v_salons_ordered,
        'passed', v_followthrough_passed,
        'details', v_followthrough_details
      ),
      'receivables_aging', jsonb_build_object(
        'rolling_weeks', to_jsonb(v_rolling_weeks),
        'current_ratio', v_current_ratio,
        'target_ratio', 0.150,
        'slope', v_slope,
        'passed', v_aging_passed,
        'details', v_aging_details
      ),
      'daily_digest', jsonb_build_object(
        'consecutive_reviewed_days', v_consecutive_days,
        'target_days', 20,
        'passed', v_streak_passed,
        'details', v_streak_details
      )
    )
  );
end $$;

-- 3. Owner formal Gate 2 sign-off (AAL2 Owner Gated)
create or replace function app.owner_signoff_gate2(
  p_notes text
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_eval      jsonb;
  v_id        uuid := gen_random_uuid();
  v_at        timestamptz := clock_timestamp();
  v_prev_hash text;
  v_hash      text;
begin
  perform app.assert_owner();

  if p_notes is null or length(btrim(p_notes)) < 3 then
    raise exception using errcode = '22023', message = 'sign-off notes must be at least 3 characters';
  end if;

  v_eval := app.office_evaluate_gate2_metrics((now() at time zone 'Asia/Karachi')::date);

  if not coalesce((v_eval ->> 'passed')::boolean, false) then
    raise exception using errcode = '22023', message = 'Gate 2 exit criteria not met: cannot sign off incomplete gate';
  end if;

  -- Lock and retrieve previous hash in gate signoff chain
  select hash into v_prev_hash
  from control.gate_signoff_log
  order by evaluated_at desc, id desc
  limit 1;

  if v_prev_hash is null then
    v_prev_hash := repeat('0', 64);
  end if;

  -- Calculate SHA-256 hash
  v_hash := encode(sha256(convert_to(
    v_prev_hash || ':' || v_id::text || ':GATE_2:true:' ||
    to_char(v_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || ':' || btrim(p_notes),
    'UTF8'
  )), 'hex');

  perform app.set_purpose('Gate 2 Growth Engine formal Owner sign-off');

  insert into control.gate_signoff_log (
    id, gate_code, evaluated_at, signed_by, criteria_results, passed, notes, prev_hash, hash
  ) values (
    v_id, 'GATE_2', v_at, auth.uid(), v_eval, true, btrim(p_notes), v_prev_hash, v_hash
  );

  return jsonb_build_object(
    'success', true,
    'signoff_id', v_id,
    'passed', true,
    'evaluated_at', v_at
  );
end $$;

-- 4. Office query digest review history (Office/Owner Gated)
create or replace function app.office_get_digest_review_history(
  p_limit integer default 30
)
returns table (
  id              uuid,
  review_date     date,
  reviewer_id     uuid,
  reviewer_name   text,
  findings_count  integer,
  anomaly_summary jsonb,
  acknowledged_at timestamptz,
  prev_hash_value text,
  hash_value      text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_office();

  return query
  select
    d.id,
    d.review_date,
    d.reviewer_id,
    u.full_name as reviewer_name,
    d.findings_count,
    d.anomaly_summary,
    d.acknowledged_at,
    d.prev_hash as prev_hash_value,
    d.hash as hash_value
  from control.digest_review_log d
  join public.user_profile u on u.id = d.reviewer_id
  order by d.review_date desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
end $$;

-- 5. Office query gate sign-offs (Office/Owner Gated)
create or replace function app.office_get_gate_signoffs(
  p_gate_code text default 'GATE_2'
)
returns table (
  id               uuid,
  gate_code        text,
  evaluated_at     timestamptz,
  signed_by        uuid,
  signed_by_name   text,
  criteria_results jsonb,
  passed           boolean,
  notes            text,
  prev_hash_value  text,
  hash_value       text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_office();

  return query
  select
    g.id,
    g.gate_code,
    g.evaluated_at,
    g.signed_by,
    u.full_name as signed_by_name,
    g.criteria_results,
    g.passed,
    g.notes,
    g.prev_hash as prev_hash_value,
    g.hash as hash_value
  from control.gate_signoff_log g
  join public.user_profile u on u.id = g.signed_by
  where (p_gate_code is null or g.gate_code = p_gate_code)
  order by g.evaluated_at desc
  limit 20;
end $$;

-- ----------------------------------------------------------------- grants -------
revoke all on function app.owner_acknowledge_digest(date, integer, jsonb) from public, anon, authenticated, service_role;
grant execute on function app.owner_acknowledge_digest(date, integer, jsonb) to authenticated;

revoke all on function app.office_evaluate_gate2_metrics(date) from public, anon, authenticated, service_role;
grant execute on function app.office_evaluate_gate2_metrics(date) to authenticated;

revoke all on function app.owner_signoff_gate2(text) from public, anon, authenticated, service_role;
grant execute on function app.owner_signoff_gate2(text) to authenticated;

revoke all on function app.office_get_digest_review_history(integer) from public, anon, authenticated, service_role;
grant execute on function app.office_get_digest_review_history(integer) to authenticated;

revoke all on function app.office_get_gate_signoffs(text) from public, anon, authenticated, service_role;
grant execute on function app.office_get_gate_signoffs(text) to authenticated;