-- =============================================================================
-- Kiran DMS · migration 20261128160000 · Returns, Quarantine Stock & Credit Notes
-- Requirements: ORD-06 (returns & credit notes), CTL-12 (quarantine locations & inspection)
-- Decisions: D-32, D-37, D-41. Docs: 03 §ORD-06, 04, 10 §INV-03, 13 §CTL-12.
--
-- Conforms to hard rules H-01..H-27:
--  - RLS enabled & forced on all tables; deny by default.
--  - Operations in app.* with search_path = '' and SECURITY DEFINER.
--  - Integer paisa arithmetic (bigint).
--  - Immutable/append-only tables guarded with control.forbid_mutation().
--  - Audit triggers posting SHA-256 hash chains.
-- =============================================================================

-- ------------------------------------------------------------------ tables ----

alter table control.doc_counter drop constraint if exists doc_counter_doc_type_check;
alter table control.doc_counter add constraint doc_counter_doc_type_check
  check (doc_type in ('INV', 'R', 'CN', 'WO', 'RET', 'CRN'));

create table if not exists public.stock_return (
  id                     uuid primary key default gen_random_uuid(),
  number                 text not null unique check (number ~ '^RET-[0-9]{2}-[0-9]{6}$'),
  client_id              uuid not null unique,
  salon_id               uuid not null references public.salon (id),
  invoice_id             uuid references public.invoice (id),
  order_id               uuid references public.sales_order (id),
  warehouse_id           uuid not null references public.stock_location (id),
  quarantine_location_id uuid references public.stock_location (id),
  status                 text not null default 'received' check (status in ('received', 'inspected', 'approved', 'rejected')),
  reason                 text not null check (reason in ('damaged_on_delivery', 'expired_stock', 'wrong_item_sent', 'salon_rejected', 'quality_defect', 'overstock_return', 'other')),
  notes                  text check (length(notes) <= 500),
  photo_url              text check (photo_url is null or length(photo_url) <= 1000),
  total_credit_paisa     bigint not null default 0 check (total_credit_paisa >= 0),
  credit_note_id         uuid,
  recorded_by            uuid not null references public.user_profile (id),
  recorded_at            timestamptz not null default now(),
  inspected_by           uuid references public.user_profile (id),
  inspected_at           timestamptz
);

create index if not exists stock_return_salon_idx on public.stock_return (salon_id, recorded_at desc);
create index if not exists stock_return_invoice_idx on public.stock_return (invoice_id);

create table if not exists public.stock_return_line (
  id               uuid primary key default gen_random_uuid(),
  return_id        uuid not null references public.stock_return (id),
  line_no          integer not null check (line_no > 0),
  sku_id           uuid not null references public.sku (id),
  qty              integer not null check (qty > 0),
  unit_price_paisa bigint not null check (unit_price_paisa >= 0),
  line_total_paisa bigint not null check (line_total_paisa = qty * unit_price_paisa),
  condition        text not null check (condition in ('good_condition', 'damaged', 'expired', 'wrong_item')),
  resolution       text not null default 'pending' check (resolution in ('pending', 'restocked_warehouse', 'quarantined', 'written_off', 'rejected')),
  movement_id      uuid references public.stock_movement (id),
  notes            text check (length(notes) <= 300)
);

create index if not exists stock_return_line_return_idx on public.stock_return_line (return_id, line_no);
create index if not exists stock_return_line_sku_idx on public.stock_return_line (sku_id);

create table if not exists public.credit_note (
  id          uuid primary key default gen_random_uuid(),
  number      text not null unique check (number ~ '^CRN-[0-9]{2}-[0-9]{6}$'),
  client_id   uuid not null unique,
  salon_id    uuid not null references public.salon (id),
  invoice_id  uuid references public.invoice (id),
  return_id   uuid references public.stock_return (id),
  amount_paisa bigint not null check (amount_paisa > 0),
  reason      text not null check (length(btrim(reason)) between 3 and 300),
  approval_id uuid references control.approval_request (id),
  issued_by   uuid not null references public.user_profile (id),
  issued_at   timestamptz not null default now()
);

create index if not exists credit_note_salon_idx on public.credit_note (salon_id, issued_at desc);
create index if not exists credit_note_invoice_idx on public.credit_note (invoice_id);

create table if not exists public.credit_note_allocation (
  id             uuid primary key default gen_random_uuid(),
  credit_note_id uuid not null references public.credit_note (id),
  installment_id uuid not null references public.installment (id),
  amount_paisa   bigint not null check (amount_paisa > 0),
  created_at     timestamptz not null default now()
);

