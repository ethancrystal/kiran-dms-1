-- ============================================================================
-- Migration: 20261128120000_rep_create_order.sql
-- Slice M4: Direct Field Order Intake for Salaried Reps
-- ============================================================================
-- Allows authenticated reps to create cash orders directly for approved salons
-- within their assigned territory on an open rep day.
-- Security: SECURITY DEFINER, search_path = '', client_id idempotency,
-- territory validation (app.rep_can_reach_salon), approval check (app.assert_salon_approved).

create or replace function app.rep_create_order(
  p_client_id uuid,
  p_salon_id uuid,
  p_lines jsonb,
  p_plan public.plan_code default 'CASH',
  p_visit_id uuid default null
) returns public.sales_order
language plpgsql security definer set search_path = '' as $$
declare
  v_role   public.app_role := app.assert_actor_ready();
  v_rep_id uuid := auth.uid();
  v_day_id uuid;
  o        public.sales_order;
begin
  if v_role <> 'rep' then
    perform app.raise_denied('only reps place field orders');
  end if;

  if p_client_id is null then
    raise exception using errcode = '22023', message = 'an order needs a client_id (idempotency key, H-08)';
  end if;

  select * into o from public.sales_order where client_id = p_client_id;
  if o.id is not null then
    if o.created_by = v_rep_id and o.salon_id = p_salon_id then
      return o; -- replay
    end if;
    raise exception using errcode = '23505', message = 'client_id already used with different content';
  end if;

  v_day_id := app.my_open_day_id();
  if v_day_id is null then
    perform app.raise_denied('reps must check in to an active day before creating orders');
  end if;

  if not app.rep_can_reach_salon(p_salon_id) then
    perform app.raise_denied('reps can only create orders for salons in their assigned territory');
  end if;

  perform app.assert_salon_approved(p_salon_id);

  return app.build_order(
    p_client_id => p_client_id,
    p_salon_id => p_salon_id,
    p_plan => coalesce(p_plan, 'CASH'::public.plan_code),
    p_delivery_mode => 'bag_now'::public.delivery_mode,
    p_lines => p_lines,
    p_channel => 'rep_visit'::public.order_channel,
    p_rep_id => v_rep_id,
    p_rep_day_id => v_day_id,
    p_visit_id => p_visit_id,
    p_assigned_rep_id => null,
    p_intake_card_id => null,
    p_created_at_client => null
  );
end $$;

revoke execute on function app.rep_create_order(uuid, uuid, jsonb, public.plan_code, uuid) from public, anon, authenticated, service_role;
grant execute on function app.rep_create_order(uuid, uuid, jsonb, public.plan_code, uuid) to authenticated;
