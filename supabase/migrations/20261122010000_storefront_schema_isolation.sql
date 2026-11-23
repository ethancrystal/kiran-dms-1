-- =============================================================================
-- B-62: Dedicated storefront schema isolation (D-52, Plan A)
-- Moves the two anonymous public catalogue reads into `storefront` schema and
-- revokes `usage on schema app from anon`, so unauthenticated visitors have
-- zero access to `app.*` RPCs or internal helpers.
-- =============================================================================

create schema if not exists storefront;

create function storefront.catalogue()
returns table (
  category_id uuid,
  category_slug text,
  category_name text,
  category_meta_title text,
  category_meta_description text,
  product_id uuid,
  product_slug text,
  product_name text,
  brand_label text,
  meta_title text,
  meta_description text,
  image_path text,
  lowest_default_price_paisa bigint
)
language sql stable security definer set search_path = '' as $$
  select g.id, c.slug, g.name, c.meta_title, c.meta_description,
         p.id, sp.slug, p.name, p.brand_label, sp.meta_title, sp.meta_description, sp.image_path,
         min(k.list_price_paisa)
  from public.storefront_category c
  join public.product_group g on g.id = c.product_group_id and g.active
  join public.product p on p.product_group_id = g.id and p.active
  join public.storefront_product sp on sp.product_id = p.id and sp.published
  join public.storefront_sku ss on ss.published
  join public.sku k on k.id = ss.sku_id and k.product_id = p.id and k.active and k.list_price_paisa is not null
  where c.published
  group by g.id, c.slug, g.name, c.meta_title, c.meta_description,
           p.id, sp.slug, p.name, p.brand_label, sp.meta_title, sp.meta_description, sp.image_path
  order by g.name, p.name
$$;

create function storefront.product(p_slug text)
returns table (
  product_id uuid,
  slug text,
  name text,
  brand_label text,
  meta_title text,
  meta_description text,
  body text,
  how_to_use text,
  image_path text,
  sku_id uuid,
  code text,
  variant text,
  unit text,
  size_value numeric,
  default_price_paisa bigint,
  available boolean
)
language sql stable security definer set search_path = '' as $$
  select p.id, sp.slug, p.name, p.brand_label, sp.meta_title, sp.meta_description, sp.body, sp.how_to_use,
         sp.image_path, k.id, k.code, k.variant, k.unit, k.size_value, k.list_price_paisa,
         app.storefront_shade_available(k.id)
  from public.storefront_product sp
  join public.product p on p.id = sp.product_id and p.active
  join public.product_group g on g.id = p.product_group_id and g.active
  join public.storefront_category c on c.product_group_id = g.id and c.published
  join public.storefront_sku ss on ss.published
  join public.sku k on k.id = ss.sku_id and k.product_id = p.id and k.active and k.list_price_paisa is not null
  where sp.published and sp.slug = btrim(p_slug)
  order by k.code
$$;

comment on function storefront.catalogue() is
  'B-62, D-52. Anon-safe public catalogue read from published storefront pages only. No private fields.';
comment on function storefront.product(text) is
  'B-62, D-52. Anon-safe public product read by slug with binary availability only.';

revoke all on schema storefront from public, anon, authenticated, service_role;
grant usage on schema storefront to anon, authenticated;

revoke all on function storefront.catalogue(), storefront.product(text)
  from public, anon, authenticated, service_role;
grant execute on function storefront.catalogue(), storefront.product(text)
  to anon, authenticated;

-- Retire old app.* visitor reads and lock down schema app from anon completely.
revoke all on function app.storefront_catalogue(), app.storefront_product(text)
  from public, anon, authenticated, service_role;
drop function app.storefront_catalogue();
drop function app.storefront_product(text);

revoke usage on schema app from anon;
