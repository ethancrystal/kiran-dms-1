-- =============================================================================
-- Kiran DMS · Consolidated Batch Dispatch Manifests (Slice 2.4)
-- Module: Dispatch & Logistics (MAN-YY-NNNNNN)
-- Requirements: Maker != Checker (H-12), Integer Paisa (H-10), RLS (H-13),
--               Zero Supplier Cost Leakage (H-01, H-05).
-- =============================================================================

-- 0. Update doc_counter constraint to permit 'MAN' manifest document numbers
alter table control.doc_counter drop constraint if exists doc_counter_doc_type_check;
alter table control.doc_counter add constraint doc_counter_doc_type_check
  check (doc_type in ('INV', 'R', 'CN', 'WO', 'RET', 'CRN', 'STM', 'CMS', 'DSP', 'MAN'));

-- 1. Dispatch Manifest Header
create table if not exists public.dispatch_manifest (
  id                         uuid primary key default gen_random_uuid(),
  manifest_number            text not null unique check (manifest_number ~ '^MAN-[0-9]{2}-[0-9]{6}$'),
  courier_code               text not null check (courier_code in ('TCS', 'LEOPARDS', 'TRAX', 'OWN_VAN')),
  courier_consignment_id     text check (length(btrim(courier_consignment_id)) <= 100),
  courier_driver_name        text check (length(btrim(courier_driver_name)) <= 100),
  courier_driver_phone       text check (length(btrim(courier_driver_phone)) <= 30),
  courier_driver_cnic_last4  text check (courier_driver_cnic_last4 is null or courier_driver_cnic_last4 ~ '^[0-9]{4}$'),
  status                     text not null default 'draft' check (status in ('draft', 'sealed', 'handed_over', 'in_transit', 'reconciled')),
  total_orders               integer not null default 0 check (total_orders >= 0),
  total_weight_grams         integer not null default 0 check (total_weight_grams >= 0),
  total_value_paisa          bigint not null default 0 check (total_value_paisa >= 0),
  sealed_at                  timestamptz,
  sealed_by                  uuid references auth.users(id),
  handed_over_at             timestamptz,
  manifest_sha256            text check (manifest_sha256 is null or manifest_sha256 ~ '^[0-9a-f]{64}$'),
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  created_by                 uuid references auth.users(id)
);

alter table public.dispatch_manifest enable row level security;
alter table public.dispatch_manifest force row level security;

comment on table public.dispatch_manifest is
  'Consolidated multi-order batch dispatch manifest (MAN-YY-NNNNNN) for courier handovers.';

-- 2. Manifest Order Linkage
create table if not exists public.dispatch_manifest_order (
  manifest_id   uuid not null references public.dispatch_manifest(id) on delete restrict,
  order_id      uuid not null references public.sales_order(id) on delete restrict,
  box_count     smallint not null default 1 check (box_count between 1 and 20),
  weight_grams  integer not null default 0 check (weight_grams >= 0),
  status        text not null default 'manifested' check (status in ('manifested', 'in_transit', 'delivered', 'returned')),
  added_at      timestamptz not null default now(),
  primary key (manifest_id, order_id)
);

create unique index if not exists uq_manifest_active_order
  on public.dispatch_manifest_order (order_id)
  where status in ('manifested', 'in_transit');

alter table public.dispatch_manifest_order enable row level security;
alter table public.dispatch_manifest_order force row level security;

comment on table public.dispatch_manifest_order is
  'Individual order links within a dispatch manifest. uq_manifest_active_order prevents double-manifesting.';

-- 3. Audit Triggers
create trigger audit after insert or update or delete on public.dispatch_manifest
  for each row execute function control.audit_row();
create trigger audit after insert or update or delete on public.dispatch_manifest_order
  for each row execute function control.audit_row();

-- 4. RLS Policies
create policy office_all_dispatch_manifest on public.dispatch_manifest
  for all to authenticated
  using (auth.jwt() ->> 'role' in ('owner', 'manager'))
  with check (auth.jwt() ->> 'role' in ('owner', 'manager'));

create policy office_all_dispatch_manifest_order on public.dispatch_manifest_order
  for all to authenticated
  using (auth.jwt() ->> 'role' in ('owner', 'manager'))
  with check (auth.jwt() ->> 'role' in ('owner', 'manager'));

create policy rep_select_dispatch_manifest on public.dispatch_manifest
  for select to authenticated
  using (
    auth.jwt() ->> 'role' = 'rep' and exists (
      select 1 from public.dispatch_manifest_order dmo
      join public.sales_order so on so.id = dmo.order_id
      where dmo.manifest_id = public.dispatch_manifest.id
        and so.rep_id = auth.uid()
    )
  );

