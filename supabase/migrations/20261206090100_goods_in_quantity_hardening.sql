-- =============================================================================
-- Kiran DMS · migration 20261206090100 · Goods-in aggregated quantity guard
-- Forward-only hardening of app.office_receive_stock so duplicate SKU lines in
-- a single batch cannot sum past the 1..100,000 unit bound and trigger an
-- unhandled integer overflow or check violation at insert time.
-- =============================================================================

create or replace function app.office_receive_stock(
  p_client_id uuid, p_location_id uuid, p_lines jsonb, p_reason text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role  public.app_role := app.assert_office();
  v_loc   public.stock_location;
  v_line  record;
  v_units bigint := 0;
  v_lines integer := 0;
begin
  if p_client_id is null then
    perform app.raise_denied('a client id is required for a receipt batch');
  end if;
  if p_reason is null or length(btrim(p_reason)) < 4 or length(p_reason) > 300 then
    perform app.raise_denied('a receipt needs a reason of 4 to 300 characters');
  end if;
  select * into v_loc from public.stock_location where id = p_location_id;
  if v_loc.id is null or not v_loc.active or v_loc.kind <> 'warehouse' then
    perform app.raise_denied('stock is received into an active warehouse');
  end if;
  if exists (select 1 from public.stock_movement m
             where m.source_type = 'stock_receipt' and m.source_id = p_client_id) then
    return jsonb_build_object('replay', true, 'client_id', p_client_id);
  end if;
  for v_line in select sku_id, qty from app.parse_lines(p_lines, false) loop
    if v_line.qty < 1 or v_line.qty > 100000 then
      raise exception using errcode = '22023',
        message = 'each SKU receipt quantity must be a whole number from 1 to 100000';
    end if;
    insert into public.stock_movement
      (client_id, sku_id, qty, to_location_id, kind, source_type, source_id, reason, actor_id)
    values
      (gen_random_uuid(), v_line.sku_id, v_line.qty::integer, p_location_id, 'receipt',
       'stock_receipt', p_client_id, p_reason, auth.uid());
    v_units := v_units + v_line.qty;
    v_lines := v_lines + 1;
  end loop;
  perform app.set_purpose('office stock receipt ' || p_client_id::text);
  return jsonb_build_object('replay', false, 'lines', v_lines, 'units', v_units);
exception
  when unique_violation then
    -- A replayed or concurrent call recorded this batch first (H-08): report, change nothing.
    return jsonb_build_object('replay', true, 'client_id', p_client_id);
end $$;
