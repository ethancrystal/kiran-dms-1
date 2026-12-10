-- =============================================================================
-- Kiran DMS · migration 20261201010000 · Seed 31 Products & 10 Units Stock
-- Seeds all 31 Core Professional Salon Products from the attached catalogue
-- with exact names, variants, list prices, image paths, and ensures exactly
-- 10 units of initial warehouse stock on hand with lot tracking.
-- =============================================================================

do $$
declare
  v_actor_id uuid;
  v_warehouse_id uuid;
  v_receipt_batch_id uuid := '00000000-0000-0000-0000-000000000030'::uuid;
  r record;
  v_prod_id uuid;
  v_img_uuid uuid;
  v_image_path text;
  v_group_id uuid;
  v_sku_id uuid;
  v_current_stock bigint;
  v_needed_stock bigint;
begin
  -- 1. Purpose for audit trail
  perform app.set_purpose('seed 31 core salon products with images and 10 units warehouse stock');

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

  -- 4. Temporary table for the 31 Catalog Items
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
    -- Lunex Keratin System (9 SKUs across Botox/Strong/Zero variants)
    ('Lunex Keratin System', 'Lunex', 'Step 1 Shampoo', 'LNX-SYS-BOTOX-S1', 'Botox', 'ml', 1000, 400000),
    ('Lunex Keratin System', 'Lunex', 'Step 2 Botox Keratin', 'LNX-SYS-BOTOX-S2', 'Botox', 'ml', 1000, 1400000),
    ('Lunex Keratin System', 'Lunex', 'Step 3 Mask', 'LNX-SYS-BOTOX-S3', 'Botox', 'ml', 1000, 500000),
    ('Lunex Keratin System', 'Lunex', 'Step 1 Shampoo', 'LNX-SYS-STRONG-S1', 'Strong', 'ml', 1000, 400000),
    ('Lunex Keratin System', 'Lunex', 'Step 2 Strong Keratin', 'LNX-SYS-STRONG-S2', 'Strong', 'ml', 1000, 1400000),
    ('Lunex Keratin System', 'Lunex', 'Step 3 Mask', 'LNX-SYS-STRONG-S3', 'Strong', 'ml', 1000, 500000),
    ('Lunex Keratin System', 'Lunex', 'Step 1 Shampoo', 'LNX-SYS-ZERO-S1', 'Zero', 'ml', 1000, 400000),
    ('Lunex Keratin System', 'Lunex', 'Step 2 Zero', 'LNX-SYS-ZERO-S2', 'Zero', 'ml', 1000, 1600000),
    ('Lunex Keratin System', 'Lunex', 'Step 3 Mask', 'LNX-SYS-ZERO-S3', 'Zero', 'ml', 1000, 500000),

    -- Lunex Home Care (5 SKUs)
    ('Lunex Home Care', 'Lunex', 'Sulphate Free Shampoo', 'LNX-HC-SHP-300', 'Standard', 'ml', 300, 140000),
    ('Lunex Home Care', 'Lunex', 'Sulphate Free Conditioner', 'LNX-HC-CND-300', 'Standard', 'ml', 300, 140000),
    ('Lunex Home Care', 'Lunex', 'Keratin Refill Serum', 'LNX-HC-REFILL-100', 'Standard', 'ml', 100, 140000),
    ('Lunex Home Care', 'Lunex', 'Lunex Straight Therapy Mask', 'LNX-HC-MASK-500', 'Standard', 'ml', 500, 225000),
    ('Lunex Home Care', 'Lunex', 'Lunex Straight Therapy Anti-Freeze Serum', 'LNX-HC-ANTIFREEZE-50', 'Standard', 'ml', 50, 140000),

    -- Kits (6 SKUs)
    ('Kits', 'Lunex', 'Lunex Keratin System (Botox)', 'LNX-KIT-BOTOX-1000', 'Standard', 'ml', 1000, 2300000),
    ('Kits', 'Lunex', 'Lunex Keratin System (Strong)', 'LNX-KIT-STRONG-1000', 'Standard', 'ml', 1000, 2300000),
    ('Kits', 'Lunex', 'Lunex Keratin System (Zero)', 'LNX-KIT-ZERO-1000', 'Standard', 'ml', 1000, 2600000),
    ('Kits', 'Lunex', 'Lunex Coca Nut Keratin', 'LNX-KIT-COCANUT-1000', 'Standard', 'ml', 1000, 1300000),
    ('Kits', 'Lunex', 'Lunex Nano Plastia', 'LNX-KIT-NANOPLASTIA-1000', 'Standard', 'ml', 1000, 1150000),
    ('Kits', 'Lunex', 'Lunex Straight Smooth Silk Therapy (Kit)', 'LNX-KIT-STRAIGHT-1000', 'Standard', 'ml', 1000, 800000),

    -- Rica Wax (2 SKUs)
    ('Rica Wax', 'Rica', 'Rica Wax (All Flavours)', 'RICA-WAX-800', 'Standard', 'ml', 800, 260000),
    ('Rica Wax', 'Rica', 'Rica Face Wax (Double Tray)', 'RICA-FACE-1000', 'Standard', 'g', 1000, 330000),

    -- Mocheqi Musk (9 SKUs)
    ('Mocheqi Musk', 'Mocheqi Musk', 'Musk Colour Tube', 'MSK-COLOUR-100', 'Standard', 'ml', 100, 85000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Musk Developer', 'MSK-DEV-1000', 'Standard', 'ml', 1000, 160000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Musk Blonder', 'MSK-BLONDER-600', 'Standard', 'g', 600, 350000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Musk Shampoo for Dry Hairs', 'MSK-SHP-DRY-318', 'Standard', 'ml', 318, 220000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Musk Conditioner', 'MSK-CND-318', 'Standard', 'ml', 318, 220000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Musk Repair Mask', 'MSK-MASK-500', 'Standard', 'ml', 500, 240000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Lunex Anti Frizz Serum (Oil Based)', 'LNX-SERUM-OIL-60', 'Standard', 'ml', 60, 140000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Lunex Anti Frizz Serum (Water Based)', 'LNX-SERUM-WATER-150', 'Standard', 'ml', 150, 150000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Musk Rebonding Kit', 'MSK-REBOND-1000', 'Standard', 'ml', 1000, 800000);

  -- 5. Insert or update product groups
  insert into public.product_group (id, name, default_cycle_days, active, created_by)
  select distinct
    md5('kh-group:' || s.group_name)::uuid,
    s.group_name,
    30,
    true,
    v_actor_id
  from _kh_seed_31 s
  on conflict (name) do update set active = true;

  -- 6. Upsert products with validated image paths conforming to product_image_path_shape
  for r in (select * from _kh_seed_31) loop
    select id into v_group_id from public.product_group where name = r.group_name limit 1;
    v_prod_id := md5('kh-prod-31:' || r.product_name)::uuid;
    v_img_uuid := md5('kh-img-31:' || r.product_name)::uuid;
    v_image_path := 'products/' || v_prod_id::text || '/' || v_img_uuid::text || '.png';

    insert into public.product (
      id,
      product_group_id,
      brand_label,
      name,
      image_path,
      active,
      created_by
    ) values (
      v_prod_id,
      v_group_id,
      r.brand_label,
      r.product_name,
      v_image_path,
      true,
      v_actor_id
    )
    on conflict (id) do update set
      product_group_id = excluded.product_group_id,
      brand_label = excluded.brand_label,
      name = excluded.name,
      image_path = excluded.image_path,
      active = true,
      updated_at = now();

    -- Also update any existing product with the same name if its id was different
    update public.product
    set image_path = v_image_path,
        active = true,
        updated_at = now()
    where name = r.product_name and id <> v_prod_id;

    -- 7. Upsert SKUs
    v_sku_id := md5('kh-sku-31:' || r.sku_code)::uuid;
    insert into public.sku (
      id,
      product_id,
      code,
      variant,
      unit,
      size_value,
      list_price_paisa,
      active,
      created_by
    ) values (
      v_sku_id,
      v_prod_id,
      r.sku_code,
      r.variant,
      r.unit,
      r.size_value,
      r.list_price_paisa,
      true,
      v_actor_id
    )
    on conflict (code) do update set
      product_id = v_prod_id,
      variant = excluded.variant,
      unit = excluded.unit,
      size_value = excluded.size_value,
      list_price_paisa = excluded.list_price_paisa,
      active = true,
      updated_at = now();

    -- Resolve the actual SKU ID in the database
    select id into v_sku_id from public.sku where code = r.sku_code;

    -- 8. Record list price change if needed
    insert into public.sku_price_change (
      client_id,
      sku_id,
      old_price_paisa,
      new_price_paisa,
      reason,
      via,
      changed_by
    ) values (
      md5('kh-price-27:' || r.sku_code || ':' || r.list_price_paisa)::uuid,
      v_sku_id,
      null,
      r.list_price_paisa,
      'Catalogue 31 products seed with initial stock (Effective 1st October 2025)',
      'owner_set_sku_price',
      v_actor_id
    )
    on conflict (client_id) do nothing;

    -- 9. Bring warehouse stock on hand to exactly 10 units
    v_current_stock := app.on_hand(v_warehouse_id, v_sku_id);
    v_needed_stock := 10 - v_current_stock;

    if v_needed_stock > 0 then
      -- Record receipt stock movement
      insert into public.stock_movement (
        id,
        client_id,
        sku_id,
        qty,
        from_location_id,
        to_location_id,
        kind,
        source_type,
        source_id,
        reason,
        actor_id
      ) values (
        md5('kh-mov-27:' || r.sku_code || ':' || v_needed_stock)::uuid,
        md5('kh-mov-cli-27:' || r.sku_code || ':' || v_needed_stock)::uuid,
        v_sku_id,
        v_needed_stock,
        null,
        v_warehouse_id,
        'receipt',
        'stock_receipt',
        v_receipt_batch_id,
        'Initial inventory receipt to 10 units (KH Enterprises Oct 2025)',
        v_actor_id
      ) on conflict (client_id) do nothing;

      -- Record matching stock lot entry
      insert into public.stock_lot (
        id,
        client_id,
        sku_id,
        location_id,
        lot_code,
        qty,
        expires_on,
        note,
        recorded_by
      ) values (
        md5('kh-lot-27:' || r.sku_code || ':' || v_needed_stock)::uuid,
        md5('kh-lot-cli-27:' || r.sku_code || ':' || v_needed_stock)::uuid,
        v_sku_id,
        v_warehouse_id,
        'LOT-2025-10',
        v_needed_stock,
        '2027-10-01'::date,
        'KH Enterprises stock lot receipt to 10 units',
        v_actor_id
      ) on conflict (client_id) do nothing;
    end if;

    -- 10. Also register storage object entry if storage schema exists
    if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'objects') then
      insert into storage.objects (bucket_id, name, owner, metadata)
      values ('product-images', v_image_path, v_actor_id, jsonb_build_object('mimetype', 'image/png', 'size', 2048))
      -- The storage schema on the production project uses partial unique indexes
      -- (archived_at IS NULL, NOT is_versioned) plus a (bucket_id, name, version)
      -- key, so ON CONFLICT (bucket_id, name) cannot infer an arbiter. Target-less
      -- DO NOTHING is equivalent for this seed and works on both storage schemas.
      on conflict do nothing;
    end if;
  end loop;

  -- 11. Deactivate any previous KH-% SKUs and products that are not part of the official 31 catalog
  update public.sku
  set active = false,
      updated_at = now()
  where code like 'KH-%'
    and code not in (select sku_code from _kh_seed_31);

  update public.product
  set active = false,
      updated_at = now()
  where id in (
    select p.id from public.product p
    where not exists (select 1 from public.sku s where s.product_id = p.id and s.active = true)
      and p.name not in (select product_name from _kh_seed_31)
  );

end $$;
