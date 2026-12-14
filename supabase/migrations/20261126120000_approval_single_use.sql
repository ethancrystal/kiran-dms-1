-- =============================================================================
-- Approval single-use log, write-off maker-checker, checker-still-active gate
-- (Issue #4 rulings, D-25, MJ 2026-11-20; doc 06 §2; SEC-11; H-16)
-- =============================================================================
-- What changes
--   1. control.approval_use: append-only registry, one row per approval (D-25).
--   2. app.use_approval: the gate every consumer calls at the moment of use. It
--      refuses a request that is not approved, the checker themself, a checker
--      who is no longer an active employee or no longer holds the required
--      role, and any second use.
--   3. Receivable write-offs become request -> approve -> the MAKER posts.
--      Nothing touches a balance before a checker has approved.
--   4. app.request_approval no longer forces the owner on write-offs.
--   5. app.post_adjustment uses the same gate (an offboarded approver's
--      adjustment approval used to still post).
-- Approvals do not expire: reps work offline (MJ 2026-11-20). Validity is
-- decided at the moment of use.
-- Cash-only: no bank, card or gateway behaviour is added or changed.

-- ---------------------------------------------------------------------------
-- 1. The single-use log
-- ---------------------------------------------------------------------------
create table control.approval_use (
  id          uuid primary key default gen_random_uuid(),
  approval_id uuid not null unique references control.approval_request (id),
  kind        public.approval_kind not null,
  consumer    text not null check (consumer in ('write_off', 'adjustment')),
  -- Null only when the consumer has not created its result row yet; the row is
  -- append-only, so the consumer records the link on its own document instead.
  result_id   uuid,
  used_by     uuid not null references public.user_profile (id),  -- the session actor
  used_at     timestamptz not null default now()
);
create index approval_use_used_at_idx on control.approval_use (used_at desc);
comment on table control.approval_use is
  'D-25. Append-only. An approval is consumed exactly once, by one consumer; used_by is the session actor.';

alter table control.approval_use enable row level security;
alter table control.approval_use force row level security;
create trigger append_only before update or delete on control.approval_use
  for each row execute function control.forbid_mutation();
create trigger no_truncate before truncate on control.approval_use
  for each statement execute function control.forbid_mutation();
create trigger audit after insert or update or delete on control.approval_use
  for each row execute function control.audit_row();

revoke all on control.approval_use from public, anon, authenticated, service_role;
grant select on control.approval_use to service_role;

-- ---------------------------------------------------------------------------
-- 2. The gate
-- ---------------------------------------------------------------------------
-- p_maker_only: the actor must be the maker. office_resolve_pending legitimately
-- posts an adjustment that another office user requested, so adjustments pass
-- false; a write-off passes true.
create function app.use_approval(
  p_approval_id uuid, p_kind public.approval_kind, p_consumer text,
  p_result_id uuid, p_maker_only boolean)
returns control.approval_request
language plpgsql security definer set search_path = '' as $$
declare
  a control.approval_request;
begin
  if not exists (select 1 from public.user_profile u
                  where u.id = auth.uid() and u.status = 'active' and u.role in ('owner', 'manager', 'rep')) then
    perform app.raise_denied('only an active user may use an approval');
  end if;
  select * into a from control.approval_request where id = p_approval_id for update;
  if a.id is null or a.kind <> p_kind then
    perform app.raise_denied('an approved ' || p_kind::text || ' request is required');
  end if;
  if a.status <> 'approved' then
    perform app.raise_denied('the ' || p_kind::text || ' request is not approved');
  end if;
  if a.checker_id is null or a.checker_id = auth.uid() then
    perform app.raise_denied('the checker cannot use their own decision (SEC-11)');
  end if;
  if p_maker_only and a.maker_id <> auth.uid() then
    perform app.raise_denied('only the maker may use this approval');
  end if;
  -- The approver is re-validated at the moment of use, not only when deciding.
  if not exists (
    select 1 from public.user_profile u
    where u.id = a.checker_id and u.status = 'active'
      and (u.role = 'owner' or a.checker_role_required = 'manager')
  ) then
    perform app.raise_denied('the checker is no longer active or no longer holds the required role');
  end if;
  if exists (select 1 from control.approval_use x where x.approval_id = a.id) then
    perform app.raise_denied('this approval has already been used');
  end if;
  perform app.set_purpose('approval used: ' || p_consumer);
  insert into control.approval_use (approval_id, kind, consumer, result_id, used_by)
  values (a.id, a.kind, p_consumer, p_result_id, auth.uid());
  return a;
end $$;
revoke all on function app.use_approval(uuid, public.approval_kind, text, uuid, boolean)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Write-offs: request -> approve -> the maker posts
-- ---------------------------------------------------------------------------
create function app.office_request_writeoff(
  p_client_id uuid, p_installment_id uuid, p_amount_paisa bigint, p_reason text)
returns control.approval_request
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := app.blank_to_null(p_reason);
  v_inst  public.installment;
  v_rem   bigint;
  a      control.approval_request;
begin
  perform app.assert_office();
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'a write-off needs a client_id (idempotency key, H-08)';
  end if;
  if v_reason is null or length(v_reason) < 5 or length(v_reason) > 300 then
    raise exception using errcode = '22023', message = 'a write-off needs a reason of 5 to 300 characters';
  end if;
  if p_amount_paisa is null or p_amount_paisa <= 0 then
    raise exception using errcode = '22023', message = 'a write-off amount must be above zero';
  end if;
  select * into a from control.approval_request where client_id = p_client_id;
  if a.id is not null and a.kind = 'write_off' and a.maker_id = auth.uid() then return a; end if;  -- replay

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

  return app.request_approval(
    p_client_id, 'write_off', 'installment', v_inst.id,
    jsonb_build_object('installment_id', v_inst.id, 'amount_paisa', p_amount_paisa),
    v_reason, 'manager');
end $$;

create function app.office_post_writeoff(p_client_id uuid, p_approval_id uuid)
returns public.receivable_writeoff
language plpgsql security definer set search_path = '' as $$
declare
  v     public.receivable_writeoff;
  a     control.approval_request;
  v_inst public.installment;
  v_rem bigint;
begin
  perform app.assert_office();
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'a write-off needs a client_id (idempotency key, H-08)';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('writeoff-client:' || p_client_id::text, 0));
  select * into v from public.receivable_writeoff where client_id = p_client_id;
  if found then
    if (select l.approval_id from public.receivable_writeoff_link l where l.writeoff_id = v.id) is not distinct from p_approval_id then
      return v;                                                              -- replay
    end if;
    raise exception using errcode = '23505', message = 'client_id already used';
  end if;

  select * into a from control.approval_request where id = p_approval_id;
  if a.id is null then perform app.raise_denied('an approved write_off request is required'); end if;
  if (a.payload ->> 'installment_id')::uuid is null or coalesce(jsonb_typeof(a.payload -> 'amount_paisa'), '') <> 'number' then
    raise exception using errcode = '22023', message = 'write-off payload needs installment_id and amount_paisa';
  end if;
  perform app.use_approval(p_approval_id, 'write_off', 'write_off', null, true);

  select * into v_inst from public.installment where id = (a.payload ->> 'installment_id')::uuid;
  if not found then raise exception using errcode = '22023', message = 'unknown installment'; end if;
  perform pg_advisory_xact_lock(hashtextextended('payment:' || v_inst.salon_id::text, 0));
  -- The balance may have moved while the request was pending: re-check now.
  select remaining_paisa into v_rem from app.installment_state(v_inst.salon_id) where installment_id = v_inst.id;
  if (a.payload ->> 'amount_paisa')::bigint > coalesce(v_rem, 0) then
    raise exception using errcode = '23514', message = format('the write-off exceeds the remaining balance (%s paisa)', v_rem);
  end if;

  perform app.set_purpose('receivable write-off: ' || a.reason);
  insert into public.receivable_writeoff
    (client_id, number, salon_id, installment_id, amount_paisa, reason, approved_by)
  values (p_client_id, app.next_doc_number('WO'), v_inst.salon_id, v_inst.id,
          (a.payload ->> 'amount_paisa')::bigint, a.reason, a.checker_id)
  returning * into v;
  insert into public.receivable_writeoff_link (writeoff_id, approval_id, maker_id) values (v.id, a.id, a.maker_id);
  return v;
