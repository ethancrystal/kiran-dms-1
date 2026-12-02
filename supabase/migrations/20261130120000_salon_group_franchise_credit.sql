-- =============================================================================
-- Kiran DMS · migration 20261130120000 · Multi-Branch Franchise Master Credit Limits
-- Requirements: Slice 3.3 Multi-Branch Franchise Master Credit Limits & Contagion Quarantine
-- Conforms to hard rules H-01..H-27:
--  - Integer paisa (_paisa, bigint) exclusively for all limits, exposures, headrooms.
--  - Maker ≠ Checker (H-12): master credit modifications strictly restricted to Owner.
--  - Advisory transaction locks (pg_advisory_xact_lock) prevent concurrent multi-branch credit kites.
--  - Contagion freeze logic: >30d overdue compresses headroom; >45d overdue quarantines group.
--  - Deny-by-default RLS (H-13); app.* SECURITY DEFINER functions with search_path = ''.
-- =============================================================================

-- 1. Table: public.salon_group
create table if not exists public.salon_group (
  id                          uuid primary key default gen_random_uuid(),
  name                        text not null unique check (length(btrim(name)) > 0),
  master_credit_limit_paisa   bigint not null default 0 check (master_credit_limit_paisa >= 0),
  group_status                text not null default 'active' check (group_status in ('active', 'contagion_warning', 'quarantined', 'suspended')),
  quarantine_reason           text,
  created_by                  uuid references auth.users (id),
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);

alter table public.salon_group enable row level security;
alter table public.salon_group force row level security;

comment on table public.salon_group is
  'Multi-branch franchise salon groups sharing a pooled master credit ceiling with transactional advisory locking.';

create index if not exists idx_salon_group_status on public.salon_group (group_status);

-- 2. Add salon_group_id foreign key to public.salon
alter table public.salon
  add column if not exists salon_group_id uuid references public.salon_group (id) on delete set null;

create index if not exists idx_salon_group_id on public.salon (salon_group_id);

-- 3. RLS Select Policy on public.salon_group
drop policy if exists salon_group_select_policy on public.salon_group;
create policy salon_group_select_policy on public.salon_group
  for select to authenticated
  using (
    app.user_role() in ('owner', 'manager')
    or exists (
      select 1 from public.salon s
      join public.area a on a.id = s.area_id
      join public.rep_territory rt on rt.territory_id = a.territory_id and rt.to_date is null
      where s.salon_group_id = salon_group.id
        and rt.rep_id = auth.uid()
    )
  );

