-- -----------------------------------------------------------------------------
-- 20261205194500_restore_active_product_order_guard.sql
-- Restore active parent-product validation in the canonical order builder.
-- -----------------------------------------------------------------------------
-- The canonical SKU and product catalogue is shared across order channels. An
-- active SKU is not orderable when its parent product has been deactivated.
-- Keep the 12-argument internal builder, its existing auth/idempotency/discount/
-- credit/audit behavior, and its existing execution boundary unchanged.

create or replace function app.build_order(
  p_client_id uuid,
  p_salon_id uuid,
  p_plan public.plan_code,
  p_delivery_mode public.delivery_mode,
  p_lines jsonb,
  p_channel public.order_channel,
  p_rep_id uuid default null,
  p_rep_day_id uuid default null,
  p_visit_id uuid default null,
  p_assigned_rep_id uuid default null,
  p_intake_card_id uuid default null,
  p_created_at_client timestamptz default null
)
returns public.sales_order
language plpgsql security definer set search_path = '' as $$
declare
  v_id    uuid := gen_random_uuid();
  v_sub   bigint;
  v_disc  bigint;
  v_n     integer;
  v_cnt   integer;
  v_thr   jsonb;
  v_owner boolean;
  v_stale text;
  v_created_by uuid := coalesce(nullif(current_setting('app.order_token_creator_id', true), '')::uuid, auth.uid());
  v_by_owner boolean := (app.user_role() = 'owner') or exists (
    select 1 from public.user_profile up where up.id = v_created_by and up.role = 'owner' and up.status = 'active'
  );
  a       control.approval_request;
begin
  perform app.assert_salon_approved(p_salon_id);
  if p_plan is null or p_delivery_mode is null then
    raise exception using errcode = '22023', message = 'a plan and a delivery mode are required';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 50 then
    raise exception using errcode = '22023', message = 'an order has 1 to 50 lines';
  end if;
  select k.code into v_stale
  from jsonb_array_elements(p_lines) e(val)
  join public.sku k on k.id = (e.val ->> 'sku_id')::uuid
  where (e.val ->> 'unit_price_paisa') is null and k.list_price_paisa is not null
    and app.salon_price(p_salon_id, k.id) > k.list_price_paisa
  limit 1;
  if v_stale is not null then
    raise exception using errcode = '22023',
      message = format('this salon''s price for %s is above its list price: correct the salon price first', v_stale);
  end if;
  with x as (
    select e.ord, k.id as sku_id, (e.val ->> 'qty')::integer as qty, k.list_price_paisa as list_price,
           coalesce((e.val ->> 'unit_price_paisa')::bigint, app.salon_price(p_salon_id, k.id), k.list_price_paisa) as unit_price
    from jsonb_array_elements(p_lines) with ordinality as e(val, ord)
    left join public.sku k on k.id = (e.val ->> 'sku_id')::uuid)
  select count(*),
         count(distinct sku_id),
         coalesce(sum(qty * list_price), 0),
         coalesce(sum(qty * (list_price - unit_price)), 0)
  into v_n, v_cnt, v_sub, v_disc
  from x;
  if exists (
    select 1
    from jsonb_array_elements(p_lines) e(val)
    left join public.sku k on k.id = (e.val ->> 'sku_id')::uuid
    left join public.product pr on pr.id = k.product_id
    where k.id is null or pr.id is null or not pr.active or not k.active or k.list_price_paisa is null
          or (e.val ->> 'qty') is null or (e.val ->> 'qty')::integer not between 1 and 10000
          or coalesce((e.val ->> 'unit_price_paisa')::bigint, app.salon_price(p_salon_id, k.id), k.list_price_paisa)
             not between 1 and k.list_price_paisa) then
    raise exception using errcode = '22023',
      message = 'every line needs an active, priced SKU, a quantity of 1 to 10000 and a unit price above 0 and at most the list price';
  end if;
  if v_n <> v_cnt then
    raise exception using errcode = '22023', message = 'a SKU appears once in an order';
  end if;
  perform app.set_purpose('order taken');
  if v_disc > 0 and not v_by_owner then
    v_thr :=(select c.value from public.app_config c where c.key = 'approval.discount.owner_above');
    v_owner := v_thr is null or jsonb_typeof(v_thr -> 'pct') <> 'number' or jsonb_typeof(v_thr -> 'paisa') <> 'number'
               or v_disc * 100 > v_sub * (v_thr ->> 'pct')::numeric or v_disc > (v_thr ->> 'paisa')::numeric;
    a := app.request_approval(gen_random_uuid(), 'discount', 'sales_order', v_id,
                              jsonb_build_object('salon_id', p_salon_id, 'subtotal_paisa', v_sub, 'discount_paisa', v_disc,
                                                 'total_paisa', v_sub - v_disc),
                              'discount below list price (CTL-07)',
                              case when v_owner then 'owner' else 'manager' end::public.app_role);
  end if;
  insert into public.sales_order (id, client_id, salon_id, rep_id, rep_day_id, visit_id, plan, delivery_mode,
                                  subtotal_paisa, discount_paisa, total_paisa, discount_approval_id, created_at_client,
                                  source_channel, created_by, assigned_rep_id, intake_card_id, discount_by_owner)
  values (v_id, p_client_id, p_salon_id, p_rep_id, p_rep_day_id, p_visit_id, p_plan, p_delivery_mode,
          v_sub, v_disc, v_sub - v_disc, a.id, p_created_at_client,
          p_channel, v_created_by, p_assigned_rep_id, p_intake_card_id, v_disc > 0 and v_by_owner);
  insert into public.sales_order_line (order_id, line_no, sku_id, qty, list_price_paisa, unit_price_paisa, line_total_paisa)
  select v_id, x.ord::integer, x.sku_id, x.qty, x.list_price, x.unit_price, x.qty * x.unit_price
  from (
    select e.ord, k.id as sku_id, (e.val ->> 'qty')::integer as qty, k.list_price_paisa as list_price,
           coalesce((e.val ->> 'unit_price_paisa')::bigint, app.salon_price(p_salon_id, k.id), k.list_price_paisa) as unit_price
    from jsonb_array_elements(p_lines) with ordinality as e(val, ord)
    join public.sku k on k.id = (e.val ->> 'sku_id')::uuid) x;
  return app.evaluate_order(v_id);
end $$;

-- Preserve the internal-only execution boundary established by the prior migration.
revoke all on function app.build_order(uuid, uuid, public.plan_code, public.delivery_mode, jsonb, public.order_channel, uuid, uuid, uuid, uuid, uuid, timestamptz)
  from public, anon, authenticated;