end $$;

-- The approval behind a posted write-off (H-12: who made it, who checked it).
create table public.receivable_writeoff_link (
  writeoff_id uuid primary key references public.receivable_writeoff (id),
  approval_id uuid not null unique references control.approval_request (id),
  maker_id    uuid not null references public.user_profile (id),
  created_at  timestamptz not null default now()
);
comment on table public.receivable_writeoff_link is
  'Append-only. Links a posted write-off to its approval request and its maker.';
alter table public.receivable_writeoff_link enable row level security;
alter table public.receivable_writeoff_link force row level security;
create policy receivable_writeoff_link_select on public.receivable_writeoff_link for select to authenticated
  using ((select app.is_office()));
create trigger append_only before update or delete on public.receivable_writeoff_link
  for each row execute function control.forbid_mutation();
create trigger no_truncate before truncate on public.receivable_writeoff_link
  for each statement execute function control.forbid_mutation();
create trigger audit after insert or update or delete on public.receivable_writeoff_link
  for each row execute function control.audit_row();
revoke all on public.receivable_writeoff_link from public, anon, authenticated, service_role;
grant select on public.receivable_writeoff_link to authenticated, service_role;

-- The immediate owner-only path is closed. The function keeps its signature so
-- an old client gets a clear refusal instead of a silent change.
create or replace function app.owner_writeoff_receivable(
  p_client_id uuid, p_installment_id uuid, p_amount_paisa bigint, p_reason text)