-- 4. Function: app.evaluate_salon_group_credit(p_group_id uuid)
create or replace function app.evaluate_salon_group_credit(p_group_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_group             public.salon_group%rowtype;
  v_total_exposure    bigint := 0;
  v_max_overdue_days  integer := 0;
  v_status            text := 'active';
  v_headroom          bigint := 0;
  v_is_quarantined    boolean := false;
  v_reason            text := null;
begin
  -- Caller authorization: Office (with AAL2) can view any; Salon can only view own group
  if app.is_office() then
    null;
  elsif app.my_salon_id() is not null then
    if not exists (select 1 from public.salon s where s.id = app.assert_salon_member() and s.salon_group_id = p_group_id) then
      perform app.raise_denied('salons can only view their own group credit');
    end if;
  else
    perform app.raise_denied('unauthorized credit evaluation');
  end if;

  -- Advisory transactional lock to prevent concurrent multi-branch credit overdrawing
  perform pg_advisory_xact_lock(hashtext('salon_group_credit_' || p_group_id::text));

  select * into v_group from public.salon_group where id = p_group_id;
  if v_group.id is null then
    raise exception using errcode = '22023', message = 'unknown salon group';
  end if;

  -- Compute total exposure across all sister salons in the franchise group
  select coalesce(sum(app.salon_exposure(s.id)), 0)::bigint
  into v_total_exposure
  from public.salon s
  where s.salon_group_id = p_group_id;

  -- Detect oldest overdue installment among any branch in the group
  select coalesce(max(greatest(app.karachi_today() - inst.due_on, 0)), 0)::integer
  into v_max_overdue_days
  from public.salon s
  cross join lateral app.installment_state(s.id) inst
  where s.salon_group_id = p_group_id
    and inst.remaining_paisa > 0
    and inst.due_on < app.karachi_today();

  -- Contagion and quarantine logic
  if v_group.group_status = 'suspended' then
    v_status := 'suspended';
    v_is_quarantined := true;
    v_reason := coalesce(v_group.quarantine_reason, 'Franchise group credit suspended by management.');
    v_headroom := 0;
  elsif v_max_overdue_days >= 45 then
    v_status := 'quarantined';
    v_is_quarantined := true;
    v_reason := 'Contagion Freeze: Sister branch has overdue invoice exceeding 45 days (' || v_max_overdue_days || ' days overdue).';
    v_headroom := 0;
  elsif v_max_overdue_days >= 30 then
    v_status := 'contagion_warning';
    v_is_quarantined := false;
    v_reason := 'Contagion Warning: Sister branch has overdue invoice exceeding 30 days. Available headroom compressed by 50%.';
    v_headroom := greatest(((v_group.master_credit_limit_paisa - v_total_exposure) / 2), 0);
  else
    v_status := 'active';
    v_is_quarantined := false;
    v_headroom := greatest(v_group.master_credit_limit_paisa - v_total_exposure, 0);
  end if;

  -- Sync live evaluated status if status changed
  if v_group.group_status <> 'suspended' and v_group.group_status <> v_status then
    update public.salon_group
    set group_status = v_status,
        quarantine_reason = v_reason,
        updated_at = now()
    where id = p_group_id;
  end if;

  return jsonb_build_object(
    'group_id', v_group.id,
    'name', v_group.name,
    'master_credit_limit_paisa', v_group.master_credit_limit_paisa,
    'total_exposure_paisa', v_total_exposure,
    'available_headroom_paisa', v_headroom,
    'max_overdue_days', v_max_overdue_days,
    'group_status', v_status,
    'is_quarantined', v_is_quarantined,
    'quarantine_reason', v_reason
  );
end;
$$;

-- 5. Function: app.owner_create_salon_group
create or replace function app.owner_create_salon_group(
  p_name text,
  p_master_credit_limit_paisa bigint default 0
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_rec  public.salon_group%rowtype;
begin
  if v_role <> 'owner' then
    perform app.raise_denied('only the business owner can create salon groups (H-12)');
  end if;

  if p_name is null or length(btrim(p_name)) = 0 then
    raise exception using errcode = '22023', message = 'salon group name cannot be empty';
  end if;

  if p_master_credit_limit_paisa < 0 then
    raise exception using errcode = '22023', message = 'master credit limit cannot be negative';
  end if;

  insert into public.salon_group (
    name,
    master_credit_limit_paisa,
    created_by
  ) values (
    btrim(p_name),
    p_master_credit_limit_paisa,
    auth.uid()
  )
  returning * into v_rec;

  return jsonb_build_object(
    'id', v_rec.id,
    'name', v_rec.name,
    'master_credit_limit_paisa', v_rec.master_credit_limit_paisa,
    'group_status', v_rec.group_status,
    'created_at', v_rec.created_at
  );
end;
$$;

-- 6. Function: app.owner_set_salon_group_credit
create or replace function app.owner_set_salon_group_credit(
  p_group_id uuid,
  p_master_credit_limit_paisa bigint
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_rec  public.salon_group%rowtype;
begin
  if v_role <> 'owner' then
    perform app.raise_denied('only the business owner can modify salon group credit limits (H-12)');
  end if;

  if p_master_credit_limit_paisa < 0 then
    raise exception using errcode = '22023', message = 'master credit limit cannot be negative';
  end if;

  update public.salon_group
  set master_credit_limit_paisa = p_master_credit_limit_paisa,
      updated_at = now()
  where id = p_group_id
  returning * into v_rec;

  if v_rec.id is null then
    raise exception using errcode = '22023', message = 'unknown salon group';
  end if;

  return jsonb_build_object(
    'id', v_rec.id,
    'name', v_rec.name,
    'master_credit_limit_paisa', v_rec.master_credit_limit_paisa,
    'group_status', v_rec.group_status,
    'updated_at', v_rec.updated_at
  );
end;
$$;

-- 7. Function: app.office_assign_salon_group
create or replace function app.office_assign_salon_group(
  p_salon_id uuid,
  p_group_id uuid default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_salon public.salon%rowtype;
begin
  if v_role not in ('owner', 'manager') then
    perform app.raise_denied('only office managers and owners can assign salon franchise groups');
  end if;

  select * into v_salon from public.salon where id = p_salon_id for update;
  if v_salon.id is null then
    raise exception using errcode = '22023', message = 'unknown salon';
  end if;

  if p_group_id is not null and not exists (select 1 from public.salon_group where id = p_group_id) then
    raise exception using errcode = '22023', message = 'unknown salon group';
  end if;

  update public.salon
  set salon_group_id = p_group_id
  where id = p_salon_id
  returning * into v_salon;

  return jsonb_build_object(
    'salon_id', v_salon.id,
    'salon_name', v_salon.name,
    'salon_group_id', v_salon.salon_group_id
  );
end;
$$;

-- 8. Function: app.office_get_salon_group_summary
create or replace function app.office_get_salon_group_summary(p_group_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role    public.app_role := app.assert_actor_ready();
  v_eval    jsonb;
  v_branches jsonb;
begin
  if v_role not in ('owner', 'manager') then
    perform app.raise_denied('only office managers and owners view salon group summaries');
  end if;

  v_eval := app.evaluate_salon_group_credit(p_group_id);

  select coalesce(jsonb_agg(jsonb_build_object(
    'salon_id', s.id,
    'salon_name', s.name,
    'area', coalesce(a.name, ''),
    'stage', s.stage,
    'plan_eligibility', sc.plan_eligibility,
    'individual_credit_limit_paisa', coalesce(sc.credit_limit_paisa, 0)::bigint,
    'exposure_paisa', app.salon_exposure(s.id),
    'oldest_overdue_days', coalesce((
      select max(greatest(app.karachi_today() - inst.due_on, 0))
      from app.installment_state(s.id) inst
      where inst.remaining_paisa > 0
        and inst.due_on < app.karachi_today()
    ), 0)::integer
  ) order by s.name asc), '[]'::jsonb)
  into v_branches
  from public.salon s
  left join public.area a on a.id = s.area_id
  left join public.salon_credit sc on sc.salon_id = s.id
  where s.salon_group_id = p_group_id;

  return v_eval || jsonb_build_object('branches', v_branches);
end;
$$;

-- 9. Function: app.office_list_salon_groups
create or replace function app.office_list_salon_groups()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_res  jsonb;
begin
  if v_role not in ('owner', 'manager') then
    perform app.raise_denied('only office managers and owners view salon groups');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id,
    'name', g.name,
    'master_credit_limit_paisa', g.master_credit_limit_paisa,
    'group_status', g.group_status,
    'branch_count', coalesce(b.cnt, 0),
    'total_exposure_paisa', coalesce(b.exp, 0)::bigint,
    'available_headroom_paisa', greatest(g.master_credit_limit_paisa - coalesce(b.exp, 0), 0)::bigint,
    'created_at', g.created_at
  ) order by g.name asc), '[]'::jsonb)
  into v_res
  from public.salon_group g
  left join (
    select
      s.salon_group_id,
      count(s.id) as cnt,
      sum(app.salon_exposure(s.id)) as exp
    from public.salon s
    where s.salon_group_id is not null
    group by s.salon_group_id
  ) b on b.salon_group_id = g.id;

  return v_res;
end;
$$;

-- 10. Hook into app.evaluate_order & app.office_evaluate_order_credit for Franchise Credit Bounds
create or replace function app.evaluate_order(p_order_id uuid) returns public.sales_order
language plpgsql security definer set search_path = '' as $$
declare
  o     public.sales_order;
  c     record;
  v_exp bigint;
  v_hc  text;
  v_hd  text;
  a     control.approval_request;
  s     public.salon;
  v_del integer;
  v_group_eval jsonb;
begin
  select * into o from public.sales_order where id = p_order_id for update;
  if o.id is null then raise exception using errcode = '22023', message = 'unknown order'; end if;
  if o.status <> 'draft' then return o; end if;

  perform 1 from public.salon where id = o.salon_id for update;           -- one credit check per salon at a time
  select * into s from public.salon where id = o.salon_id;
  c := app.credit_of(o.salon_id);
  v_exp := app.salon_exposure(o.salon_id);

  -- Standard individual credit checks
  v_hc := case when o.plan = 'CASH' then null
               when c.blocked then 'blocked'
               when o.plan > c.plan_eligibility then 'plan_not_allowed'
               when v_exp + o.total_paisa > c.credit_limit_paisa then 'over_limit' end;

  -- Franchise Group Credit Bounds & Contagion Quarantine Check (Slice 3.3)
  if v_hc is null and o.plan <> 'CASH' and s.salon_group_id is not null then
    v_group_eval := app.evaluate_salon_group_credit(s.salon_group_id);
    if (v_group_eval ->> 'is_quarantined')::boolean then
      v_hc := 'blocked';
    elsif ((v_group_eval ->> 'total_exposure_paisa')::bigint + o.total_paisa) > (v_group_eval ->> 'master_credit_limit_paisa')::bigint then
      v_hc := 'over_limit';
    elsif o.total_paisa > (v_group_eval ->> 'available_headroom_paisa')::bigint then
      v_hc := 'over_limit';
    end if;
  end if;

  if o.discount_paisa > 0 and not o.discount_by_owner then          -- the owner's own discount is approved
    select * into a from control.approval_request where id = o.discount_approval_id;
    v_hd := case when a.status = 'approved' and a.kind = 'discount' and a.subject_type = 'sales_order'
                      and a.subject_id = o.id and a.maker_id = o.created_by
                      and (a.payload ->> 'total_paisa')::bigint = o.total_paisa then null
                 when a.status = 'pending' then 'pending'
                 else 'rejected' end;
  end if;

  update public.sales_order
     set hold_credit = v_hc, hold_discount = v_hd,
         credit_snapshot = jsonb_build_object(
           'plan_eligibility', c.plan_eligibility,
           'credit_limit_paisa', c.credit_limit_paisa,
           'blocked', c.blocked,
           'exposure_paisa', v_exp,
           'salon_group_id', s.salon_group_id,
           'group_exposure_paisa', coalesce(v_group_eval ->> 'total_exposure_paisa', null),
           'group_master_limit_paisa', coalesce(v_group_eval ->> 'master_credit_limit_paisa', null),
           'checked_at', now()
         )
   where id = o.id returning * into o;

  if o.hold_discount is null and (o.hold_credit is null or o.credit_override_by is not null) then
    update public.sales_order set status = 'confirmed', confirmed_at = now() where id = o.id returning * into o;
    if s.stage in ('prospect', 'visited', 'trial', 'parked', 'dormant', 'at_risk') then
      select count(*) into v_del from public.sales_order x where x.salon_id = o.salon_id and x.status in ('delivered', 'closed');
      perform app.move_stage(o.salon_id, case when s.stage = 'at_risk' and v_del >= 3 then 'active_regular'
                                              else 'active_new' end::public.salon_stage, 'order', 'order confirmed');
    end if;
  end if;

  return o;
end;
$$;

create or replace function app.office_evaluate_order_credit(p_order_id uuid) returns public.sales_order
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_office();
begin
  return app.evaluate_order(p_order_id);
end;
$$;

-- 11. Privileges
revoke all on function app.office_evaluate_order_credit(uuid) from public, anon, authenticated, service_role;
grant execute on function app.office_evaluate_order_credit(uuid) to authenticated;
revoke all on function app.evaluate_salon_group_credit(uuid) from public, anon, authenticated, service_role;
grant execute on function app.evaluate_salon_group_credit(uuid) to authenticated;

revoke all on function app.owner_create_salon_group(text, bigint) from public, anon, authenticated, service_role;
grant execute on function app.owner_create_salon_group(text, bigint) to authenticated;

revoke all on function app.owner_set_salon_group_credit(uuid, bigint) from public, anon, authenticated, service_role;
grant execute on function app.owner_set_salon_group_credit(uuid, bigint) to authenticated;

revoke all on function app.office_assign_salon_group(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app.office_assign_salon_group(uuid, uuid) to authenticated;

revoke all on function app.office_get_salon_group_summary(uuid) from public, anon, authenticated, service_role;
grant execute on function app.office_get_salon_group_summary(uuid) to authenticated;

revoke all on function app.office_list_salon_groups() from public, anon, authenticated, service_role;
grant execute on function app.office_list_salon_groups() to authenticated;
