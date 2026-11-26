-- =============================================================================
-- Salon catalogue low-stock qualitative indicator (INV-12 / SEC-14 compliant).
-- 
-- The salon portal sees availability ("in_stock") and a qualitative low-stock
-- indicator ("is_low_stock"), but NEVER exact warehouse unit counts or reorder points.
--
-- is_low_stock is true when:
--   1. The item is in_stock (active warehouse on-hand > 0)
--   2. AND warehouse on-hand is <= the SKU's configured reorder_point (or default 5)
--
-- Forward-only. No table, column, policy or index changes; one function.
-- =============================================================================

drop function app.salon_catalogue();

create function app.salon_catalogue()
returns table (product_id uuid, brand_label text, product_name text, description text, image_path text,
               group_name text, sku_id uuid, code text, variant text, unit text, size_value numeric,
               price_paisa bigint, own_price boolean, in_stock boolean, is_low_stock boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_salon uuid := app.assert_salon_member();
begin
  return query
  select p.id, p.brand_label, p.name, p.description, p.image_path, g.name, k.id, k.code, k.variant, k.unit, k.size_value,
         coalesce(x.price, k.list_price_paisa), x.price is not null,
         exists (select 1 from public.stock_location l
                 where l.kind = 'warehouse' and l.active
                   and app.on_hand(l.id, k.id) > 0) as in_stock,
         exists (select 1 from public.stock_location l
                 left join public.reorder_rule r on r.sku_id = k.id
                 where l.kind = 'warehouse' and l.active
                   and app.on_hand(l.id, k.id) > 0
                   and app.on_hand(l.id, k.id) <= coalesce(r.reorder_point, 5)) as is_low_stock
  from public.sku k
  join public.product p on p.id = k.product_id
  join public.product_group g on g.id = p.product_group_id
  cross join lateral (select app.salon_price(v_salon, k.id) as price) x
  where k.active and p.active and k.list_price_paisa is not null
  order by p.name, k.code, k.id
  limit 1000;
end $$;

revoke all on function app.salon_catalogue() from public, anon, authenticated, service_role;
grant execute on function app.salon_catalogue() to authenticated;

comment on function app.salon_catalogue() is
  'INV-12 (MJ ruling 3, 2026-11-20). The salon catalogue with its own price, else list price, availability boolean and qualitative is_low_stock indicator. No exact warehouse quantity, location or movement is ever exposed.';
