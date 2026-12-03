-- ============================================================================
-- Migration: 20261203090000_disambiguate_office_order_builder.sql
-- Repair: explicit creator argument after app.build_order gained its creator-aware overload.
-- ============================================================================
-- The previous app.build_order signature is still present alongside the newer
-- signature whose final p_created_by argument has a default. A 12-argument
-- positional call from app.office_create_order can therefore resolve
-- ambiguously on a fresh database. Pass the final UUID argument explicitly.
--
-- This preserves the existing office order policy, idempotency checks, request
-- version check, assigned-rep validation, security-definer boundary and grants.
-- The creator value remains NULL so app.build_order uses auth.uid(), exactly as
-- it did before the overload was introduced.

create or replace function app.office_create_order(
  p_client_id uuid, p_salon_id uuid, p_plan public.plan_code, p_lines jsonb,
  p_assigned_rep_id uuid default null, p_intake_card_id uuid default null, p_card_version integer default null
)
returns public.sales_order
language plpgsql security definer set search_path = '' as $$
declare
  v_role    public.app_role := app.assert_office();
  o         public.sales_order;
  v_area    uuid;
  v_direct  uuid;
  k         public.order_intake_card;
  v_lines   jsonb := p_lines;
  v_channel public.order_channel := 'office';
begin
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'an order needs a client_id (idempotency key, H-08)';
  end if;
  select * into o from public.sales_order where client_id = p_client_id;
  if o.id is not null then
    if o.created_by = auth.uid() and o.salon_id = p_salon_id and o.plan = p_plan
       and o.intake_card_id is not distinct from p_intake_card_id then
      return o;                                                                -- replay
    end if;
    raise exception using errcode = '23505', message = 'client_id already used with different content';
  end if;
  if p_card_version is not null and p_intake_card_id is null then
    raise exception using errcode = '22023', message = 'a request version needs the request';
  end if;
  if p_intake_card_id is not null then
    select * into k from public.order_intake_card c where c.id = p_intake_card_id for update;   -- one close per card
    if k.id is null then raise exception using errcode = '22023', message = 'unknown order card'; end if;
    if k.salon_id is distinct from p_salon_id then
      raise exception using errcode = '22023', message = 'the order card is for another salon';
    end if;
    -- A concurrent call with this client_id may have converted the card while this one waited on the
    -- lock: check the replay again now that its order is visible, before the already-closed test.
    select * into o from public.sales_order where client_id = p_client_id;
    if o.id is not null then
      if o.created_by = auth.uid() and o.salon_id = p_salon_id and o.plan = p_plan
         and o.intake_card_id is not distinct from p_intake_card_id then
        return o;                                                              -- replay
      end if;
      raise exception using errcode = '23505', message = 'client_id already used with different content';
    end if;
    if exists (select 1 from public.order_intake_card_close x where x.card_id = k.id) then
      raise exception using errcode = '55000', message = 'this order card is already closed';
    end if;
    if p_card_version is not null and app.card_version(k.id) <> p_card_version then
      raise exception using errcode = '55000', message = 'this request changed after you opened it: reload and check it again';
    end if;
    if v_lines is null then v_lines := app.card_order_lines(k.id, app.card_version(k.id)); end if;
    if k.submitter_kind = 'salon' then v_channel := 'salon_portal'; end if;
  end if;
  select s.area_id into v_area from public.salon s where s.id = p_salon_id;
  if not found then raise exception using errcode = '22023', message = 'unknown salon'; end if;
  v_direct := app.salon_direct_rep(p_salon_id);
  if p_assigned_rep_id is not null and v_direct is not null and p_assigned_rep_id <> v_direct then
    raise exception using errcode = '22023', message = 'this salon is assigned to another rep (D-36)';
  end if;
  if p_assigned_rep_id is not null and not (
       exists (select 1 from public.user_profile u
                where u.id = p_assigned_rep_id and u.role = 'rep' and u.status = 'active')
       and app.rep_holds_salon(p_assigned_rep_id, p_salon_id)) then
    raise exception using errcode = '22023',
      message = 'the assigned rep must be an active rep who covers this salon''s territory';
  end if;

  -- Explicit NULL::uuid selects the creator-aware 13-argument overload.
  -- app.build_order coalesces this NULL to auth.uid(), preserving created_by.
  o := app.build_order(p_client_id, p_salon_id, p_plan,
                       case when p_assigned_rep_id is null then 'warehouse' else 'bag_now' end::public.delivery_mode,
                       v_lines, v_channel, null, null, null, p_assigned_rep_id, p_intake_card_id, null, null::uuid);
  if p_intake_card_id is not null then
    perform app.set_purpose(case when v_channel = 'salon_portal' then 'salon request converted' else 'order card converted' end);
    insert into public.order_intake_card_close (card_id, outcome, order_id, closed_by)
    values (p_intake_card_id, 'converted', o.id, auth.uid());
  end if;
  return o;
end $$;

-- CREATE OR REPLACE retains the existing function owner and EXECUTE grants.
