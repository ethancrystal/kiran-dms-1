-- =============================================================================
-- Kiran DMS · migration 20261210003000 · Seed KH actual catalogue (31 SKUs / 7 products)
-- Seeds the actual KH Enterprises list supplied by the owner on 2026-12-10:
-- 5 groups, 7 products, 31 SKUs, exact list prices, deterministic IDs, dummy
-- product picture paths, and exactly 1 unit of initial warehouse stock per SKU.
-- The earlier placeholder KH-% seed rows are deactivated, not altered; their
-- stock movements, lots and price history stay in place for B-67 reconciliation.
-- =============================================================================

do $$
declare
  v_actor_id uuid;
  v_warehouse_id uuid;
  v_receipt_batch_id uuid := '00000000-0000-0000-0000-000000000040'::uuid;
  v_group_id uuid;
  v_prod_id uuid;
  v_sku_id uuid;
  v_img_uuid uuid;
  v_image_path text;
  v_current_stock bigint;
  v_needed_stock bigint;
  r record;
begin
  -- 1. Purpose for audit trail
  perform app.set_purpose('seed KH actual catalogue 31 SKUs / 7 products with 1 unit each');

  -- 2. Resolve an active administrative actor, or create a seed manager profile if none exists yet.
  select id into v_actor_id
  from public.user_profile
  where status = 'active'
  order by case role
    when 'owner' then 1
    when 'manager' then 2
    when 'rep' then 3
    else 4
  end, created_at asc
  limit 1;

  if v_actor_id is null then
    v_actor_id := '00000000-0000-0000-0000-000000000001'::uuid;
    if exists (select 1 from information_schema.tables where table_schema = 'auth' and table_name = 'users') then
      insert into auth.users (id, email)
      values (v_actor_id, 'seed.catalog@kiran.test')
      on conflict (id) do nothing;
    end if;
    insert into public.user_profile (id, full_name, role, status)
    values (v_actor_id, 'Catalogue Seed Manager', 'manager', 'active')
    on conflict (id) do nothing;
  end if;

  -- 3. Resolve default warehouse location (kind = 'warehouse'). If none, create one.
  select id into v_warehouse_id
  from public.stock_location
  where kind = 'warehouse' and active
  order by created_at asc
  limit 1;

  if v_warehouse_id is null then
    v_warehouse_id := '00000000-0000-0000-0000-000000000010'::uuid;
    insert into public.stock_location (id, kind, name, owner_user_id, bag_value_limit_paisa, active, created_by)
    values (v_warehouse_id, 'warehouse', 'Main Central Warehouse', null, null, true, v_actor_id);
  end if;

  -- 4. Temporary table for the actual KH list (31 SKUs / 7 products / 5 groups)
  create temp table _kh_seed_31 (
    group_name text not null,
    brand_label text not null,
    product_name text not null,
    sku_code text not null,
    variant text not null,
    unit text not null,
    size_value numeric(10, 3) not null,
    list_price_paisa bigint not null
  ) on commit drop;

  insert into _kh_seed_31 (group_name, brand_label, product_name, sku_code, variant, unit, size_value, list_price_paisa) values
      ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System', 'LNX-SYS-BOTOX-S1', 'Step 1 Shampoo', 'ml', 1000.000, 400000),
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System', 'LNX-SYS-BOTOX-S2', 'Step 2 Botox Keratin', 'ml', 1000.000, 1400000),
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System', 'LNX-SYS-BOTOX-S3', 'Step 3 Mask', 'ml', 1000.000, 500000),
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System (Strong Variant)', 'LNX-SYS-STRONG-S1', 'Step 1 Shampoo', 'ml', 1000.000, 400000),
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System (Strong Variant)', 'LNX-SYS-STRONG-S2', 'Step 2 Strong Keratin', 'ml', 1000.000, 1400000),
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System (Strong Variant)', 'LNX-SYS-STRONG-S3', 'Step 3 Mask', 'ml', 1000.000, 500000),
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System (Zero Variant)', 'LNX-SYS-ZERO-S1', 'Step 1 Shampoo', 'ml', 1000.000, 400000),
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System (Zero Variant)', 'LNX-SYS-ZERO-S2', 'Step 2 Zero', 'ml', 1000.000, 1600000),
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System (Zero Variant)', 'LNX-SYS-ZERO-S3', 'Step 3 Mask', 'ml', 1000.000, 500000),
    ('Lunex Home Care', 'Lunex', 'Lunex Home Care', 'LNX-HC-SHP-300', 'Sulphate Free Shampoo', 'ml', 300.000, 140000),
    ('Lunex Home Care', 'Lunex', 'Lunex Home Care', 'LNX-HC-CND-300', 'Sulphate Free Conditioner', 'ml', 300.000, 140000),
    ('Lunex Home Care', 'Lunex', 'Lunex Home Care', 'LNX-HC-REFILL-100', 'Keratin Refill Serum', 'ml', 100.000, 140000),
    ('Lunex Home Care', 'Lunex', 'Lunex Home Care', 'LNX-HC-MASK-500', 'Lunex Straight Therapy Mask', 'ml', 500.000, 225000),
    ('Lunex Home Care', 'Lunex', 'Lunex Home Care', 'LNX-HC-ANTIFREEZE-50', 'Lunex Straight Therapy Anti-Freeze Serum', 'ml', 50.000, 140000),
    ('Kits', 'Lunex', 'Lunex Professional Kits', 'LNX-KIT-BOTOX-1000', 'Lunex Keratin System (Botox)', 'ml', 1000.000, 2300000),
    ('Kits', 'Lunex', 'Lunex Professional Kits', 'LNX-KIT-STRONG-1000', 'Lunex Keratin System (Strong)', 'ml', 1000.000, 2300000),
    ('Kits', 'Lunex', 'Lunex Professional Kits', 'LNX-KIT-ZERO-1000', 'Lunex Keratin System (Zero)', 'ml', 1000.000, 2600000),
    ('Kits', 'Lunex', 'Lunex Professional Kits', 'LNX-KIT-COCANUT-1000', 'Lunex Coca Nut Keratin', 'ml', 1000.000, 1300000),
    ('Kits', 'Lunex', 'Lunex Professional Kits', 'LNX-KIT-NANOPLASTIA-1000', 'Lunex Nano Plastia', 'ml', 1000.000, 1150000),
    ('Kits', 'Lunex', 'Lunex Professional Kits', 'LNX-KIT-STRAIGHT-1000', 'Lunex Straight Smooth Silk Therapy (Kit)', 'ml', 1000.000, 800000),
    ('Rica Wax', 'Rica', 'Rica Wax Professional', 'RICA-WAX-800', 'Rica Wax (All Flavours)', 'ml', 800.000, 260000),
    ('Rica Wax', 'Rica', 'Rica Wax Professional', 'RICA-FACE-1000', 'Rica Face Wax (Double Tray)', 'g', 1000.000, 330000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'MSK-COLOUR-100', 'Musk Colour Tube', 'ml', 100.000, 85000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'MSK-DEV-1000', 'Musk Developer', 'ml', 1000.000, 160000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'MSK-BLONDER-600', 'Musk Blonder', 'g', 600.000, 350000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'MSK-SHP-DRY-318', 'Musk Shampoo for Dry Hairs', 'ml', 318.000, 220000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'MSK-CND-318', 'Musk Conditioner', 'ml', 318.000, 220000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'MSK-MASK-500', 'Musk Repair Mask', 'ml', 500.000, 240000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'LNX-SERUM-OIL-60', 'Lunex Anti Frizz Serum (Oil Based)', 'ml', 60.000, 140000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'LNX-SERUM-WATER-150', 'Lunex Anti Frizz Serum (Water Based)', 'ml', 150.000, 150000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'MSK-REBOND-1000', 'Musk Rebonding Kit', 'ml', 1000.000, 800000);

      -- 5. Insert or update the five product groups
  insert into public.product_group (id, name, default_cycle_days, active, created_by)
  select distinct
    md5('kh-group:' || s.group_name)::uuid,
    s.group_name,
    30,
    true,
    v_actor_id
  from _kh_seed_31 s
  on conflict (name) do update set
    active = true,
    updated_at = now();

  -- 6. Upsert the seven products with deterministic dummy picture paths
  for r in (select distinct group_name, brand_label, product_name from _kh_seed_31) loop
    select id into v_group_id from public.product_group where name = r.group_name limit 1;
    v_prod_id := md5('kh-prod:' || v_group_id::text || ':' || r.product_name)::uuid;
    v_img_uuid := md5('kh-img-31:' || r.product_name)::uuid;
    v_image_path := 'products/' || v_prod_id::text || '/' || v_img_uuid::text || '.png';

    insert into public.product (
      id, product_group_id, brand_label, name, image_path, active, created_by
    ) values (
      v_prod_id, v_group_id, r.brand_label, r.product_name, v_image_path, true, v_actor_id
    )
    on conflict (id) do update set
      product_group_id = excluded.product_group_id,
      brand_label = excluded.brand_label,
      name = excluded.name,
      image_path = excluded.image_path,
      active = true,
      updated_at = now();
  end loop;

  -- 7. Upsert the 31 SKUs with the actual codes and prices
  for r in (select * from _kh_seed_31) loop
    select id into v_prod_id
    from public.product
    where id = md5(
      'kh-prod:' ||
      (select id::text from public.product_group where name = r.group_name limit 1) ||
      ':' || r.product_name
    )::uuid
    limit 1;

    v_sku_id := md5('kh-sku:' || r.sku_code)::uuid;

    insert into public.sku (
      id, product_id, code, variant, unit, size_value, list_price_paisa, active, created_by
    ) values (
      v_sku_id, v_prod_id, r.sku_code, r.variant, r.unit, r.size_value,
      r.list_price_paisa, true, v_actor_id
    )
    on conflict (code) do update set
      product_id = excluded.product_id,
      variant = excluded.variant,
      unit = excluded.unit,
      size_value = excluded.size_value,
      list_price_paisa = excluded.list_price_paisa,
      active = true,
      updated_at = now();
  end loop;

  -- 8. Record the initial list price for each actual SKU
  insert into public.sku_price_change (
    client_id, sku_id, old_price_paisa, new_price_paisa, reason, via, changed_by
  )
  select
    md5('kh-price-31:' || s.sku_code)::uuid,
        k.id,
        null,
        s.list_price_paisa,
    'Initial catalogue seed (KH actual list, 1 unit per SKU)',
    'owner_set_sku_price',
    v_actor_id
  from public.sku k
  join _kh_seed_31 s on s.sku_code = k.code
  on conflict (client_id) do nothing;

  -- 9. Deactivate the earlier placeholder KH-% seed rows. Their stock movements,
  -- lots and price history are left untouched for B-67 reconciliation.
  update public.sku
  set active = false,
      updated_at = now()
  where code like 'KH-%'
    and code not in (select sku_code from _kh_seed_31);

  update public.product p
    set active = false,
        updated_at = now()
    where p.id in (select distinct product_id from public.sku where code like 'KH-%')
      and not exists (
        select 1 from public.sku s2 where s2.product_id = p.id and s2.active = true
      );

    update public.product_group g
    set active = false,
        updated_at = now()
    where g.name = 'Kits • Best Value'
      and not exists (
        select 1
        from public.sku s
        join public.product p on p.id = s.product_id
        where p.product_group_id = g.id and s.active = true
      );

  -- 10. Bring the 31 actual SKUs to exactly 1 unit of warehouse stock
  for r in (select * from _kh_seed_31) loop
    select id into v_sku_id from public.sku where code = r.sku_code;
    v_current_stock := app.on_hand(v_warehouse_id, v_sku_id);
    v_needed_stock := 1 - v_current_stock;

    if v_needed_stock > 0 then
      insert into public.stock_movement (
        id, client_id, sku_id, qty, from_location_id, to_location_id,
        kind, source_type, source_id, reason, actor_id
      ) values (
        md5('kh-mov-31:' || r.sku_code)::uuid,
        md5('kh-mov-cli-31:' || r.sku_code)::uuid,
        v_sku_id,
        1,
        null,
        v_warehouse_id,
        'receipt',
        'stock_receipt',
        v_receipt_batch_id,
        'Initial inventory receipt (KH actual list, 1 unit per SKU)',
        v_actor_id
      ) on conflict (client_id) do nothing;

      insert into public.stock_lot (
        id, client_id, sku_id, location_id, lot_code, qty, expires_on, note, recorded_by
      ) values (
        md5('kh-lot-31:' || r.sku_code)::uuid,
        md5('kh-lot-cli-31:' || r.sku_code)::uuid,
        v_sku_id,
        v_warehouse_id,
        'LOT-2025-10',
        1,
        '2027-10-01'::date,
        'KH actual catalogue lot receipt, 1 unit',
        v_actor_id
      ) on conflict (client_id) do nothing;
    end if;
  end loop;

  -- 11. Register the dummy picture objects in Storage metadata when the schema exists.
  -- The office must upload the actual bytes before a signed URL can be served.
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'objects') then
    for r in (select distinct group_name, product_name from _kh_seed_31) loop
      select id into v_group_id from public.product_group where name = r.group_name limit 1;
      v_prod_id := md5('kh-prod:' || v_group_id::text || ':' || r.product_name)::uuid;
      v_img_uuid := md5('kh-img-31:' || r.product_name)::uuid;
      v_image_path := 'products/' || v_prod_id::text || '/' || v_img_uuid::text || '.png';

      insert into storage.objects (bucket_id, name, owner, metadata)
      values (
        'product-images',
        v_image_path,
        v_actor_id,
        jsonb_build_object('mimetype', 'image/png', 'size', 2048)
      )
      on conflict (bucket_id, name) do nothing;
    end loop;
  end if;
end $$;