create index if not exists credit_note_allocation_inst_idx on public.credit_note_allocation (installment_id);
create index if not exists credit_note_allocation_crn_idx on public.credit_note_allocation (credit_note_id);

-- RLS & Security triggers
alter table public.stock_return enable row level security;
alter table public.stock_return force row level security;

alter table public.stock_return_line enable row level security;
alter table public.stock_return_line force row level security;

alter table public.credit_note enable row level security;
alter table public.credit_note force row level security;

alter table public.credit_note_allocation enable row level security;
alter table public.credit_note_allocation force row level security;

-- Deny-by-default for application roles (writes through SECURITY DEFINER RPCs)
create policy deny_all on public.stock_return for all using (false);
create policy deny_all on public.stock_return_line for all using (false);
create policy deny_all on public.credit_note for all using (false);
create policy deny_all on public.credit_note_allocation for all using (false);

revoke all on public.stock_return, public.stock_return_line, public.credit_note, public.credit_note_allocation
  from public, anon, authenticated, service_role;

-- Guards: financial ledgers (credit_note, credit_note_allocation) forbid update/delete.
-- Lifecycle records (stock_return, stock_return_line) freeze identity columns and forbid delete.
create or replace function control.stock_return_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '42501', message = 'stock returns cannot be deleted';
  elsif tg_op = 'UPDATE' then
    if new.id <> old.id or new.number <> old.number or new.client_id <> old.client_id
       or new.salon_id <> old.salon_id or new.warehouse_id <> old.warehouse_id
       or new.recorded_by <> old.recorded_by or new.recorded_at <> old.recorded_at then
      raise exception using errcode = '42501', message = 'stock return identity is immutable';
    end if;
  end if;
  return new;
end $$;

create or replace function control.stock_return_line_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '42501', message = 'stock return lines cannot be deleted';
  elsif tg_op = 'UPDATE' then
    if new.id <> old.id or new.return_id <> old.return_id or new.line_no <> old.line_no
       or new.sku_id <> old.sku_id or new.qty <> old.qty
       or new.unit_price_paisa <> old.unit_price_paisa or new.line_total_paisa <> old.line_total_paisa then
      raise exception using errcode = '42501', message = 'stock return line identity is immutable';
    end if;
  end if;
  return new;
end $$;

create trigger stock_return_guard before update or delete on public.stock_return
  for each row execute function control.stock_return_guard();
create trigger no_truncate before truncate on public.stock_return
  for each statement execute function control.forbid_mutation();

create trigger stock_return_line_guard before update or delete on public.stock_return_line
  for each row execute function control.stock_return_line_guard();
create trigger no_truncate before truncate on public.stock_return_line
  for each statement execute function control.forbid_mutation();

create trigger append_only before update or delete on public.credit_note
  for each row execute function control.forbid_mutation();
create trigger no_truncate before truncate on public.credit_note
  for each statement execute function control.forbid_mutation();

create trigger append_only before update or delete on public.credit_note_allocation
  for each row execute function control.forbid_mutation();
create trigger no_truncate before truncate on public.credit_note_allocation
  for each statement execute function control.forbid_mutation();

-- Audit triggers
create trigger audit after insert or update or delete on public.stock_return
  for each row execute function control.audit_row();
create trigger audit after insert or update or delete on public.stock_return_line
  for each row execute function control.audit_row();
create trigger audit after insert or update or delete on public.credit_note
  for each row execute function control.audit_row();
create trigger audit after insert or update or delete on public.credit_note_allocation
  for each row execute function control.audit_row();


-- ------------------------------------------------- financial integration ----

