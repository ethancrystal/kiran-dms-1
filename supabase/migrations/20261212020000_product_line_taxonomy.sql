-- =============================================================================
-- Confirmed catalogue taxonomy (MJ, 2026-12-11): Brand → Category → Product Line
-- → Product → Variant.
--
--   * A product line belongs to exactly one product group (the category).
--   * Kits are a FORMAT (is_kit), not a category. System Kits and Speciality Kits
--     are lines under Keratin Treatment Systems; the Mocheqi Musk Rebonding Kit is
--     a kit under Colour & Treatment / Treatment & Rebonding.
--   * Anti-Frizz Serums live under Home Care, brand Lunex (never Mocheqi Musk).
--   * The four top-level categories: Keratin Treatment Systems, Home Care, Hair
--     Wax, Colour & Treatment. Nine product lines total.
--
-- Forward-only. Applies the taxonomy to the live catalogue (27 products / 31 SKUs)
-- without creating duplicate category, brand or product records, and updates the
-- catalogue RPCs to expose line, is_kit and treatment_step.
-- =============================================================================

-- ---------------------------------------------------------------- product_line --
create table public.product_line (
  id               uuid primary key default gen_random_uuid(),
  product_group_id uuid not null references public.product_group(id) on delete restrict,
  name             text not null check (char_length(btrim(name)) between 2 and 60),
  active           boolean not null default true,
  created_by       uuid not null references public.user_profile(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (product_group_id, name)
);

alter table public.product_line enable row level security;
alter table public.product_line force  row level security;

create policy product_line_select on public.product_line for select to authenticated
  using ((select app.is_office()) or (active and (select app.self_ok())));

revoke all on public.product_line from public, anon, authenticated, service_role;
grant select on public.product_line to authenticated, service_role;

-- ------------------------------------------------------------- product columns --
alter table public.product
  add column if not exists line_id uuid references public.product_line(id) on delete restrict,
  add column if not exists is_kit boolean not null default false,
  add column if not exists treatment_step smallint check (treatment_step between 1 and 3);

-- ------------------------------------------------------------------ groups ----
-- The four top-level categories. "Kits" is a format, not a category: its six
-- products move under Keratin Treatment Systems and the group is retired.
update public.product_group set name = 'Keratin Treatment Systems' where name = 'Lunex Keratin System';
update public.product_group set name = 'Home Care'                 where name = 'Lunex Home Care';
update public.product_group set name = 'Colour & Treatment'        where name = 'Mocheqi Musk';
update public.product_group set name = 'Hair Wax'                  where name = 'Rica Wax';

-- The six kit products are a format, not a category: move them to the keratin
-- category and retire the now-empty "Kits" group.
update public.product p
   set product_group_id = g.id
  from public.product_group g
 where g.name = 'Keratin Treatment Systems'
   and p.product_group_id = (select id from public.product_group where name = 'Kits');

update public.product_group set active = false where name = 'Kits';

-- The legacy "Lunex Professional Kits" aggregate (its KH-* SKUs are inactive) is a
-- kit, not a category: move it under Speciality Kits and retire the leftover
-- "Kits • Best Value" group. No records are deleted; the KH-* SKUs stay as they are.
update public.product p
   set product_group_id = g.id
  from public.product_group g
 where g.name = 'Keratin Treatment Systems'
   and p.name = 'Lunex Professional Kits';

-- ... and give it its line / kit flag (its KH-* SKUs are inactive, so the SKU map
-- above does not cover it).
update public.product p
   set line_id = l.id, is_kit = true
  from public.product_line l
 where l.name = 'Speciality Kits'
   and l.product_group_id = (select id from public.product_group where name = 'Keratin Treatment Systems')
   and p.name = 'Lunex Professional Kits';

update public.product_group set active = false where name = 'Kits • Best Value';

-- The two Anti-Frizz Serums are a Home Care line with brand Lunex (never Mocheqi Musk).
update public.product p
   set product_group_id = h.id,
       brand_label = 'Lunex'
  from public.product_group h
 where h.name = 'Home Care'
   and p.id in (
     select k.product_id from public.sku k
      where k.code in ('LNX-SERUM-OIL-60', 'LNX-SERUM-WATER-150')
   );

-- ------------------------------------------------------------------ lines --
-- Nine lines across the four categories. The seed actor owns them, matching the
-- catalogue seed's actor (20261201010000).
insert into public.product_line (id, product_group_id, name, active, created_by)
values
  ('11111111-1111-4111-8111-111111111111', (select id from public.product_group where name = 'Keratin Treatment Systems'), '3-Step System',        true, '00000000-0000-0000-0000-000000000001'),
  ('22222222-2222-4222-8222-222222222222', (select id from public.product_group where name = 'Keratin Treatment Systems'), 'System Kits',         true, '00000000-0000-0000-0000-000000000001'),
  ('33333333-3333-4333-8333-333333333333', (select id from public.product_group where name = 'Keratin Treatment Systems'), 'Speciality Kits',     true, '00000000-0000-0000-0000-000000000001'),
  ('44444444-4444-4444-8444-444444444444', (select id from public.product_group where name = 'Home Care'),                 'Home Care',           true, '00000000-0000-0000-0000-000000000001'),
  ('55555555-5555-4555-8555-555555555555', (select id from public.product_group where name = 'Home Care'),                 'Anti-Frizz Serums',   true, '00000000-0000-0000-0000-000000000001'),
  ('66666666-6666-4666-8666-666666666666', (select id from public.product_group where name = 'Hair Wax'),                  'Wax',                 true, '00000000-0000-0000-0000-000000000001'),
  ('77777777-7777-4777-8777-777777777777', (select id from public.product_group where name = 'Colour & Treatment'),       'Colour & Developer',  true, '00000000-0000-0000-0000-000000000001'),
  ('88888888-8888-4888-8888-888888888888', (select id from public.product_group where name = 'Colour & Treatment'),       'Shampoo & Conditioner', true, '00000000-0000-0000-0000-000000000001'),
  ('99999999-9999-4999-8999-999999999999', (select id from public.product_group where name = 'Colour & Treatment'),       'Treatment & Rebonding', true, '00000000-0000-0000-0000-000000000001')
on conflict (product_group_id, name) do nothing;

-- ------------------------------------------- assign every product a line ----
-- Keyed on SKU code (unique). A product carrying any of these codes gets the
-- line / kit / step flags; multi-variant products (Step 1, Step 3) share one row.
with map(sku_code, line_name, is_kit, treatment_step) as (
  values
    ('LNX-SYS-BOTOX-S1',   '3-Step System',           false, 1::smallint),
    ('LNX-SYS-STRONG-S1',  '3-Step System',           false, 1::smallint),
    ('LNX-SYS-ZERO-S1',    '3-Step System',           false, 1::smallint),
    ('LNX-SYS-BOTOX-S2',   '3-Step System',           false, 2::smallint),
    ('LNX-SYS-STRONG-S2',  '3-Step System',           false, 2::smallint),
    ('LNX-SYS-ZERO-S2',    '3-Step System',           false, 2::smallint),
    ('LNX-SYS-BOTOX-S3',   '3-Step System',           false, 3::smallint),
    ('LNX-SYS-STRONG-S3',  '3-Step System',           false, 3::smallint),
    ('LNX-SYS-ZERO-S3',    '3-Step System',           false, 3::smallint),
    ('LNX-KIT-BOTOX-1000',     'System Kits',          true,  null),
    ('LNX-KIT-STRONG-1000',    'System Kits',          true,  null),
    ('LNX-KIT-ZERO-1000',      'System Kits',          true,  null),
    ('LNX-KIT-COCANUT-1000',   'Speciality Kits',       true,  null),
    ('LNX-KIT-NANOPLASTIA-1000','Speciality Kits',      true,  null),
    ('LNX-KIT-STRAIGHT-1000',  'Speciality Kits',       true,  null),
    ('LNX-HC-REFILL-100',      'Home Care',             false, null),
    ('LNX-HC-ANTIFREEZE-50',   'Home Care',             false, null),
    ('LNX-HC-MASK-500',        'Home Care',             false, null),
    ('LNX-HC-CND-300',         'Home Care',             false, null),
    ('LNX-HC-SHP-300',         'Home Care',             false, null),
    ('LNX-SERUM-OIL-60',       'Anti-Frizz Serums',     false, null),
    ('LNX-SERUM-WATER-150',    'Anti-Frizz Serums',     false, null),
    ('MSK-BLONDER-600',        'Colour & Developer',    false, null),
    ('MSK-COLOUR-100',         'Colour & Developer',    false, null),
    ('MSK-DEV-1000',           'Colour & Developer',    false, null),
    ('MSK-CND-318',            'Shampoo & Conditioner', false, null),
    ('MSK-SHP-DRY-318',        'Shampoo & Conditioner', false, null),
    ('MSK-REBOND-1000',        'Treatment & Rebonding', true,  null),
    ('MSK-MASK-500',           'Treatment & Rebonding', false, null),
    ('RICA-WAX-800',           'Wax',                   false, null),
    ('RICA-FACE-1000',         'Wax',                   false, null)
),
upd as (
  select p.id as pid, p.product_group_id, m.line_name, m.is_kit, m.treatment_step
  from map m
  join public.sku k on k.code = m.sku_code and k.active
  join public.product p on p.id = k.product_id
)
update public.product p
   set line_id = l.id,
       is_kit = u.is_kit,
       treatment_step = u.treatment_step
  from upd u
  join public.product_line l
    on l.name = u.line_name
   and l.product_group_id = u.product_group_id
 where p.id = u.pid;

-- --------------------------------------------------------------- RPC changes --
-- office_catalogue: expose line, is_kit, treatment_step (and the line on each SKU).
drop function if exists app.office_catalogue();
create function app.office_catalogue()
returns table (product_id uuid, product_group_id uuid, group_name text, brand_label text, name text,
               description text, image_path text, active boolean, line_name text, is_kit boolean,
               treatment_step smallint, skus jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_office();
  return query
    select p.id, p.product_group_id, g.name, p.brand_label, p.name, p.description, p.image_path, p.active,
           l.name, p.is_kit, p.treatment_step,
           coalesce((select jsonb_agg(jsonb_build_object(
                       'id', k.id, 'code', k.code, 'variant', k.variant, 'unit', k.unit, 'size_value', k.size_value,
                       'units_per_carton', k.units_per_carton, 'barcode', k.barcode,
                       'list_price_paisa', k.list_price_paisa, 'active', k.active,
                       'line_name', l.name, 'is_kit', p.is_kit, 'treatment_step', p.treatment_step
                     ) order by k.code)
                     from public.sku k where k.product_id = p.id), '[]'::jsonb)
    from public.product p
    join public.product_group g on g.id = p.product_group_id
    left join public.product_line l on l.id = p.line_id
    order by p.active desc, p.name, p.id
    limit 1000;
end $$;

revoke all on function app.office_catalogue() from public, anon, authenticated, service_role;
grant execute on function app.office_catalogue() to authenticated;

-- salon_catalogue: expose line / kit / step (no new columns the salon UI needs beyond the line name).
drop function if exists app.salon_catalogue();
create function app.salon_catalogue()
returns table (product_id uuid, brand_label text, product_name text, description text, image_path text,
               group_name text, line_name text, sku_id uuid, code text, variant text, unit text, size_value numeric,
               price_paisa bigint, own_price boolean, in_stock boolean, is_low_stock boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_salon uuid := app.assert_salon_member();
begin
  return query
  select p.id, p.brand_label, p.name, p.description, p.image_path, g.name, l.name, k.id, k.code, k.variant, k.unit, k.size_value,
         coalesce(x.price, k.list_price_paisa), x.price is not null,
         exists (select 1 from public.stock_location l2
                 where l2.kind = 'warehouse' and l2.active
                   and app.on_hand(l2.id, k.id) > 0) as in_stock,
         exists (select 1 from public.stock_location l2
                 left join public.reorder_rule r on r.sku_id = k.id
                 where l2.kind = 'warehouse' and l2.active
                   and app.on_hand(l2.id, k.id) > 0
                   and app.on_hand(l2.id, k.id) <= coalesce(r.reorder_point, 5)) as is_low_stock
  from public.sku k
  join public.product p on p.id = k.product_id
  join public.product_group g on g.id = p.product_group_id
  left join public.product_line l on l.id = p.line_id
  cross join lateral (select app.salon_price(v_salon, k.id) as price) x
  where k.active and p.active and k.list_price_paisa is not null
  order by p.name, k.code, k.id
  limit 1000;
end $$;

revoke all on function app.salon_catalogue() from public, anon, authenticated, service_role;
grant execute on function app.salon_catalogue() to authenticated;

-- rep_catalogue_availability: expose line / kit / step.
drop function if exists app.rep_catalogue_availability();
create function app.rep_catalogue_availability()
returns table (
  sku_id uuid, code text, variant text, unit text, size_value numeric, brand_label text,
  product_name text, group_name text, line_name text, is_kit boolean, treatment_step smallint,
  list_price_paisa bigint, in_stock boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_role() = 'rep' then
    if not app.self_ok() then
      perform app.raise_denied('catalogue availability requires an approved device');
    end if;
  else
    perform app.assert_office();
  end if;
  return query
    select k.id, k.code, k.variant, k.unit, k.size_value, p.brand_label, p.name, g.name, l.name,
           p.is_kit, p.treatment_step, k.list_price_paisa,
           coalesce((
             select sum(app.on_hand(l2.id, k.id) - app.pending_out(l2.id, k.id))
             from public.stock_location l2
             where l2.kind = 'warehouse' and l2.active
           ), 0) > 0
    from public.sku k
    join public.product p on p.id = k.product_id
    join public.product_group g on g.id = p.product_group_id
    left join public.product_line l on l.id = p.line_id
    where k.active and p.active and k.list_price_paisa is not null
    order by p.name, k.code;
end
$$;

revoke all on function app.rep_catalogue_availability() from public, anon, authenticated, service_role;
grant execute on function app.rep_catalogue_availability() to authenticated;

-- office_upsert_product: extended with line / kit / step (last three default, so
-- existing 7-argument callers still work; the office UI passes them).
drop function if exists app.office_upsert_product(uuid, uuid, text, text, boolean, text, text);
create function app.office_upsert_product(p_id uuid, p_product_group_id uuid, p_brand_label text, p_name text,
                                          p_active boolean default true, p_description text default null,
                                          p_image_path text default null,
                                          p_line_id uuid default null,
                                          p_is_kit boolean default false,
                                          p_treatment_step smallint default null)
returns public.product
language plpgsql security definer set search_path = '' as $$
declare
  v      public.product;
  v_desc text := app.blank_to_null(p_description);
  v_img  text := app.blank_to_null(p_image_path);
begin
  perform app.assert_office();
  if v_desc is not null and length(v_desc) > 1000 then
    raise exception using errcode = '22023', message = 'a description has at most 1000 characters';
  end if;
  if v_img is not null and (p_id is null or v_img !~ ('^products/' || p_id::text
       || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg|webp)$')) then
    raise exception using errcode = '22023',
      message = 'a picture path must be products/{this product''s id}/{uuid}.png, .jpg, .jpeg or .webp';
  end if;
  if p_line_id is not null and not exists (
       select 1 from public.product_line l
        where l.id = p_line_id and l.product_group_id = p_product_group_id and l.active) then
    raise exception using errcode = '22023',
      message = 'the product line must belong to this product category and be active';
  end if;
  perform app.set_purpose('catalogue: product');
  insert into public.product as p (id, product_group_id, brand_label, name, active, description, image_path, created_by,
                                  line_id, is_kit, treatment_step)
  values (p_id, p_product_group_id, p_brand_label, p_name, coalesce(p_active, true), v_desc, v_img, auth.uid(),
          p_line_id, coalesce(p_is_kit, false), p_treatment_step)
  on conflict (id) do update
     set product_group_id = excluded.product_group_id, brand_label = excluded.brand_label,
         name = excluded.name, active = excluded.active,
         description = case when p_description is null then p.description else excluded.description end,
         image_path  = case when p_image_path  is null then p.image_path  else excluded.image_path  end,
         line_id        = coalesce(excluded.line_id, p.line_id),
         is_kit         = coalesce(excluded.is_kit, p.is_kit),
         treatment_step = coalesce(excluded.treatment_step, p.treatment_step)
  returning * into v;
  return v;
end $$;

revoke all on function app.office_upsert_product(uuid, uuid, text, text, boolean, text, text, uuid, boolean, smallint)
  from public, anon, authenticated, service_role;
grant execute on function app.office_upsert_product(uuid, uuid, text, text, boolean, text, text, uuid, boolean, smallint)
  to authenticated;

-- office_upsert_product_line: create or edit a product line (office only).
create function app.office_upsert_product_line(p_id uuid, p_product_group_id uuid, p_name text, p_active boolean default true)
returns public.product_line
language plpgsql security definer set search_path = '' as $$
declare v public.product_line;
begin
  perform app.assert_office();
  if p_name is null or char_length(btrim(p_name)) not between 2 and 60 then
    raise exception using errcode = '22023', message = 'a product line has 2 to 60 characters';
  end if;
  if not exists (select 1 from public.product_group g where g.id = p_product_group_id and g.active) then
    raise exception using errcode = '22023', message = 'the product category must be active';
  end if;
  perform app.set_purpose('catalogue: product line');
  insert into public.product_line (id, product_group_id, name, active, created_by)
  values (p_id, p_product_group_id, btrim(p_name), coalesce(p_active, true), auth.uid())
  on conflict (id) do update
     set product_group_id = excluded.product_group_id, name = excluded.name,
         active = excluded.active, updated_at = now()
  returning * into v;
  return v;
end $$;

revoke all on function app.office_upsert_product_line(uuid, uuid, text, boolean)
  from public, anon, authenticated, service_role;
grant execute on function app.office_upsert_product_line(uuid, uuid, text, boolean) to authenticated;

comment on table public.product_line is
  'A product line is a named subset of one category (Brand → Category → Product Line → Product → Variant).';
comment on column public.product.line_id is 'The product''s line within its category; null only for legacy rows.';
comment on column public.product.is_kit is 'Kits are a format, not a category.';
comment on column public.product.treatment_step is '1/2/3 for the 3-Step System line; null otherwise.';