create policy rep_select_dispatch_manifest_order on public.dispatch_manifest_order
  for select to authenticated
  using (
    auth.jwt() ->> 'role' = 'rep' and exists (
      select 1 from public.sales_order so
      where so.id = public.dispatch_manifest_order.order_id
        and so.rep_id = auth.uid()
    )
  );

create policy salon_select_dispatch_manifest_order on public.dispatch_manifest_order
  for select to authenticated
  using (
    exists (
      select 1 from public.sales_order so
      join public.salon_membership su on su.salon_id = so.salon_id
      where so.id = public.dispatch_manifest_order.order_id
        and su.user_id = auth.uid()
    )
  );

-- 5. RPC Functions in app schema

-- 5.1 Fetch orders ready for warehouse dispatch
create or replace function app.office_ready_dispatch_orders()
returns table (
  id uuid,
  order_number text,
  salon_id uuid,
  salon_name text,
  salon_address text,
  salon_phone text,
  total_paisa bigint,
  item_count bigint,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_office();

  return query
  select
    so.id,
    'ORD-' || lpad(so.id::text, 8, '0') as order_number,
    s.id as salon_id,
    s.name as salon_name,
    s.address as salon_address,
    s.phone as salon_phone,
    so.total_paisa,
    coalesce((select sum(sol.qty) from public.sales_order_line sol where sol.order_id = so.id), 0)::bigint as item_count,
    so.created_at
  from public.sales_order so
  join public.salon s on s.id = so.salon_id
  where so.status = 'confirmed'
    and so.delivery_mode = 'warehouse'
    and not exists (
      select 1 from public.dispatch_manifest_order dmo
      where dmo.order_id = so.id
        and dmo.status in ('manifested', 'in_transit')
    )
  order by so.created_at asc;
end;
$$;

grant execute on function app.office_ready_dispatch_orders() to authenticated;

-- 5.2 Create dispatch manifest
create or replace function app.office_create_dispatch_manifest(
  p_courier_code text,
  p_order_ids uuid[],
  p_driver_name text default null,
  p_driver_phone text default null,
  p_driver_cnic_last4 text default null,
  p_box_counts integer[] default null,
  p_weights_grams integer[] default null,
  p_consignment_id text default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role               public.app_role := app.assert_office();
  v_manifest_id        uuid := gen_random_uuid();
  v_manifest_num       text;
  v_order_count        integer;
  v_total_value_paisa  bigint := 0;
  v_total_weight_grams integer := 0;
  v_sha256             text;
  v_order_record       record;
  v_idx                integer := 1;
  v_box                integer;
  v_weight             integer;
begin
  if p_courier_code not in ('TCS', 'LEOPARDS', 'TRAX', 'OWN_VAN') then
    raise exception using errcode = '22023', message = 'invalid courier code; must be TCS, LEOPARDS, TRAX, or OWN_VAN';
  end if;

  v_order_count := coalesce(array_length(p_order_ids, 1), 0);
  if v_order_count = 0 then
    raise exception using errcode = '22023', message = 'at least one order is required to create a dispatch manifest';
  end if;

  if p_driver_cnic_last4 is not null and p_driver_cnic_last4 !~ '^[0-9]{4}$' then
    raise exception using errcode = '22023', message = 'driver CNIC must be exactly the last 4 digits';
  end if;

  perform app.set_purpose('create dispatch manifest for ' || p_courier_code);

  -- Allocate manifest number
  v_manifest_num := app.next_doc_number('MAN');

  -- Concurrency guard: lock orders FOR UPDATE to prevent race condition
  for v_order_record in
    select so.id, so.total_paisa, so.status, s.name as salon_name
    from public.sales_order so
    join public.salon s on s.id = so.salon_id
    where so.id = any(p_order_ids)
    for update
  loop
    if v_order_record.status <> 'confirmed' then
      raise exception using errcode = '22023', message = 'order ' || v_order_record.id || ' is not confirmed (' || v_order_record.status || ')';
    end if;

    if exists (
      select 1 from public.dispatch_manifest_order dmo
      where dmo.order_id = v_order_record.id and dmo.status in ('manifested', 'in_transit')
    ) then
      raise exception using errcode = '23505', message = 'order ' || v_order_record.id || ' (' || v_order_record.salon_name || ') is already active in another manifest';
    end if;

    v_total_value_paisa := v_total_value_paisa + v_order_record.total_paisa;
  end loop;

  -- Insert manifest header
  insert into public.dispatch_manifest (
    id, manifest_number, courier_code, courier_consignment_id, courier_driver_name, courier_driver_phone,
    courier_driver_cnic_last4, status, total_orders, total_weight_grams,
    total_value_paisa, created_by, created_at, updated_at
  )
  values (
    v_manifest_id, v_manifest_num, p_courier_code, p_consignment_id, p_driver_name, p_driver_phone,
    p_driver_cnic_last4, 'draft', v_order_count, 0,
    v_total_value_paisa, auth.uid(), now(), now()
  );

  -- Insert orders into manifest
  for v_idx in 1..v_order_count loop
    v_box := 1;
    v_weight := 0;

    if p_box_counts is not null and array_length(p_box_counts, 1) >= v_idx then
      v_box := coalesce(p_box_counts[v_idx], 1);
      if v_box < 1 or v_box > 20 then
        v_box := 1;
      end if;
    end if;

    if p_weights_grams is not null and array_length(p_weights_grams, 1) >= v_idx then
      v_weight := coalesce(p_weights_grams[v_idx], 0);
      if v_weight < 0 then
        v_weight := 0;
      end if;
    end if;

    v_total_weight_grams := v_total_weight_grams + v_weight;

    insert into public.dispatch_manifest_order (
      manifest_id, order_id, box_count, weight_grams, status, added_at
    )
    values (
      v_manifest_id, p_order_ids[v_idx], v_box, v_weight, 'manifested', now()
    );
  end loop;

  -- Compute SHA-256 seal hash
  v_sha256 := encode(sha256(convert_to(
    v_manifest_num || ':' || p_courier_code || ':' || v_order_count::text || ':' || v_total_value_paisa::text || ':' || v_manifest_id::text,
    'UTF8'
  )), 'hex');

  update public.dispatch_manifest
  set total_weight_grams = v_total_weight_grams,
      manifest_sha256 = v_sha256,
      updated_at = now()
  where id = v_manifest_id;

  return jsonb_build_object(
    'id', v_manifest_id,
    'manifest_number', v_manifest_num,
    'courier_code', p_courier_code,
    'total_orders', v_order_count,
    'total_weight_grams', v_total_weight_grams,
    'total_value_paisa', v_total_value_paisa,
    'manifest_sha256', v_sha256,
    'status', 'draft'
  );
end;
$$;

grant execute on function app.office_create_dispatch_manifest(
  text, uuid[], text, text, text, integer[], integer[], text
) to authenticated;

-- 5.3 Seal dispatch manifest
create or replace function app.office_seal_dispatch_manifest(p_manifest_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role      public.app_role := app.assert_office();
  v_manifest  public.dispatch_manifest;
begin
  select * into v_manifest from public.dispatch_manifest where id = p_manifest_id for update;
  if v_manifest.id is null then
    raise exception using errcode = '22023', message = 'dispatch manifest not found';
  end if;

  if v_manifest.status <> 'draft' then
    raise exception using errcode = '22023', message = 'manifest is already ' || v_manifest.status;
  end if;

  perform app.set_purpose('seal dispatch manifest ' || v_manifest.manifest_number);

  update public.dispatch_manifest
  set status = 'sealed',
      sealed_at = now(),
      sealed_by = auth.uid(),
      updated_at = now()
  where id = p_manifest_id;

  return jsonb_build_object(
    'id', p_manifest_id,
    'manifest_number', v_manifest.manifest_number,
    'status', 'sealed',
    'sealed_at', now()
  );
end;
$$;

grant execute on function app.office_seal_dispatch_manifest(uuid) to authenticated;

-- 5.4 Handover dispatch manifest to courier
create or replace function app.office_handover_dispatch_manifest(
  p_manifest_id uuid,
  p_consignment_id text default null,
  p_driver_name text default null,
  p_driver_phone text default null,
  p_driver_cnic_last4 text default null,
  p_client_id uuid default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role      public.app_role := app.assert_office();
  v_manifest  public.dispatch_manifest;
begin
  select * into v_manifest from public.dispatch_manifest where id = p_manifest_id for update;
  if v_manifest.id is null then
    raise exception using errcode = '22023', message = 'dispatch manifest not found';
  end if;

  if v_manifest.status not in ('draft', 'sealed') then
    raise exception using errcode = '22023', message = 'manifest cannot be handed over from status ' || v_manifest.status;
  end if;

  perform app.set_purpose('handover dispatch manifest ' || v_manifest.manifest_number);

  update public.dispatch_manifest
  set status = 'in_transit',
      courier_consignment_id = coalesce(p_consignment_id, v_manifest.courier_consignment_id),
      courier_driver_name = coalesce(p_driver_name, v_manifest.courier_driver_name),
      courier_driver_phone = coalesce(p_driver_phone, v_manifest.courier_driver_phone),
      courier_driver_cnic_last4 = coalesce(p_driver_cnic_last4, v_manifest.courier_driver_cnic_last4),
      handed_over_at = coalesce(v_manifest.handed_over_at, now()),
      updated_at = now()
  where id = p_manifest_id;

  update public.dispatch_manifest_order
  set status = 'in_transit'
  where manifest_id = p_manifest_id and status = 'manifested';

  return jsonb_build_object(
    'id', p_manifest_id,
    'manifest_number', v_manifest.manifest_number,
    'status', 'in_transit',
    'handed_over_at', now()
  );
end;
$$;

grant execute on function app.office_handover_dispatch_manifest(
  uuid, text, text, text, text, uuid
) to authenticated;

-- 5.5 List dispatch manifests
create or replace function app.office_list_dispatch_manifests(p_limit integer default 50)
returns table (
  id uuid,
  manifest_number text,
  courier_code text,
  courier_consignment_id text,
  courier_driver_name text,
  courier_driver_phone text,
  courier_driver_cnic_last4 text,
  status text,
  total_orders integer,
  total_weight_grams integer,
  total_value_paisa bigint,
  sealed_at timestamptz,
  handed_over_at timestamptz,
  manifest_sha256 text,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_office();

  return query
  select
    dm.id,
    dm.manifest_number,
    dm.courier_code,
    dm.courier_consignment_id,
    dm.courier_driver_name,
    dm.courier_driver_phone,
    dm.courier_driver_cnic_last4,
    dm.status,
    dm.total_orders,
    dm.total_weight_grams,
    dm.total_value_paisa,
    dm.sealed_at,
    dm.handed_over_at,
    dm.manifest_sha256,
    dm.created_at
  from public.dispatch_manifest dm
  order by dm.created_at desc
  limit greatest(1, least(p_limit, 200));
end;
$$;

grant execute on function app.office_list_dispatch_manifests(integer) to authenticated;

-- 5.6 Get single dispatch manifest with sanitized order details (Zero Supplier Leakage H-01/H-05)
create or replace function app.office_get_dispatch_manifest(p_manifest_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role     public.app_role := app.assert_office();
  v_manifest record;
  v_orders   jsonb;
begin
  select
    dm.id,
    dm.manifest_number,
    dm.courier_code,
    dm.courier_consignment_id,
    dm.courier_driver_name,
    dm.courier_driver_phone,
    dm.courier_driver_cnic_last4,
    dm.status,
    dm.total_orders,
    dm.total_weight_grams,
    dm.total_value_paisa,
    dm.sealed_at,
    dm.handed_over_at,
    dm.manifest_sha256,
    dm.created_at
  into v_manifest
  from public.dispatch_manifest dm
  where dm.id = p_manifest_id;

  if v_manifest.id is null then
    return null;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'order_id', dmo.order_id,
      'order_number', 'ORD-' || lpad(so.id::text, 8, '0'),
      'salon_name', s.name,
      'salon_address', s.address,
      'salon_phone', s.phone,
      'box_count', dmo.box_count,
      'weight_grams', dmo.weight_grams,
      'order_total_paisa', so.total_paisa,
      'status', dmo.status
    ) order by dmo.added_at asc
  ), '[]'::jsonb)
  into v_orders
  from public.dispatch_manifest_order dmo
  join public.sales_order so on so.id = dmo.order_id
  join public.salon s on s.id = so.salon_id
  where dmo.manifest_id = p_manifest_id;

  return jsonb_build_object(
    'id', v_manifest.id,
    'manifest_number', v_manifest.manifest_number,
    'courier_code', v_manifest.courier_code,
    'courier_consignment_id', v_manifest.courier_consignment_id,
    'courier_driver_name', v_manifest.courier_driver_name,
    'courier_driver_phone', v_manifest.courier_driver_phone,
    'courier_driver_cnic_last4', v_manifest.courier_driver_cnic_last4,
    'status', v_manifest.status,
    'total_orders', v_manifest.total_orders,
    'total_weight_grams', v_manifest.total_weight_grams,
    'total_value_paisa', v_manifest.total_value_paisa,
    'sealed_at', v_manifest.sealed_at,
    'handed_over_at', v_manifest.handed_over_at,
    'manifest_sha256', v_manifest.manifest_sha256,
    'created_at', v_manifest.created_at,
    'orders', v_orders
  );
end;
$$;

grant execute on function app.office_get_dispatch_manifest(uuid) to authenticated;