returns public.receivable_writeoff
language plpgsql security definer set search_path = '' as $$
begin
  perform app.raise_denied('a write-off needs a checker: request it with app.office_request_writeoff, '
                           'have another office user approve it, then post it with app.office_post_writeoff');
end $$;

-- ---------------------------------------------------------------------------
-- 4. request_approval: a write-off is checked by an owner OR a manager
-- ---------------------------------------------------------------------------
create or replace function app.request_approval(
  p_client_id uuid, p_kind public.approval_kind, p_subject_type text, p_subject_id uuid,
  p_payload jsonb, p_reason text, p_checker_role public.app_role default 'manager')
returns control.approval_request
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v      control.approval_request;
  v_checker public.app_role := p_checker_role;
begin
  select * into v from control.approval_request where client_id = p_client_id;
  if v.id is not null then
    if v.maker_id = auth.uid() then return v; end if;        -- idempotent replay
    raise exception using errcode = '23505', message = 'client_id already used';
  end if;
  if v_role = 'rep' and p_kind not in ('discount', 'return_accept', 'payment_reversal') then
    perform app.raise_denied('reps may only request discounts, return acceptance or payment reversals');
  end if;
  if v_role <> 'rep' and p_kind = 'write_off' then
    -- doc 06 §2, doc 13 §9: a write-off takes an active owner or manager as checker.
    v_checker := 'manager';
  end if;
  if v_checker not in ('manager', 'owner') then v_checker := 'manager'; end if;
  perform app.set_purpose('approval requested: ' || p_kind::text);
  insert into control.approval_request
    (client_id, kind, subject_type, subject_id, payload, maker_id, checker_role_required, reason)
  values
    (p_client_id, p_kind, p_subject_type, p_subject_id, coalesce(p_payload, '{}'::jsonb),
     auth.uid(), v_checker, p_reason)
  returning * into v;
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- 5. post_adjustment through the gate
-- ---------------------------------------------------------------------------
create or replace function app.post_adjustment(p_client_id uuid, p_approval_id uuid)
returns public.stock_movement
language plpgsql security definer set search_path = '' as $$
declare
  v       public.stock_movement;
  a       control.approval_request;
  v_sku   public.sku;
  v_delta bigint;
  v_cfg   jsonb;
  v_owner boolean;
