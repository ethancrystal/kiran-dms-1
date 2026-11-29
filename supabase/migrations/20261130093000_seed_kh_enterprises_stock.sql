-- =============================================================================
-- Kiran DMS · migration 20261130093000 · Seed KH Enterprises Stock and Catalogue
-- Seeds products from the KH Enterprises Professional Price List (Effective 1st October 2025)
-- with exact list prices in integer paisa, and records 1 unit of initial stock in warehouse
-- inventory for each SKU with stock_lot batch tracking.
-- =============================================================================

do $$
declare
  v_actor_id uuid;
  v_warehouse_id uuid;
  v_receipt_batch_id uuid := '00000000-0000-0000-0000-000000000020'::uuid;
begin
  -- 1. Purpose for audit trail
  perform app.set_purpose('seed KH Enterprises professional price list catalogue and initial stock');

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

  -- 4. Temporary table for KH Enterprises Professional Price List (Effective 1st Oct 2025)
  create temp table _kh_seed (
    group_name text not null,
    brand_label text not null,
    product_name text not null,
    sku_code text not null,
    variant text not null,
    unit text not null,
    size_value numeric(10, 3) not null,
    list_price_paisa bigint not null
  ) on commit drop;

  insert into _kh_seed (group_name, brand_label, product_name, sku_code, variant, unit, size_value, list_price_paisa) values
    -- Group 1: Lunex Keratin System (Product 1: Lunex Keratin System)
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System', 'KH-LNX-SHMP-1000', 'Step 1 Shampoo', 'ml', 1000, 400000),
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System', 'KH-LNX-BTX-1000', 'Step 2 Botox Keratin', 'ml', 1000, 1400000),
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System', 'KH-LNX-MSK-1000', 'Step 3 Mask', 'ml', 1000, 500000),

    -- Group 1: Lunex Keratin System (Product 2: Lunex Keratin System (Strong Variant))
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System (Strong Variant)', 'KH-LNX-SHMP-STR-1000', 'Step 1 Shampoo', 'ml', 1000, 400000),
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System (Strong Variant)', 'KH-LNX-STR-1000', 'Step 2 Strong Keratin', 'ml', 1000, 1400000),
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System (Strong Variant)', 'KH-LNX-MSK-STR-1000', 'Step 3 Mask', 'ml', 1000, 500000),

    -- Group 1: Lunex Keratin System (Product 3: Lunex Keratin System (Zero Variant))
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System (Zero Variant)', 'KH-LNX-SHMP-ZERO-1000', 'Step 1 Shampoo', 'ml', 1000, 400000),
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System (Zero Variant)', 'KH-LNX-ZERO-1000', 'Step 2 Zero', 'ml', 1000, 1600000),
    ('Lunex Keratin System', 'Lunex', 'Lunex Keratin System (Zero Variant)', 'KH-LNX-MSK-ZERO-1000', 'Step 3 Mask', 'ml', 1000, 500000),

    -- Group 2: Lunex Home Care (Product 4: Lunex Home Care)
    ('Lunex Home Care', 'Lunex', 'Lunex Home Care', 'KH-LNX-SF-SHMP-300', 'Sulphate Free Shampoo', 'ml', 300, 140000),
    ('Lunex Home Care', 'Lunex', 'Lunex Home Care', 'KH-LNX-SF-COND-300', 'Sulphate Free Conditioner', 'ml', 300, 140000),
    ('Lunex Home Care', 'Lunex', 'Lunex Home Care', 'KH-LNX-REFILL-100', 'Keratin Refill Serum', 'ml', 100, 140000),
    ('Lunex Home Care', 'Lunex', 'Lunex Home Care', 'KH-LNX-STR-MSK-500', 'Lunex Straight Therapy Mask', 'ml', 500, 225000),
    ('Lunex Home Care', 'Lunex', 'Lunex Home Care', 'KH-LNX-AF-SER-50', 'Lunex Straight Therapy Anti-Freeze Serum', 'ml', 50, 140000),

    -- Group 3: Kits • Best Value (Product 5: Lunex Professional Kits)
    ('Kits • Best Value', 'Lunex', 'Lunex Professional Kits', 'KH-KIT-BTX-1000', 'Lunex Keratin System (Botox)', 'ml', 1000, 2300000),
    ('Kits • Best Value', 'Lunex', 'Lunex Professional Kits', 'KH-KIT-STR-1000', 'Lunex Keratin System (Strong)', 'ml', 1000, 2300000),
    ('Kits • Best Value', 'Lunex', 'Lunex Professional Kits', 'KH-KIT-ZERO-1000', 'Lunex Keratin System (Zero)', 'ml', 1000, 2600000),
    ('Kits • Best Value', 'Lunex', 'Lunex Professional Kits', 'KH-KIT-COCA-1000', 'Lunex Coca Nut Keratin', 'ml', 1000, 1300000),
    ('Kits • Best Value', 'Lunex', 'Lunex Professional Kits', 'KH-KIT-NANO-1000', 'Lunex Nano Plastia', 'ml', 1000, 1150000),
    ('Kits • Best Value', 'Lunex', 'Lunex Professional Kits', 'KH-KIT-SILK-1000', 'Lunex Straight Smooth Silk Therapy (Kit)', 'ml', 1000, 800000),

    -- Group 4: Rica Wax (Product 6: Rica Wax Professional)
    ('Rica Wax', 'Rica', 'Rica Wax Professional', 'KH-RICA-WAX-800', 'Rica Wax (All Flavours)', 'ml', 800, 260000),
    ('Rica Wax', 'Rica', 'Rica Wax Professional', 'KH-RICA-FACE-1000', 'Rica Face Wax (Double Tray)', 'g', 1000, 330000),

    -- Group 5: Mocheqi Musk (Product 7: Mocheqi Musk Professional)
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'KH-MSK-COL-100', 'Musk Colour Tube', 'ml', 100, 85000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'KH-MSK-DEV-1000', 'Musk Developer', 'ml', 1000, 160000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'KH-MSK-BLD-600', 'Musk Blonder', 'g', 600, 350000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'KH-MSK-SHMP-318', 'Musk Shampoo for Dry Hairs', 'ml', 318, 220000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'KH-MSK-COND-318', 'Musk Conditioner', 'ml', 318, 220000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'KH-MSK-MSK-500', 'Musk Repair Mask', 'ml', 500, 240000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'KH-LNX-AF-OIL-60', 'Lunex Anti Frizz Serum (Oil Based)', 'ml', 60, 140000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'KH-LNX-AF-WTR-150', 'Lunex Anti Frizz Serum (Water Based)', 'ml', 150, 150000),
    ('Mocheqi Musk', 'Mocheqi Musk', 'Mocheqi Musk Professional', 'KH-MSK-REB-1000', 'Musk Rebonding Kit', 'ml', 1000, 800000);

  -- 5. Insert product groups
  insert into public.product_group (id, name, default_cycle_days, active, created_by)
  select distinct
    md5('kh-group:' || s.group_name)::uuid,
    s.group_name,
    30,
    true,
    v_actor_id
  from _kh_seed s
  on conflict (name) do nothing;

  -- 6. Insert products
  insert into public.product (id, product_group_id, brand_label, name, active, created_by)
  select distinct
    md5('kh-prod:' || pg.id || ':' || s.product_name)::uuid,
    pg.id,
    s.brand_label,
    s.product_name,
    true,
    v_actor_id
  from _kh_seed s
  join public.product_group pg on pg.name = s.group_name
  where not exists (
    select 1 from public.product p
    where p.product_group_id = pg.id and p.name = s.product_name
  );

  -- 7. Insert SKUs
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
  )
  select
    md5('kh-sku:' || s.sku_code)::uuid,
    p.id,
    s.sku_code,
    s.variant,
    s.unit,
    s.size_value,
    s.list_price_paisa,
    true,
    v_actor_id
  from _kh_seed s
  join public.product p on p.name = s.product_name
  on conflict (code) do nothing;

  -- 8. Insert initial list price history records
  insert into public.sku_price_change (
    client_id,
    sku_id,
    old_price_paisa,
    new_price_paisa,
    reason,
    via,
    changed_by
  )
  select
    md5('kh-price:' || k.code)::uuid,
    k.id,
    null,
    k.list_price_paisa,
    'Initial catalogue seed (Effective 1st October 2025)',
    'owner_set_sku_price',
    v_actor_id
  from public.sku k
  join _kh_seed s on s.sku_code = k.code
  on conflict (client_id) do nothing;

  -- 9. Insert 1 unit receipt into stock_movement for each SKU into warehouse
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
  )
  select
    md5('kh-movement:' || k.code)::uuid,
    md5('kh-movement-client:' || k.code)::uuid,
    k.id,
    1,
    null,
    v_warehouse_id,
    'receipt',
    'stock_receipt',
    v_receipt_batch_id,
    'Initial inventory receipt (KH Enterprises Oct 2025)',
    v_actor_id
  from public.sku k
  join _kh_seed s on s.sku_code = k.code
  on conflict (client_id) do nothing;

  -- 10. Insert matching stock_lot batch tracking entries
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
  )
  select
    md5('kh-lot:' || k.code)::uuid,
    md5('kh-lot-client:' || k.code)::uuid,
    k.id,
    v_warehouse_id,
    'LOT-2025-10',
    1,
    '2027-10-01'::date,
    'KH Enterprises initial stock receipt',
    v_actor_id
  from public.sku k
  join _kh_seed s on s.sku_code = k.code
  on conflict (client_id) do nothing;

end $$;
