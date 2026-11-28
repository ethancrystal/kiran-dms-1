-- Minimal coherent scope (MJ's descope of 2026-11-27), slice M2: issuing an invoice on a confirmed order.
--
-- One transaction, one office action (owner or manager at AAL2): the gapless number, the sale stock movement out of
-- a warehouse for every line, the invoice (its installments and its issue-time snapshot are written by the
-- invoice's own triggers, as for a delivery), and the order's move to `invoiced`. Idempotent on client_id.
--
-- The delivery path is untouched. The two are exclusive by state: issuance needs `confirmed`, and an order that has
-- a delivery is refused here; the transition guard does not let an invoiced order be delivered.

create or replace function app.office_issue_order_invoice(p_client_id uuid, p_order_id uuid, p_from_location_id uuid)
returns public.invoice
language plpgsql security definer set search_path = '' as $$
declare
  v_role  public.app_role := app.assert_office();
  o       public.sales_order;
  loc     public.stock_location;
  inv     public.invoice;
  v_short text;
begin
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'issuing an invoice needs a client_id (idempotency key, H-08)';
  end if;
  -- A replay returns the invoice this key issued, to the office user who issued it, whatever the order has done since.
  select * into inv from public.invoice where issue_client_id = p_client_id;
  if inv.id is not null then
    if inv.issued_by = auth.uid() and inv.order_id = p_order_id then
      return inv;
    end if;
    raise exception using errcode = '23505', message = 'client_id already used with different content';
  end if;
  select * into o from public.sales_order where id = p_order_id for update;
  if o.id is null then
    raise exception using errcode = '22023', message = 'unknown order';
  end if;
  if o.status <> 'confirmed' then
    raise exception using errcode = '22023', message = 'only a confirmed order is invoiced (ORD-03)';
  end if;
  if exists (select 1 from public.delivery d where d.order_id = o.id) then
    raise exception using errcode = '22023', message = 'this order has a delivery, and a delivery issues its own invoice';
  end if;
  select * into loc from public.stock_location where id = p_from_location_id;
  if loc.id is null or not loc.active then
    raise exception using errcode = '22023', message = 'unknown or inactive stock location';
  end if;
  if loc.kind <> 'warehouse' then
    raise exception using errcode = '22023', message = 'an order is invoiced out of a warehouse';
  end if;
  -- Every line must be available at the warehouse: on hand, less what pending issues promise out of it. Nothing is
  -- written before this check; control.stock_movement_guard refuses a movement below zero a second time.
  select string_agg(k.code || ' (' || l.qty || ' wanted, ' || (app.on_hand(loc.id, l.sku_id) - app.pending_out(loc.id, l.sku_id)) || ' available)', ', ' order by l.line_no)
    into v_short
  from public.sales_order_line l
  join public.sku k on k.id = l.sku_id
  where l.order_id = o.id and app.on_hand(loc.id, l.sku_id) - app.pending_out(loc.id, l.sku_id) < l.qty;
  if v_short is not null then
    raise exception using errcode = '23514', message = 'insufficient stock at the warehouse: ' || v_short;
  end if;
  -- Lock order (as in app.finalise_delivery): the per-salon payment lock comes before the first audited write, so an
  -- invoice and a payment of one salon are always ordered by issue time.
  perform pg_advisory_xact_lock(hashtextextended('payment:' || o.salon_id::text, 0));
  perform app.set_purpose('order invoiced');
  insert into public.stock_movement (client_id, sku_id, qty, from_location_id, kind, source_type, source_id, actor_id)
  select gen_random_uuid(), l.sku_id, l.qty, loc.id, 'sale', 'order', o.id, auth.uid()
  from public.sales_order_line l where l.order_id = o.id;
  -- The attribution stamps as a delivery's invoice carries them: the order's assigned rep (D-31) and that rep's rate
  -- now (D-38). Nobody handed goods over, so delivered_by stays empty.
  insert into public.invoice (number, order_id, salon_id, rep_id, plan, subtotal_paisa, discount_paisa, total_paisa,
                              issued_by, commission_rep_id, commission_rate_bp, issue_client_id)
  values (app.next_doc_number('INV'), o.id, o.salon_id, coalesce(o.assigned_rep_id, o.rep_id), o.plan,
          o.subtotal_paisa, o.discount_paisa, o.total_paisa, auth.uid(), o.assigned_rep_id,
          app.commission_rate_for(o.assigned_rep_id, o.salon_id), p_client_id)
  returning * into inv;
  update public.sales_order set status = 'invoiced', invoiced_at = now() where id = o.id;
  -- PIP-05: an issued order keeps the last purchase per product group (basis orders), as a delivery does.
  insert into public.cycle_estimate as c (salon_id, product_group_id, last_order_on, basis, basis_orders, set_by)
  select distinct o.salon_id, p.product_group_id, app.karachi_today(), 'orders'::public.cycle_basis, 1, auth.uid()
  from public.sales_order_line l join public.sku k on k.id = l.sku_id join public.product p on p.id = k.product_id
  where l.order_id = o.id
  on conflict (salon_id, product_group_id) do update
    set last_order_on = greatest(c.last_order_on, excluded.last_order_on), basis = 'orders',
        basis_orders = case when c.basis = 'orders' then c.basis_orders + 1 else 1 end,
        set_by = excluded.set_by, set_at = now();
  return inv;
end $$;

comment on function app.office_issue_order_invoice(uuid, uuid, uuid) is
  'Minimal scope, 2026-11-27 (ORD-04, ORD-05, INV-03). Owner or manager at AAL2. Confirmed order, no delivery: writes the sale movement out of the warehouse, the invoice (number, installments, snapshot) and moves the order to invoiced, in one transaction. Idempotent on p_client_id.';

revoke all on function app.office_issue_order_invoice(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app.office_issue_order_invoice(uuid, uuid, uuid) to authenticated;