-- Update app.installment_state to deduct credit note allocations
create or replace function app.installment_state(p_salon_id uuid)
returns table (
  installment_id uuid,
  invoice_id uuid,
  invoice_number text,
  seq integer,
  of_count integer,
  due_on date,
  amount_due_paisa bigint,
  paid_paisa bigint,
  remaining_paisa bigint,
  status text,
  issued_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select i.id, i.invoice_id, v.number, i.seq, i.of_count, i.due_on, i.amount_due_paisa,
         coalesce(a.paid, 0)::bigint,
         greatest(0, i.amount_due_paisa - coalesce(a.paid, 0) - coalesce(wo.written_off, 0) - coalesce(cn.credited, 0))::bigint,
         case when i.amount_due_paisa - coalesce(a.paid, 0) - coalesce(wo.written_off, 0) - coalesce(cn.credited, 0) <= 0 then 'paid'
              when i.due_on < app.karachi_today() then 'overdue'
              when coalesce(a.paid, 0) + coalesce(wo.written_off, 0) + coalesce(cn.credited, 0) > 0 then 'partial'
              else 'pending' end,
         v.issued_at
  from public.installment i
  join public.invoice v on v.id = i.invoice_id
  left join lateral (
    select sum(x.amount_paisa) paid
    from public.payment_allocation x
    where x.installment_id = i.id
      and not exists (select 1 from public.payment_reversal r where r.payment_id = x.payment_id)
  ) a on true
  left join lateral (
    select sum(w.amount_paisa) written_off
    from public.receivable_writeoff w
    where w.installment_id = i.id
  ) wo on true
  left join lateral (
    select sum(ca.amount_paisa) credited
    from public.credit_note_allocation ca
    where ca.installment_id = i.id
  ) cn on true
  where i.salon_id = p_salon_id
  order by i.due_on, v.issued_at, v.number, i.seq, i.id
$$;

-- Update app.office_receivables_ageing to account for credit note allocations
create or replace function app.office_receivables_ageing(p_group text)
returns table (
  group_id uuid,
  group_name text,
  salons integer,
  current_paisa bigint,
  d1_7_paisa bigint,
  d8_15_paisa bigint,
  d16_30_paisa bigint,
  d31_plus_paisa bigint,
  overdue_paisa bigint,
  total_paisa bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := app.karachi_today();
begin
  perform app.assert_office();
  if p_group is null or p_group not in ('salon', 'territory', 'rep') then
    raise exception using errcode = '22023', message = 'group must be salon, territory or rep';
  end if;

  return query
  with owed as (
    select i.salon_id,
           greatest(0, i.amount_due_paisa - coalesce(a.paid, 0) - coalesce(wo.written_off, 0) - coalesce(cn.credited, 0))::bigint as remaining,
           v_today - i.due_on as late
    from public.installment i
    left join lateral (
      select sum(x.amount_paisa) as paid
      from public.payment_allocation x
      where x.installment_id = i.id
        and not exists (select 1 from public.payment_reversal r where r.payment_id = x.payment_id)
    ) a on true
    left join lateral (
      select sum(w.amount_paisa) as written_off
      from public.receivable_writeoff w
      where w.installment_id = i.id
    ) wo on true
    left join lateral (
      select sum(ca.amount_paisa) as credited
      from public.credit_note_allocation ca
      where ca.installment_id = i.id
    ) cn on true
    where (i.amount_due_paisa - coalesce(a.paid, 0) - coalesce(wo.written_off, 0) - coalesce(cn.credited, 0)) > 0
  ),
  per_salon as (
    select o.salon_id,
           coalesce(sum(o.remaining) filter (where o.late <= 0), 0)::bigint as cur,
           coalesce(sum(o.remaining) filter (where o.late between 1 and 7), 0)::bigint as d1,
           coalesce(sum(o.remaining) filter (where o.late between 8 and 15), 0)::bigint as d8,
           coalesce(sum(o.remaining) filter (where o.late between 16 and 30), 0)::bigint as d16,
           coalesce(sum(o.remaining) filter (where o.late > 30), 0)::bigint as d31
    from owed o
    group by o.salon_id
  ),
  keyed as (
    select ps.*, s.id as k, s.name as label
    from per_salon ps join public.salon s on s.id = ps.salon_id
    where p_group = 'salon'
    union all
    select ps.*, t.id, t.name
    from per_salon ps
    join public.salon s on s.id = ps.salon_id
    join public.area ar on ar.id = s.area_id
    join public.territory t on t.id = ar.territory_id
    where p_group = 'territory'
    union all
    select ps.*, rt.rep_id, u.full_name
    from per_salon ps
    join public.salon s on s.id = ps.salon_id
    join public.area ar on ar.id = s.area_id
    left join public.rep_territory rt on rt.territory_id = ar.territory_id and rt.to_date is null
    left join public.user_profile u on u.id = rt.rep_id
    where p_group = 'rep'
  )
  select kd.k, min(kd.label), count(distinct kd.salon_id)::integer,
         sum(kd.cur)::bigint, sum(kd.d1)::bigint, sum(kd.d8)::bigint, sum(kd.d16)::bigint, sum(kd.d31)::bigint,
         sum(kd.d1 + kd.d8 + kd.d16 + kd.d31)::bigint,
         sum(kd.cur + kd.d1 + kd.d8 + kd.d16 + kd.d31)::bigint
  from keyed kd
  group by kd.k;
end $$;


-- ------------------------------------------------------- RPC functions ----

-- Helper: ensure quarantine location exists for a warehouse
create or replace function app.ensure_quarantine_location(p_warehouse_id uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_loc_id uuid;
  v_wh_name text;
begin
  select id into v_loc_id from public.stock_location
  where kind = 'quarantine' and active limit 1;

  if v_loc_id is not null then
    return v_loc_id;
  end if;

  select name into v_wh_name from public.stock_location where id = p_warehouse_id;
  v_loc_id := gen_random_uuid();

  insert into public.stock_location (id, kind, name, active, created_by)
  values (v_loc_id, 'quarantine', 'Quarantine: ' || coalesce(v_wh_name, 'Central'), true, auth.uid());

  return v_loc_id;
end $$;

-- ORD-06 / CTL-12: Record goods return from salon, update stock locations, issue credit note
create or replace function app.office_record_return(
  p_client_id    uuid,
  p_salon_id     uuid,
  p_invoice_id   uuid,
  p_warehouse_id uuid,
  p_reason       text,
  p_notes        text,
  p_photo_url    text,
  p_lines        jsonb
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role         public.app_role;
  v_inv          record;
  v_return_id    uuid;
  v_return_no    text;
  v_crn_id       uuid;
  v_crn_no       text;
  v_quarantine_id uuid;
  v_total_credit bigint := 0;
  v_elem         jsonb;
  v_line_no      integer := 0;
  v_sku_id       uuid;
  v_qty          integer;
  v_unit_price   bigint;
  v_condition    text;
  v_line_notes   text;
  v_line_total   bigint;
  v_movement_id  uuid;
  v_resolution   text;
  v_target_loc   uuid;
  v_delivered_qty integer;
  v_already_ret_qty integer;
  v_rem_credit   bigint;
  v_inst         record;
  v_inst_rem     bigint;
  v_alloc        bigint;
begin
  v_role := app.assert_office();

  if p_client_id is null then
    raise exception using errcode = '22023', message = 'client_id is required';
  end if;

  -- Replay check
  select id, number, credit_note_id, total_credit_paisa into v_return_id, v_return_no, v_crn_id, v_total_credit
  from public.stock_return where client_id = p_client_id;
  if v_return_id is not null then
    select number into v_crn_no from public.credit_note where id = v_crn_id;
    return jsonb_build_object(
      'return_id', v_return_id,
      'return_number', v_return_no,
      'credit_note_id', v_crn_id,
      'credit_note_number', v_crn_no,
      'total_credit_paisa', v_total_credit,
      'status', 'replayed'
    );
  end if;

  if p_reason is null or p_reason not in ('damaged_on_delivery', 'expired_stock', 'wrong_item_sent', 'salon_rejected', 'quality_defect', 'overstock_return', 'other') then
    raise exception using errcode = '22023', message = 'invalid return reason';
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception using errcode = '22023', message = 'return must include at least one product line';
  end if;

  -- Validate warehouse
  if not exists (select 1 from public.stock_location where id = p_warehouse_id and kind = 'warehouse' and active) then
    raise exception using errcode = '22023', message = 'invalid or inactive warehouse';
  end if;

  -- Validate invoice if provided
  if p_invoice_id is not null then
    select id, salon_id, order_id, total_paisa into v_inv from public.invoice where id = p_invoice_id;
    if v_inv.id is null then
      raise exception using errcode = '22023', message = 'invoice not found';
    end if;
    if v_inv.salon_id <> p_salon_id then
      raise exception using errcode = '22023', message = 'invoice does not belong to this salon';
    end if;
  end if;

  v_quarantine_id := app.ensure_quarantine_location(p_warehouse_id);

  v_return_id := gen_random_uuid();
  v_return_no := app.next_doc_number('RET');

  insert into public.stock_return (
    id, number, client_id, salon_id, invoice_id, order_id, warehouse_id, quarantine_location_id,
    status, reason, notes, photo_url, total_credit_paisa, recorded_by, recorded_at
  ) values (
    v_return_id, v_return_no, p_client_id, p_salon_id, p_invoice_id, v_inv.order_id, p_warehouse_id, v_quarantine_id,
    'received', p_reason, p_notes, p_photo_url, 0, auth.uid(), now()
  );

  -- Process lines
  for v_elem in select * from jsonb_array_elements(p_lines) loop
    v_line_no := v_line_no + 1;
    v_sku_id := (v_elem ->> 'sku_id')::uuid;
    v_qty := (v_elem ->> 'qty')::integer;
    v_condition := coalesce(v_elem ->> 'condition', 'good_condition');
    v_line_notes := v_elem ->> 'notes';

    if v_sku_id is null or v_qty is null or v_qty <= 0 then
      raise exception using errcode = '22023', message = 'invalid sku or quantity in return line';
    end if;

    if v_condition not in ('good_condition', 'damaged', 'expired', 'wrong_item') then
      raise exception using errcode = '22023', message = 'invalid condition: must be good_condition, damaged, expired, or wrong_item';
    end if;

    -- CTL-12: Damaged / expired returns must provide photo evidence
    if v_condition in ('damaged', 'expired', 'wrong_item') and p_reason in ('damaged_on_delivery', 'quality_defect') and (p_photo_url is null or length(btrim(p_photo_url)) = 0) then
      raise exception using errcode = '22023', message = 'photo evidence is mandatory for damaged or defective returns (CTL-12)';
    end if;

    -- Lookup unit price
    v_unit_price := 0;
    v_delivered_qty := 0;
    if p_invoice_id is not null then
      select coalesce(ol.unit_price_paisa, s.list_price_paisa, 0), coalesce(ol.qty, 0)
      into v_unit_price, v_delivered_qty
      from public.invoice inv
      join public.sales_order_line ol on ol.order_id = inv.order_id and ol.sku_id = v_sku_id
      left join public.sku s on s.id = ol.sku_id
      where inv.id = p_invoice_id
      limit 1;

      if v_delivered_qty is null or v_delivered_qty <= 0 then
        raise exception using errcode = '22023', message = 'sku was not delivered on this invoice';
      end if;

      select coalesce(sum(srl.qty), 0) into v_already_ret_qty
      from public.stock_return_line srl
      join public.stock_return sr on sr.id = srl.return_id
      where sr.invoice_id = p_invoice_id and srl.sku_id = v_sku_id;

      if (v_already_ret_qty + v_qty) > v_delivered_qty then
        raise exception using errcode = '22023', message = 'returned quantity exceeds delivered quantity on invoice';
      end if;
    else
      select coalesce(list_price_paisa, 0) into v_unit_price from public.sku where id = v_sku_id;
      if v_unit_price is null then
        v_unit_price := 0;
      end if;
    end if;

    v_line_total := v_qty * coalesce(v_unit_price, 0);
    v_total_credit := coalesce(v_total_credit, 0) + v_line_total;

    -- Stock Movement
    if v_condition = 'good_condition' then
      v_resolution := 'restocked_warehouse';
      v_target_loc := p_warehouse_id;
    else
      v_resolution := 'quarantined';
      v_target_loc := v_quarantine_id;
    end if;

    v_movement_id := gen_random_uuid();
    insert into public.stock_movement (
      id, client_id, sku_id, qty, from_location_id, to_location_id,
      kind, source_type, source_id, reason, actor_id, created_at
    ) values (
      v_movement_id, gen_random_uuid(), v_sku_id, v_qty, null, v_target_loc,
      'return_in', 'stock_return', v_return_id, 'Return: ' || v_return_no || ' (' || v_condition || ')', auth.uid(), now()
    );

    insert into public.stock_return_line (
      id, return_id, line_no, sku_id, qty, unit_price_paisa, line_total_paisa,
      condition, resolution, movement_id, notes
    ) values (
      gen_random_uuid(), v_return_id, v_line_no, v_sku_id, v_qty, v_unit_price, v_line_total,
      v_condition, v_resolution, v_movement_id, v_line_notes
    );
  end loop;

  -- Create Credit Note if credit amount > 0
  if v_total_credit > 0 then
    v_crn_id := gen_random_uuid();
    v_crn_no := app.next_doc_number('CRN');

    insert into public.credit_note (
      id, number, client_id, salon_id, invoice_id, return_id,
      amount_paisa, reason, issued_by, issued_at
    ) values (
      v_crn_id, v_crn_no, gen_random_uuid(), p_salon_id, p_invoice_id, v_return_id,
      v_total_credit, 'Stock return: ' || v_return_no, auth.uid(), now()
    );

    -- Allocate credit against open installments
    v_rem_credit := v_total_credit;
    for v_inst in
      select x.installment_id, x.remaining_paisa
      from app.installment_state(p_salon_id) x
      where (p_invoice_id is null or x.invoice_id = p_invoice_id)
        and x.remaining_paisa > 0
      order by x.due_on asc, x.seq asc
    loop
      exit when v_rem_credit <= 0;
      v_alloc := least(v_rem_credit, v_inst.remaining_paisa);
      if v_alloc > 0 then
        insert into public.credit_note_allocation (
          id, credit_note_id, installment_id, amount_paisa, created_at
        ) values (
          gen_random_uuid(), v_crn_id, v_inst.installment_id, v_alloc, now()
        );
        v_rem_credit := v_rem_credit - v_alloc;
      end if;
    end loop;

    -- Update return with credit note link
    update public.stock_return
    set total_credit_paisa = v_total_credit, credit_note_id = v_crn_id
    where id = v_return_id;
  end if;

  return jsonb_build_object(
    'return_id', v_return_id,
    'return_number', v_return_no,
    'credit_note_id', v_crn_id,
    'credit_note_number', v_crn_no,
    'total_credit_paisa', v_total_credit,
    'status', 'recorded'
  );
end $$;

-- CTL-12: Warehouse manager inspects quarantined return lines
create or replace function app.office_inspect_quarantine_return(
  p_line_id uuid,
  p_action  text, -- 'accept_restock', 'write_off', 'reject'
  p_notes   text default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role     public.app_role;
  v_line     record;
  v_ret      record;
  v_mov_id   uuid;
  v_new_res  text;
begin
  v_role := app.assert_office();

  select * into v_line from public.stock_return_line where id = p_line_id;
  if v_line.id is null then
    raise exception using errcode = '22023', message = 'return line not found';
  end if;

  if v_line.resolution <> 'quarantined' then
    raise exception using errcode = '22023', message = format('line is not in quarantine (status: %s)', v_line.resolution);
  end if;

  select * into v_ret from public.stock_return where id = v_line.return_id;

  if p_action = 'accept_restock' then
    v_new_res := 'restocked_warehouse';
    v_mov_id := gen_random_uuid();
    -- Transfer from quarantine location to sellable warehouse
    insert into public.stock_movement (
      id, client_id, sku_id, qty, from_location_id, to_location_id,
      kind, source_type, source_id, reason, actor_id, created_at
    ) values (
      v_mov_id, gen_random_uuid(), v_line.sku_id, v_line.qty, v_ret.quarantine_location_id, v_ret.warehouse_id,
      'transfer', 'quarantine_inspection', v_line.id, 'Quarantine inspection accepted: restocked', auth.uid(), now()
    );
  elsif p_action = 'write_off' then
    v_new_res := 'written_off';
    v_mov_id := gen_random_uuid();
    -- Write-off from quarantine
    insert into public.stock_movement (
      id, client_id, sku_id, qty, from_location_id, to_location_id,
      kind, source_type, source_id, reason, actor_id, created_at
    ) values (
      v_mov_id, gen_random_uuid(), v_line.sku_id, v_line.qty, v_ret.quarantine_location_id, null,
      'write_off', 'quarantine_inspection', v_line.id, 'Quarantine inspection: damage write-off', auth.uid(), now()
    );
  elsif p_action = 'reject' then
    v_new_res := 'rejected';
  else
    raise exception using errcode = '22023', message = 'invalid inspection action: accept_restock, write_off, or reject';
  end if;

  -- Update line status
  update public.stock_return_line
  set resolution = v_new_res, notes = coalesce(notes || ' | ', '') || coalesce(p_notes, '')
  where id = p_line_id;

  -- Update return inspection metadata
  update public.stock_return
  set inspected_by = auth.uid(), inspected_at = now(), status = 'inspected'
  where id = v_ret.id;

  return jsonb_build_object(
    'line_id', p_line_id,
    'resolution', v_new_res,
    'movement_id', v_mov_id
  );
end $$;

-- ORD-06: Direct commercial Credit Note issuance
create or replace function app.office_issue_direct_credit_note(
  p_client_id    uuid,
  p_salon_id     uuid,
  p_invoice_id   uuid,
  p_amount_paisa bigint,
  p_reason       text
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role       public.app_role;
  v_crn_id     uuid;
  v_crn_no     text;
  v_rem_credit bigint;
  v_inst       record;
  v_alloc      bigint;
begin
  v_role := app.assert_office();

  if p_client_id is null or p_salon_id is null or p_amount_paisa is null or p_amount_paisa <= 0 then
    raise exception using errcode = '22023', message = 'invalid client_id, salon_id or amount_paisa';
  end if;

  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception using errcode = '22023', message = 'reason must be at least 3 characters';
  end if;

  -- Replay check
  select id, number into v_crn_id, v_crn_no from public.credit_note where client_id = p_client_id;
  if v_crn_id is not null then
    return jsonb_build_object(
      'credit_note_id', v_crn_id,
      'credit_note_number', v_crn_no,
      'amount_paisa', p_amount_paisa,
      'status', 'replayed'
    );
  end if;

  -- Validate salon
  if not exists (select 1 from public.salon where id = p_salon_id) then
    raise exception using errcode = '22023', message = 'salon not found';
  end if;

  -- Validate invoice if provided
  if p_invoice_id is not null then
    if not exists (select 1 from public.invoice where id = p_invoice_id and salon_id = p_salon_id) then
      raise exception using errcode = '22023', message = 'invoice does not belong to this salon';
    end if;
  end if;

  v_crn_id := gen_random_uuid();
  v_crn_no := app.next_doc_number('CRN');

  insert into public.credit_note (
    id, number, client_id, salon_id, invoice_id, amount_paisa, reason, issued_by, issued_at
  ) values (
    v_crn_id, v_crn_no, p_client_id, p_salon_id, p_invoice_id, p_amount_paisa, p_reason, auth.uid(), now()
  );

  -- Allocate credit across open installments
  v_rem_credit := p_amount_paisa;
  for v_inst in
    select x.installment_id, x.remaining_paisa
    from app.installment_state(p_salon_id) x
    where (p_invoice_id is null or x.invoice_id = p_invoice_id)
      and x.remaining_paisa > 0
    order by x.due_on asc, x.seq asc
  loop
    exit when v_rem_credit <= 0;
    v_alloc := least(v_rem_credit, v_inst.remaining_paisa);
    if v_alloc > 0 then
      insert into public.credit_note_allocation (
        id, credit_note_id, installment_id, amount_paisa, created_at
      ) values (
        gen_random_uuid(), v_crn_id, v_inst.installment_id, v_alloc, now()
      );
      v_rem_credit := v_rem_credit - v_alloc;
    end if;
  end loop;

  return jsonb_build_object(
    'credit_note_id', v_crn_id,
    'credit_note_number', v_crn_no,
    'amount_paisa', p_amount_paisa,
    'status', 'issued'
  );
end $$;

-- ----------------------------------------------------------- list reads ----

create or replace function app.office_list_returns(
  p_salon_id uuid default null,
  p_status   text default null,
  p_limit    integer default 50
)
returns table (
  return_id uuid,
  return_number text,
  recorded_at timestamptz,
  salon_id uuid,
  salon_name text,
  invoice_id uuid,
  invoice_number text,
  warehouse_name text,
  status text,
  reason text,
  total_credit_paisa bigint,
  credit_note_id uuid,
  credit_note_number text,
  photo_url text,
  notes text,
  line_count bigint,
  recorded_by_name text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_office();

  return query
  select sr.id, sr.number, sr.recorded_at, sr.salon_id, s.name, sr.invoice_id, inv.number,
         wh.name, sr.status, sr.reason, sr.total_credit_paisa, sr.credit_note_id, cn.number,
         sr.photo_url, sr.notes,
         (select count(*) from public.stock_return_line srl where srl.return_id = sr.id),
         u.full_name
  from public.stock_return sr
  join public.salon s on s.id = sr.salon_id
  join public.stock_location wh on wh.id = sr.warehouse_id
  join public.user_profile u on u.id = sr.recorded_by
  left join public.invoice inv on inv.id = sr.invoice_id
  left join public.credit_note cn on cn.id = sr.credit_note_id
  where (p_salon_id is null or sr.salon_id = p_salon_id)
    and (p_status is null or sr.status = p_status)
  order by sr.recorded_at desc
  limit coalesce(p_limit, 50);
end $$;

create or replace function app.office_list_return_lines(p_return_id uuid)
returns table (
  line_id uuid,
  line_no integer,
  sku_id uuid,
  sku_code text,
  sku_variant text,
  product_name text,
  qty integer,
  unit_price_paisa bigint,
  line_total_paisa bigint,
  condition text,
  resolution text,
  notes text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_office();

  return query
  select srl.id, srl.line_no, srl.sku_id, sk.code, sk.variant, p.name,
         srl.qty, srl.unit_price_paisa, srl.line_total_paisa,
         srl.condition, srl.resolution, srl.notes
  from public.stock_return_line srl
  join public.sku sk on sk.id = srl.sku_id
  join public.product p on p.id = sk.product_id
  where srl.return_id = p_return_id
  order by srl.line_no asc;
end $$;

create or replace function app.office_list_credit_notes(
  p_salon_id uuid default null,
  p_limit    integer default 50
)
returns table (
  credit_note_id uuid,
  credit_note_number text,
  issued_at timestamptz,
  salon_id uuid,
  salon_name text,
  invoice_id uuid,
  invoice_number text,
  return_id uuid,
  return_number text,
  amount_paisa bigint,
  reason text,
  issued_by_name text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_office();

  return query
  select cn.id, cn.number, cn.issued_at, cn.salon_id, s.name,
         cn.invoice_id, inv.number, cn.return_id, sr.number,
         cn.amount_paisa, cn.reason, u.full_name
  from public.credit_note cn
  join public.salon s on s.id = cn.salon_id
  join public.user_profile u on u.id = cn.issued_by
  left join public.invoice inv on inv.id = cn.invoice_id
  left join public.stock_return sr on sr.id = cn.return_id
  where (p_salon_id is null or cn.salon_id = p_salon_id)
  order by cn.issued_at desc
  limit coalesce(p_limit, 50);
end $$;

create or replace function app.credit_note_document(p_credit_note_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_crn record;
  v_salon record;
  v_lines jsonb;
begin
  perform app.assert_office();

  select cn.*, u.full_name as issuer_name, inv.number as inv_no
  into v_crn
  from public.credit_note cn
  join public.user_profile u on u.id = cn.issued_by
  left join public.invoice inv on inv.id = cn.invoice_id
  where cn.id = p_credit_note_id;

  if v_crn.id is null then
    raise exception using errcode = '22023', message = 'credit note not found';
  end if;

  select s.id, s.name, s.address, a.name as area_name
  into v_salon
  from public.salon s
  left join public.area a on a.id = s.area_id
  where s.id = v_crn.salon_id;

  if v_crn.return_id is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
      'line_no', srl.line_no,
      'sku_code', sk.code,
      'product_name', p.name,
      'variant', sk.variant,
      'qty', srl.qty,
      'unit_price_paisa', srl.unit_price_paisa,
      'line_total_paisa', srl.line_total_paisa,
      'condition', srl.condition
    )), '[]'::jsonb) into v_lines
    from public.stock_return_line srl
    join public.sku sk on sk.id = srl.sku_id
    join public.product p on p.id = sk.product_id
    where srl.return_id = v_crn.return_id;
  else
    v_lines := '[]'::jsonb;
  end if;

  return jsonb_build_object(
    'credit_note_id', v_crn.id,
    'number', v_crn.number,
    'issued_at', v_crn.issued_at,
    'invoice_number', v_crn.inv_no,
    'amount_paisa', v_crn.amount_paisa,
    'reason', v_crn.reason,
    'issued_by', v_crn.issuer_name,
    'salon', jsonb_build_object(
      'id', v_salon.id,
      'name', v_salon.name,
      'address', v_salon.address,
      'area', v_salon.area_name
    ),
    'lines', v_lines
  );
end $$;

-- ----------------------------------------------------------------- Grant execute privileges ----

revoke all on function
  control.stock_return_guard(),
  control.stock_return_line_guard(),
  app.ensure_quarantine_location(uuid),
  app.installment_state(uuid),
  app.office_receivables_ageing(text),
  app.office_record_return(uuid, uuid, uuid, uuid, text, text, text, jsonb),
  app.office_inspect_quarantine_return(uuid, text, text),
  app.office_issue_direct_credit_note(uuid, uuid, uuid, bigint, text),
  app.office_list_returns(uuid, text, integer),
  app.office_list_return_lines(uuid),
  app.office_list_credit_notes(uuid, integer),
  app.credit_note_document(uuid)
from public, anon, authenticated, service_role;

grant execute on function
  app.office_receivables_ageing(text),
  app.office_record_return(uuid, uuid, uuid, uuid, text, text, text, jsonb),
  app.office_inspect_quarantine_return(uuid, text, text),
  app.office_issue_direct_credit_note(uuid, uuid, uuid, bigint, text),
  app.office_list_returns(uuid, text, integer),
  app.office_list_return_lines(uuid),
  app.office_list_credit_notes(uuid, integer),
  app.credit_note_document(uuid)
to authenticated;

