-- Anonymous receipt attribution and quantity-blind catalogue availability.
-- All physical stock remains in the canonical append-only stock_movement ledger.

alter table public.stock_movement
  add column source_alias text,
  add column received_on date,
  add column operational_note text;

alter table public.stock_movement
  add constraint stock_movement_source_alias_shape
    check (source_alias is null or source_alias ~ '^Supplier [1-9][0-9]{0,2}$'),
  add constraint stock_movement_operational_note_shape
    check (operational_note is null or operational_note in
      ('quantity_verified', 'packaging_checked', 'storage_checked')),
  add constraint stock_movement_receipt_metadata_shape
    check (
      (source_alias is null and received_on is null and operational_note is null)
      or (
        source_alias is not null
        and received_on is not null
        and kind = 'receipt'
        and source_type = 'stock_receipt'
        and to_location_id is not null
      )
    );

drop function app.office_receive_stock(uuid, uuid, jsonb, text);

create function app.office_receive_stock(
  p_client_id uuid,
  p_location_id uuid,
  p_lines jsonb,
  p_source_alias text,
  p_received_on date,
  p_operational_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loc public.stock_location;
  v_line record;
  v_units bigint := 0;
  v_lines integer := 0;
begin
  perform app.assert_office();

  if p_client_id is null then
    perform app.raise_denied('a client id is required for a receipt batch');
  end if;
  if p_source_alias is null or p_source_alias !~ '^Supplier [1-9][0-9]{0,2}$' then
    perform app.raise_denied('choose an anonymous source alias such as Supplier 1');
  end if;
  if p_received_on is null or p_received_on > current_date then
    perform app.raise_denied('received date must be today or earlier');
  end if;
  if p_operational_note is not null and p_operational_note not in
      ('quantity_verified', 'packaging_checked', 'storage_checked') then
    perform app.raise_denied('choose an allowed operational note');
  end if;

  select * into v_loc
  from public.stock_location
  where id = p_location_id
  for update;
  if v_loc.id is null or not v_loc.active or v_loc.kind <> 'warehouse' then
    perform app.raise_denied('stock is received into an active warehouse');
  end if;

  if exists (
    select 1
    from public.stock_movement m
    where m.source_type = 'stock_receipt'
      and m.source_id = p_client_id
  ) then
    return jsonb_build_object('replay', true, 'client_id', p_client_id);
  end if;

  for v_line in
    select sku_id, qty from app.parse_lines(p_lines, false)
  loop
    insert into public.stock_movement
      (client_id, sku_id, qty, to_location_id, kind, source_type, source_id,
       reason, actor_id, source_alias, received_on, operational_note)
    values
      (gen_random_uuid(), v_line.sku_id, v_line.qty, p_location_id, 'receipt',
       'stock_receipt', p_client_id, 'anonymous goods receipt', auth.uid(),
       p_source_alias, p_received_on, p_operational_note);
    v_units := v_units + v_line.qty;
    v_lines := v_lines + 1;
  end loop;

  if v_lines = 0 then
    perform app.raise_denied('a receipt needs at least one SKU line');
  end if;

  perform app.set_purpose('anonymous stock receipt ' || p_client_id::text);
  return jsonb_build_object('replay', false, 'lines', v_lines, 'units', v_units);
exception
  when unique_violation then
    return jsonb_build_object('replay', true, 'client_id', p_client_id);
end
$$;

create function app.office_stock_receipt_report(p_source_alias text default null)
returns table (
  receipt_id uuid,
  source_alias text,
  received_on date,
  warehouse_id uuid,
  sku_id uuid,
  qty integer,
  actor_id uuid,
  operational_note text,
  recorded_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.assert_office();
  if p_source_alias is not null and p_source_alias !~ '^Supplier [1-9][0-9]{0,2}$' then
    perform app.raise_denied('choose a valid anonymous source alias');
  end if;
  return query
    select m.source_id, m.source_alias, m.received_on, m.to_location_id,
           m.sku_id, m.qty, m.actor_id, m.operational_note, m.created_at
    from public.stock_movement m
    where m.source_type = 'stock_receipt'
      and m.source_alias is not null
      and (p_source_alias is null or m.source_alias = p_source_alias)
    order by m.created_at desc, m.source_id, m.sku_id
    limit 500;
end
$$;

drop function app.my_bag();
create function app.my_bag()
returns table (sku_id uuid, code text, variant text, in_stock boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.user_role() <> 'rep' or not app.self_ok() or app.my_bag_id() is null then
    return;
  end if;
  return query
    select s.id, s.code, s.variant, app.on_hand(app.my_bag_id(), s.id) > 0
    from public.sku s
    where s.active and app.on_hand(app.my_bag_id(), s.id) > 0
    order by s.code;
end
$$;

drop function app.warehouse_availability();
create function app.warehouse_availability()
returns table (sku_id uuid, code text, in_stock boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.user_role() = 'rep' then
    if not app.self_ok() then
      return;
    end if;
  else
    perform app.assert_office();
  end if;
  return query
    select s.id, s.code,
           coalesce(sum(app.on_hand(l.id, s.id) - app.pending_out(l.id, s.id)), 0) > 0
    from public.sku s
    left join public.stock_location l on l.kind = 'warehouse' and l.active
    where s.active
      and (l.id is null or app.self_ok())
    group by s.id, s.code
    order by s.code;
end
$$;

create function app.office_warehouse_availability()
returns table (sku_id uuid, code text, available bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.assert_office();
  return query
    select s.id, s.code,
           greatest(0, coalesce(sum(app.on_hand(l.id, s.id) - app.pending_out(l.id, s.id)), 0))::bigint
    from public.sku s
    left join public.stock_location l on l.kind = 'warehouse' and l.active
    where s.active
    group by s.id, s.code
    order by s.code;
end
$$;

drop function app.rep_catalogue_availability();
create function app.rep_catalogue_availability()
returns table (
  sku_id uuid,
  code text,
  variant text,
  unit text,
  size_value numeric,
  brand_label text,
  product_name text,
  group_name text,
  list_price_paisa bigint,
  in_stock boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.user_role() = 'rep' then
    if not app.self_ok() then
      perform app.raise_denied('catalogue availability requires an approved device');
    end if;
  else
    perform app.assert_office();
  end if;
  return query
    select k.id, k.code, k.variant, k.unit, k.size_value, p.brand_label, p.name, g.name, k.list_price_paisa,
           coalesce((
             select sum(app.on_hand(l.id, k.id) - app.pending_out(l.id, k.id))
             from public.stock_location l
             where l.kind = 'warehouse' and l.active
           ), 0) > 0
    from public.sku k
    join public.product p on p.id = k.product_id
    join public.product_group g on g.id = p.product_group_id
    where k.active and p.active and k.list_price_paisa is not null
    order by p.name, k.code;
end
$$;

drop function app.salon_catalogue();
create function app.salon_catalogue()
returns table (
  product_id uuid,
  brand_label text,
  product_name text,
  description text,
  image_path text,
  group_name text,
  sku_id uuid,
  code text,
  variant text,
  unit text,
  size_value numeric,
  price_paisa bigint,
  own_price boolean,
  in_stock boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_salon uuid := app.assert_salon_member();
begin
  return query
    select p.id, p.brand_label, p.name, p.description, p.image_path, g.name, k.id, k.code,
           k.variant, k.unit, k.size_value, coalesce(x.price, k.list_price_paisa),
           x.price is not null,
           exists (
             select 1
             from public.stock_location l
             where l.kind = 'warehouse' and l.active
               and app.on_hand(l.id, k.id) > 0
           )
    from public.sku k
    join public.product p on p.id = k.product_id
    join public.product_group g on g.id = p.product_group_id
    cross join lateral (select app.salon_price(v_salon, k.id) as price) x
    where k.active and p.active and k.list_price_paisa is not null
    order by p.name, k.code, k.id
    limit 1000;
end
$$;

create or replace function app.record_count(
  p_client_id uuid,
  p_location_id uuid,
  p_kind public.stock_count_kind,
  p_counted jsonb,
  p_counted_at_client timestamptz default null
)
returns public.stock_count
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v public.stock_count;
  v_loc public.stock_location;
  v_lines jsonb;
  v_var integer;
begin
  select * into v from public.stock_count where client_id = p_client_id;
  if v.id is not null then
    if v.counted_by = auth.uid() then
      if v_role = 'rep' then
        v.lines := '[]'::jsonb;
        v.variance_units := 0;
      end if;
      return v;
    end if;
    raise exception using errcode = '23505', message = 'client_id already used';
  end if;
  select * into v_loc from public.stock_location where id = p_location_id;
  if v_loc.id is null then raise exception using errcode = '22023', message = 'unknown location'; end if;
  if v_role = 'rep' then
    if p_kind <> 'daily_close' or v_loc.id is distinct from app.my_bag_id() then
      perform app.raise_denied('reps record only the daily close of their own bag');
    end if;
  else
    perform app.assert_office();
    if p_kind = 'daily_close' then
      perform app.raise_denied('only reps record a daily close');
    end if;
  end if;
  with counted as (select x.sku_id, x.qty from app.parse_lines(p_counted, true) x),
       skus as (
         select c.sku_id from counted c
         union
         select m.sku_id from public.stock_movement m
         where m.to_location_id = p_location_id or m.from_location_id = p_location_id
       ),
       l as (
         select s.sku_id, app.on_hand(p_location_id, s.sku_id) as expected,
                coalesce((select c.qty from counted c where c.sku_id = s.sku_id), 0) as counted
         from skus s
       )
  select coalesce(
           jsonb_agg(jsonb_build_object('sku_id', l.sku_id, 'expected', l.expected, 'counted', l.counted)
                     order by l.sku_id) filter (where l.expected <> 0 or l.counted <> 0),
           '[]'::jsonb
         ),
         coalesce(sum(abs(l.counted - l.expected)), 0)::integer
    into v_lines, v_var
    from l;
  perform app.set_purpose('stock count: ' || p_kind::text);
  insert into public.stock_count
    (client_id, location_id, kind, counted_by, lines, variance_units, counted_at_client)
  values
    (p_client_id, p_location_id, p_kind, auth.uid(), v_lines, v_var, p_counted_at_client)
  returning * into v;
  if v_role = 'rep' then
    v.lines := '[]'::jsonb;
    v.variance_units := 0;
  end if;
  return v;
end
$$;

create or replace function app.rep_check_in(
  p_counted jsonb default '[]'::jsonb,
  p_lat numeric default null,
  p_lng numeric default null,
  p_at_client timestamptz default null
)
returns public.rep_day
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v public.rep_day;
begin
  if v_role <> 'rep' then perform app.raise_denied('only reps check in'); end if;
  if p_counted is not null and jsonb_typeof(p_counted) <> 'array' then
    perform app.raise_denied('shift check-in does not accept stock counts');
  end if;
  if p_counted is not null and jsonb_array_length(p_counted) > 0 then
    perform app.raise_denied('shift check-in does not accept stock counts');
  end if;
  select * into v from public.rep_day where rep_id = auth.uid() and day = app.karachi_today();
  if v.id is not null then
    if v.status = 'open' then
      v.bag_lines := '[]'::jsonb;
      v.bag_variance_units := 0;
      return v;
    end if;
    perform app.raise_denied('today''s day is already closed');
  end if;
  if exists (
    select 1 from public.rep_day d
    where d.rep_id = auth.uid() and d.status = 'open' and d.day < app.karachi_today()
  ) then
    perform app.raise_denied('an earlier day is still open; close it or ask the office to close it (PIP-09)');
  end if;
  perform app.set_purpose('rep checked in');
  insert into public.rep_day (rep_id, day, check_in_at_client, check_in_lat, check_in_lng, bag_lines, bag_variance_units)
  values (auth.uid(), app.karachi_today(), p_at_client, p_lat, p_lng, '[]'::jsonb, 0)
  returning * into v;
  return v;
end
$$;

create or replace function app.rep_check_out(p_at_client timestamptz default null)
returns public.rep_day
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v public.rep_day;
begin
  if v_role <> 'rep' then perform app.raise_denied('only reps check out'); end if;
  select * into v from public.rep_day where rep_id = auth.uid() and day = app.karachi_today() for update;
  if v.id is null then perform app.raise_denied('no day to close: check in first'); end if;
  if v.status = 'open' then
    perform app.set_purpose('rep checked out');
    update public.rep_day
       set status = 'closed', check_out_at = now(), check_out_at_client = p_at_client, closed_by = auth.uid()
     where id = v.id returning * into v;
  end if;
  v.bag_lines := '[]'::jsonb;
  v.bag_variance_units := 0;
  return v;
end
$$;

drop function app.my_day();
create function app.my_day()
returns table (id uuid, day date, status public.rep_day_status, check_in_at timestamptz, visits integer)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.day, d.status, d.check_in_at,
         (select count(*)::integer from public.visit v where v.rep_day_id = d.id)
  from public.rep_day d
  where app.self_ok() and app.user_role() = 'rep' and d.rep_id = auth.uid() and d.day = app.karachi_today()
$$;

drop policy stock_movement_select on public.stock_movement;
create policy stock_movement_select on public.stock_movement for select to authenticated
  using ((select app.is_office()));

drop policy stock_issue_select on public.stock_issue;
create policy stock_issue_select on public.stock_issue for select to authenticated
  using ((select app.is_office()));

drop policy stock_count_select on public.stock_count;
create policy stock_count_select on public.stock_count for select to authenticated
  using ((select app.is_office()));

revoke all on function app.office_receive_stock(uuid, uuid, jsonb, text, date, text) from public, anon, authenticated, service_role;
revoke all on function app.office_stock_receipt_report(text) from public, anon, authenticated, service_role;
revoke all on function app.my_bag() from public, anon, authenticated, service_role;
revoke all on function app.warehouse_availability() from public, anon, authenticated, service_role;
revoke all on function app.office_warehouse_availability() from public, anon, authenticated, service_role;
revoke all on function app.rep_catalogue_availability() from public, anon, authenticated, service_role;
revoke all on function app.salon_catalogue() from public, anon, authenticated, service_role;
revoke all on function app.record_count(uuid, uuid, public.stock_count_kind, jsonb, timestamptz) from public, anon, authenticated, service_role;
revoke all on function app.rep_check_in(jsonb, numeric, numeric, timestamptz) from public, anon, authenticated, service_role;
revoke all on function app.rep_check_out(timestamptz) from public, anon, authenticated, service_role;
revoke all on function app.my_day() from public, anon, authenticated, service_role;

grant execute on function app.office_receive_stock(uuid, uuid, jsonb, text, date, text) to authenticated;
grant execute on function app.office_stock_receipt_report(text) to authenticated;
grant execute on function app.my_bag() to authenticated;
grant execute on function app.warehouse_availability() to authenticated;
grant execute on function app.office_warehouse_availability() to authenticated;
grant execute on function app.rep_catalogue_availability() to authenticated;
grant execute on function app.salon_catalogue() to authenticated;
grant execute on function app.record_count(uuid, uuid, public.stock_count_kind, jsonb, timestamptz) to authenticated;
grant execute on function app.rep_check_in(jsonb, numeric, numeric, timestamptz) to authenticated;
grant execute on function app.rep_check_out(timestamptz) to authenticated;
grant execute on function app.my_day() to authenticated;

revoke select on public.rep_day from authenticated;
grant select (id, rep_id, day, status, check_in_at, check_in_at_client, check_in_lat, check_in_lng,
              check_out_at, check_out_at_client, closed_by, close_reason, created_at)
  on public.rep_day to authenticated;

comment on function app.office_receive_stock(uuid, uuid, jsonb, text, date, text) is
  'INV-03. Receives actual whole units into an active warehouse, with anonymous source alias and idempotent batch id; quantity remains in the canonical append-only stock ledger.';
comment on function app.office_stock_receipt_report(text) is
  'Owner/Manager AAL2 report of anonymous stock receipt rows, grouped by the canonical receipt batch id and filterable by alias.';
comment on function app.warehouse_availability() is
  'Quantity-blind live warehouse availability for approved reps; office callers must use an AAL2-gated exact-count function.';
comment on function app.office_warehouse_availability() is
  'Owner/Manager AAL2 exact available units derived from the stock ledger.';
comment on function app.rep_catalogue_availability() is
  'Shared Rep catalogue with permitted price and boolean live availability only; never returns internal stock quantities.';
comment on function app.salon_catalogue() is
  'Salon catalogue with its assigned or list price and boolean live availability only; no quantity, low-stock threshold, location or movement.';
