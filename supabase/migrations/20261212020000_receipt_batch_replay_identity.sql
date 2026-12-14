-- Bind each receipt batch id to one complete immutable receipt identity.
-- Serialize calls using the batch id before inspecting or writing its movements.
create or replace function app.office_receive_stock(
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
  v_lines jsonb;
  v_existing_lines jsonb;
  v_existing_count integer;
  v_metadata_matches boolean;
  v_units bigint := 0;
  v_line_count integer := 0;
begin
  perform app.assert_office();

  if p_client_id is null then
    perform app.raise_denied('a client id is required for a receipt batch');
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('stock-receipt-client:' || p_client_id::text, 0)
  );

  select jsonb_agg(
           jsonb_build_object('sku_id', parsed.sku_id, 'qty', parsed.qty)
           order by parsed.sku_id
         ),
         coalesce(sum(parsed.qty), 0)::bigint,
         count(*)::integer
    into v_lines, v_units, v_line_count
    from app.parse_lines(p_lines, false) parsed;

  select count(*)::integer,
         coalesce(
           jsonb_agg(jsonb_build_object('sku_id', m.sku_id, 'qty', m.qty) order by m.sku_id),
           '[]'::jsonb
         ),
         coalesce(
           bool_and(
             m.source_alias is not distinct from p_source_alias
             and m.to_location_id is not distinct from p_location_id
             and m.received_on is not distinct from p_received_on
             and m.operational_note is not distinct from p_operational_note
             and m.actor_id is not distinct from auth.uid()
             and m.kind = 'receipt'
             and m.from_location_id is null
             and m.reason = 'anonymous goods receipt'
           ),
           false
         )
    into v_existing_count, v_existing_lines, v_metadata_matches
    from public.stock_movement m
   where m.source_type = 'stock_receipt'
     and m.source_id = p_client_id;

  if v_existing_count > 0 then
    if v_metadata_matches and v_existing_lines = v_lines then
      return jsonb_build_object('replay', true, 'client_id', p_client_id);
    end if;
    return jsonb_build_object('replay', false, 'conflict', true, 'client_id', p_client_id);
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

  -- The audit trigger snapshots app.purpose on each stock_movement insert.
  perform app.set_purpose('anonymous stock receipt ' || p_client_id::text);

  for v_line in
    select (line.value ->> 'sku_id')::uuid as sku_id,
           (line.value ->> 'qty')::bigint as qty
      from jsonb_array_elements(v_lines) line(value)
     order by (line.value ->> 'sku_id')::uuid
  loop
    insert into public.stock_movement
      (client_id, sku_id, qty, to_location_id, kind, source_type, source_id,
       reason, actor_id, source_alias, received_on, operational_note)
    values
      (gen_random_uuid(), v_line.sku_id, v_line.qty, p_location_id, 'receipt',
       'stock_receipt', p_client_id, 'anonymous goods receipt', auth.uid(),
       p_source_alias, p_received_on, p_operational_note);
  end loop;

  return jsonb_build_object(
    'replay', false,
    'lines', v_line_count,
    'units', v_units
  );
end
$$;

comment on function app.office_receive_stock(uuid, uuid, jsonb, text, date, text) is
  'INV-03. Receives whole units into an active warehouse. The batch id is serialized and bound to the exact actor, anonymous alias, warehouse, received date, note and normalized SKU/quantity set; identical retries replay, changed facts conflict without writes.';