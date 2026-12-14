-- P1-48. Salon order read: a handed-over manifest means in transit while the order is still confirmed.
-- app.office_handover_dispatch_manifest sets the manifest to in_transit and does not change
-- sales_order.status. This read derives the flag. It does not add an order_status value, does not
-- change delivery_mode, and does not touch app.office_deliver or app.evaluate_order.
-- The flag is true only for this salon's own confirmed order on a manifest whose status is in_transit.
-- A partial delivery stays partially_delivered. Delivered and closed orders are not in transit.

drop function app.salon_my_orders();

create function app.salon_my_orders()
returns table (order_id uuid, created_at timestamptz, status public.order_status, plan public.plan_code,
               subtotal_paisa bigint, discount_paisa bigint, total_paisa bigint, from_request boolean, lines jsonb,
               waiting_on text, in_transit boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_salon uuid := app.assert_salon_member();
begin
  return query
  select o.id, o.created_at, o.status, o.plan, o.subtotal_paisa, o.discount_paisa, o.total_paisa,
         o.source_channel = 'salon_portal',
         coalesce((select jsonb_agg(jsonb_build_object('line_no', l.line_no, 'code', k.code, 'product_name', p.name,
                                                       'variant', k.variant, 'qty', l.qty,
                                                       'unit_price_paisa', l.unit_price_paisa,
                                                       'line_total_paisa', l.line_total_paisa) order by l.line_no)
                   from public.sales_order_line l
                   join public.sku k on k.id = l.sku_id
                   join public.product p on p.id = k.product_id
                   where l.order_id = o.id), '[]'::jsonb),
         case when o.status <> 'draft' then null
              when o.hold_discount is not null then 'price_approval'
              when o.hold_credit is not null then 'credit_check'
              else 'office_check' end,
         o.status = 'confirmed'
         and exists (
           select 1
           from public.dispatch_manifest_order dmo
           join public.dispatch_manifest dm on dm.id = dmo.manifest_id
           where dmo.order_id = o.id
             and dm.status = 'in_transit'
         )
  from public.sales_order o
  where o.salon_id = v_salon
  order by o.created_at desc, o.id
  limit 50;
end $$;

revoke all on function app.salon_my_orders() from public, anon, authenticated, service_role;
grant execute on function app.salon_my_orders() to authenticated;

comment on function app.salon_my_orders() is
  'AUTH-10. The caller salon''s own orders. in_transit is true only while the order is confirmed and is on a manifest whose status is in_transit. No other salon, and no pay or classified data.';