begin
  perform app.assert_office();
  select * into v from public.stock_movement where client_id = p_client_id;
  if v.id is not null then
    if v.approval_id = p_approval_id then return v; end if;                 -- replay
    raise exception using errcode = '23505', message = 'client_id already used';
  end if;
  select * into a from control.approval_request where id = p_approval_id;
  if a.id is null or a.kind <> 'adjustment' or a.subject_type <> 'stock_location' then
    perform app.raise_denied('an approved stock adjustment request is required');
  end if;
  if coalesce(jsonb_typeof(a.payload -> 'qty_delta'), '') <> 'number' or coalesce(a.payload ->> 'sku_id', '') !~ '^[0-9a-fA-F-]{36}$' then
    raise exception using errcode = '22023', message = 'adjustment payload needs sku_id and qty_delta';
  end if;
  v_delta := (a.payload ->> 'qty_delta')::bigint;
  select * into v_sku from public.sku where id = (a.payload ->> 'sku_id')::uuid;
  if v_sku.id is null or coalesce(v_delta, 0) = 0 or abs(v_delta) > 100000 then
    raise exception using errcode = '22023', message = 'invalid adjustment payload';
  end if;
  if not exists (select 1 from public.stock_location where id = a.subject_id) then
    raise exception using errcode = '22023', message = 'unknown location';
  end if;
  -- Approved, single use, checker not the actor, checker still active: the gate.
  a := app.use_approval(p_approval_id, 'adjustment', 'adjustment', null, false);
  -- doc 13 §9: owner above the threshold (units or value at list price). A
  -- missing or malformed threshold routes to the owner.
  select c.value into v_cfg from public.app_config c where c.key = 'approval.stock_adjustment.owner_above';
  v_owner := true;
  if jsonb_typeof(v_cfg -> 'units') = 'number' and jsonb_typeof(v_cfg -> 'paisa') = 'number'
     and v_sku.list_price_paisa is not null then
    v_owner := abs(v_delta) > (v_cfg ->> 'units')::numeric
            or abs(v_delta) * v_sku.list_price_paisa > (v_cfg ->> 'paisa')::numeric;
  end if;
  if v_owner and not exists (select 1 from public.user_profile u
                             where u.id = a.checker_id and u.role = 'owner' and u.status = 'active') then
    perform app.raise_denied('this adjustment needs the owner''s approval');
  end if;
  perform app.set_purpose('stock adjustment posted: ' || a.reason);
  insert into public.stock_movement (client_id, sku_id, qty, from_location_id, to_location_id, kind,
                                     source_type, source_id, approval_id, reason, actor_id)
  values (p_client_id, v_sku.id, abs(v_delta)::integer,
          case when v_delta < 0 then a.subject_id end,
          case when v_delta > 0 then a.subject_id end,
          'adjustment', 'approval_request', a.id, a.id, left(a.reason, 300), auth.uid())
  returning * into v;
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- Grants (same surface as before; the gate itself is internal)
-- ---------------------------------------------------------------------------
revoke all on function app.office_request_writeoff(uuid, uuid, bigint, text)
  from public, anon, authenticated, service_role;
revoke all on function app.office_post_writeoff(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function app.request_approval(uuid, public.approval_kind, text, uuid, jsonb, text, public.app_role)
  from public, anon, authenticated, service_role;
revoke all on function app.post_adjustment(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.owner_writeoff_receivable(uuid, uuid, bigint, text)
  from public, anon, authenticated, service_role;
grant execute on function app.office_request_writeoff(uuid, uuid, bigint, text) to authenticated;
grant execute on function app.office_post_writeoff(uuid, uuid) to authenticated;
grant execute on function app.request_approval(uuid, public.approval_kind, text, uuid, jsonb, text, public.app_role) to authenticated;