-- =============================================================================
-- Kiran DMS · migration 20261129180000 · Product Dispute & Rep Follow-up Lifecycle
-- Requirements: Product Dispute Anti-Manipulation, Mandatory Photo Evidence,
-- Rep Visit Follow-up Scheduling, Zero-Trust Credit Note Generation (CRN)
-- Decisions: D-32, D-34, D-41, D-49, CTL-10, CTL-12, ORD-06, PIP-02
--
-- Conforms to hard rules H-01..H-27:
--  - RLS enabled & forced on all tables; deny by default.
--  - Operations in app.* with search_path = '' and SECURITY DEFINER.
--  - Integer paisa arithmetic (bigint).
--  - Immutable/append-only tables guarded with control trigger functions.
--  - Audit triggers posting SHA-256 hash chains.
-- =============================================================================

-- -------------------------------------------------- constraints & counters ----

alter table control.doc_counter drop constraint if exists doc_counter_doc_type_check;
alter table control.doc_counter add constraint doc_counter_doc_type_check
  check (doc_type in ('INV', 'R', 'CN', 'WO', 'RET', 'CRN', 'STM', 'CMS', 'DSP'));

alter table control.notification_queue drop constraint if exists notification_queue_event_kind_check;
alter table control.notification_queue add constraint notification_queue_event_kind_check check (event_kind in (
  'order_in_review_owner_approval_needed',
  'order_received_manager_alert',
  'order_approved_in_progress',
  'order_dispatched_in_transit',
  'order_delivered_confirmation',
  'statement_dispute_alert',
  'product_dispute_alert',
  'product_dispute_resolved',
  'rep_followup_reminder'
));

-- ------------------------------------------------------------------ tables ----

create table if not exists public.product_dispute (
  id                   uuid primary key default gen_random_uuid(),
  dispute_number       text not null unique check (dispute_number ~ '^DSP-[0-9]{2}-[0-9]{6}$'),
  client_id            uuid not null unique,
  salon_id             uuid not null references public.salon (id),
  invoice_id           uuid not null references public.invoice (id),
  status               text not null default 'submitted' check (status in ('submitted', 'under_review', 'credit_approved', 'rejected', 'investigation')),
  reason               text not null check (length(btrim(reason)) between 3 and 1000),
  photo_urls           text[] not null check (cardinality(photo_urls) >= 1),
  total_disputed_paisa bigint not null default 0 check (total_disputed_paisa >= 0),
  total_credited_paisa bigint not null default 0 check (total_credited_paisa >= 0),
  credit_note_id       uuid references public.credit_note (id),
  disputed_by          uuid not null references auth.users (id),
  resolved_by          uuid references public.user_profile (id),
  resolution_note      text check (resolution_note is null or length(btrim(resolution_note)) <= 1000),
  resolved_at          timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

comment on table public.product_dispute is
  'Client salon product dispute submitted against a delivered invoice within 72 hours, with mandatory photo evidence.';

create index if not exists product_dispute_salon_idx on public.product_dispute (salon_id, created_at desc);
create index if not exists product_dispute_invoice_idx on public.product_dispute (invoice_id);
create index if not exists product_dispute_status_idx on public.product_dispute (status);

create table if not exists public.product_dispute_line (
  id               uuid primary key default gen_random_uuid(),
  dispute_id       uuid not null references public.product_dispute (id) on delete cascade,
  line_no          integer not null check (line_no > 0),
  sku_id           uuid not null references public.sku (id),
  disputed_qty     integer not null check (disputed_qty > 0),
  unit_price_paisa bigint not null check (unit_price_paisa >= 0),
  line_total_paisa bigint not null check (line_total_paisa = disputed_qty * unit_price_paisa),
  reason           text not null check (reason in ('damaged_on_delivery', 'expired_stock', 'wrong_item_sent', 'quality_defect', 'short_delivered', 'other')),
  notes            text check (notes is null or length(notes) <= 500),
  created_at       timestamptz not null default now(),
  constraint product_dispute_line_unique_line unique (dispute_id, line_no),
  constraint product_dispute_line_unique_sku unique (dispute_id, sku_id)
);

comment on table public.product_dispute_line is
  'Itemized product dispute line items with SKU, quantity, reason, and pricing snapshot.';

create index if not exists product_dispute_line_dispute_idx on public.product_dispute_line (dispute_id, line_no);
create index if not exists product_dispute_line_sku_idx on public.product_dispute_line (sku_id);

create table if not exists public.rep_visit_followup (
  id              uuid primary key default gen_random_uuid(),
  client_id       uuid not null unique,
  visit_id        uuid references public.visit (id),
  salon_id        uuid not null references public.salon (id),
  rep_id          uuid not null references public.user_profile (id),
  followup_due_at timestamptz not null,
  status          text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled')),
  context_notes   text check (context_notes is null or length(context_notes) <= 1000),
  outcome_notes   text check (outcome_notes is null or length(outcome_notes) <= 1000),
  completed_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table public.rep_visit_followup is
  'Scheduled sales rep follow-ups when decision-maker was unavailable during salon field visits.';

create index if not exists rep_visit_followup_rep_idx on public.rep_visit_followup (rep_id, followup_due_at asc);
create index if not exists rep_visit_followup_salon_idx on public.rep_visit_followup (salon_id, followup_due_at asc);
create index if not exists rep_visit_followup_status_idx on public.rep_visit_followup (status) where status = 'scheduled';

-- ------------------------------------------------------------- RLS & guards ---

alter table public.product_dispute enable row level security;
alter table public.product_dispute force row level security;

alter table public.product_dispute_line enable row level security;
alter table public.product_dispute_line force row level security;

alter table public.rep_visit_followup enable row level security;
alter table public.rep_visit_followup force row level security;

create policy deny_all on public.product_dispute for all using (false);
create policy deny_all on public.product_dispute_line for all using (false);
create policy deny_all on public.rep_visit_followup for all using (false);

revoke all on public.product_dispute, public.product_dispute_line, public.rep_visit_followup
  from public, anon, authenticated, service_role;

-- Append-only trigger guard for product disputes
create or replace function control.product_dispute_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '42501', message = 'product disputes are append-only; cannot delete';
  elsif tg_op = 'UPDATE' then
    if new.id <> old.id or new.dispute_number <> old.dispute_number
       or new.client_id <> old.client_id or new.salon_id <> old.salon_id
       or new.invoice_id <> old.invoice_id or new.reason <> old.reason
       or new.photo_urls <> old.photo_urls or new.total_disputed_paisa <> old.total_disputed_paisa
       or new.disputed_by <> old.disputed_by or new.created_at <> old.created_at then
      raise exception using errcode = '42501', message = 'product dispute origin data is immutable';
    end if;
  end if;
  return new;
end $$;

create trigger product_dispute_guard before update or delete on public.product_dispute
  for each row execute function control.product_dispute_guard();
create trigger no_truncate before truncate on public.product_dispute
  for each statement execute function control.forbid_mutation();

-- Immutable trigger guard for product dispute lines
create or replace function control.product_dispute_line_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '42501', message = 'product dispute lines are immutable; cannot delete';
  elsif tg_op = 'UPDATE' then
    raise exception using errcode = '42501', message = 'product dispute lines are immutable';
  end if;
  return new;
end $$;

create trigger product_dispute_line_guard before update or delete on public.product_dispute_line
  for each row execute function control.product_dispute_line_guard();
create trigger no_truncate before truncate on public.product_dispute_line
  for each statement execute function control.forbid_mutation();

-- Append-only trigger guard for rep visit followups
create or replace function control.rep_visit_followup_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '42501', message = 'rep visit followups cannot be deleted';
  elsif tg_op = 'UPDATE' then
    if new.id <> old.id or new.client_id <> old.client_id
       or new.salon_id <> old.salon_id or new.rep_id <> old.rep_id
       or new.created_at <> old.created_at then
      raise exception using errcode = '42501', message = 'rep visit followup origin data is immutable';
    end if;
  end if;
  return new;
end $$;

create trigger rep_visit_followup_guard before update or delete on public.rep_visit_followup
  for each row execute function control.rep_visit_followup_guard();
create trigger no_truncate before truncate on public.rep_visit_followup
  for each statement execute function control.forbid_mutation();

-- Audit triggers for unbroken hash chaining
create trigger audit after insert or update or delete on public.product_dispute
  for each row execute function control.audit_row();
create trigger audit after insert or update or delete on public.product_dispute_line
  for each row execute function control.audit_row();
create trigger audit after insert or update or delete on public.rep_visit_followup
  for each row execute function control.audit_row();

-- ------------------------------------------------------------- app RPCs -----

-- 1. Salon submits product dispute against delivered invoice
create or replace function app.salon_submit_product_dispute(
  p_client_id  uuid,
  p_invoice_id uuid,
  p_lines      jsonb,
  p_photo_urls text[],
  p_reason     text
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_salon_id            uuid;
  v_inv                 record;
  v_dispute_id          uuid;
  v_dispute_no          text;
  v_dispute             record;
  v_elem                jsonb;
  v_line_no             integer := 0;
  v_sku_id              uuid;
  v_qty                 integer;
  v_reason              text;
  v_notes               text;
  v_unit_price          bigint;
  v_line_total          bigint;
  v_total_disputed      bigint := 0;
  v_invoiced_qty        integer;
  v_prior_disputed_qty  integer;
begin
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'client_id is required';
  end if;

  -- Replay check
  select id, dispute_number, status, total_disputed_paisa into v_dispute
  from public.product_dispute where client_id = p_client_id;
  if v_dispute.id is not null then
    return jsonb_build_object(
      'dispute_id', v_dispute.id,
      'dispute_number', v_dispute.dispute_number,
      'status', v_dispute.status,
      'total_disputed_paisa', v_dispute.total_disputed_paisa,
      'lines_count', (select count(*)::integer from public.product_dispute_line where dispute_id = v_dispute.id),
      'message', 'Replayed existing product dispute'
    );
  end if;

  v_salon_id := app.assert_salon_member();

  -- Validate invoice existence & ownership
  select id, number, salon_id, delivery_id, order_id, issued_at into v_inv
  from public.invoice where id = p_invoice_id;
  if v_inv.id is null then
    raise exception using errcode = '22023', message = 'invoice not found';
  end if;
  if v_inv.salon_id <> v_salon_id then
    perform app.raise_denied('invoice does not belong to your salon');
  end if;

  -- Anti-Manipulation Rule 1: 72-hour window check
  if now() - v_inv.issued_at > interval '72 hours' then
    raise exception using errcode = '22023', message = 'dispute_window_expired: Disputes must be submitted within 72 hours of invoice issuance';
  end if;

  -- Anti-Manipulation Rule 2: Mandatory photo evidence
  if p_photo_urls is null or cardinality(p_photo_urls) = 0 then
    raise exception using errcode = '22023', message = 'missing_photo_evidence: Mandatory photo evidence required for dispute';
  end if;

  -- Reason length check
  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception using errcode = '22023', message = 'dispute reason must be at least 3 characters';
  end if;

  -- Lines check
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception using errcode = '22023', message = 'dispute must include at least one product line';
  end if;

  v_dispute_id := gen_random_uuid();
  v_dispute_no := app.next_doc_number('DSP');

  -- Pre-validate all lines and calculate total disputed paisa
  for v_elem in select * from jsonb_array_elements(p_lines) loop
    v_line_no := v_line_no + 1;
    v_sku_id := (v_elem ->> 'sku_id')::uuid;
    v_qty := (v_elem ->> 'qty')::integer;
    v_reason := coalesce(v_elem ->> 'reason', 'damaged_on_delivery');
    v_notes := nullif(btrim(v_elem ->> 'notes'), '');

    if v_sku_id is null or v_qty is null or v_qty <= 0 then
      raise exception using errcode = '22023', message = 'invalid sku or quantity in dispute line';
    end if;

    if v_reason not in ('damaged_on_delivery', 'expired_stock', 'wrong_item_sent', 'quality_defect', 'short_delivered', 'other') then
      raise exception using errcode = '22023', message = 'invalid dispute line reason';
    end if;

    -- Validate SKU was delivered on this invoice and retrieve price
    select dl.qty, dl.unit_price_paisa into v_invoiced_qty, v_unit_price
    from public.delivery_line dl
    where dl.delivery_id = v_inv.delivery_id and dl.sku_id = v_sku_id
    limit 1;

    if v_invoiced_qty is null or v_invoiced_qty <= 0 then
      raise exception using errcode = '22023', message = 'sku was not delivered on this invoice';
    end if;

    -- Anti-Manipulation Rule 3: Quantity capped by invoiced minus prior claims
    select coalesce(sum(pdl.disputed_qty), 0) into v_prior_disputed_qty
    from public.product_dispute_line pdl
    join public.product_dispute pd on pd.id = pdl.dispute_id
    where pd.invoice_id = p_invoice_id
      and pdl.sku_id = v_sku_id
      and pd.status <> 'rejected'
      and pd.id <> v_dispute_id;

    if (v_prior_disputed_qty + v_qty) > v_invoiced_qty then
      raise exception using errcode = '22023', message = 'dispute_quantity_exceeds_invoiced: Disputed quantity exceeds remaining eligible invoiced quantity';
    end if;

    v_line_total := v_qty * v_unit_price;
    v_total_disputed := v_total_disputed + v_line_total;
  end loop;

  -- Insert dispute header with correct total_disputed_paisa
  insert into public.product_dispute (
    id, dispute_number, client_id, salon_id, invoice_id,
    status, reason, photo_urls, total_disputed_paisa, total_credited_paisa,
    disputed_by, created_at, updated_at
  ) values (
    v_dispute_id, v_dispute_no, p_client_id, v_salon_id, p_invoice_id,
    'submitted', btrim(p_reason), p_photo_urls, v_total_disputed, 0,
    auth.uid(), now(), now()
  );

  -- Insert dispute lines
  v_line_no := 0;
  for v_elem in select * from jsonb_array_elements(p_lines) loop
    v_line_no := v_line_no + 1;
    v_sku_id := (v_elem ->> 'sku_id')::uuid;
    v_qty := (v_elem ->> 'qty')::integer;
    v_reason := coalesce(v_elem ->> 'reason', 'damaged_on_delivery');
    v_notes := nullif(btrim(v_elem ->> 'notes'), '');

    select dl.unit_price_paisa into v_unit_price
    from public.delivery_line dl
    where dl.delivery_id = v_inv.delivery_id and dl.sku_id = v_sku_id
    limit 1;

    v_line_total := v_qty * v_unit_price;

    insert into public.product_dispute_line (
      id, dispute_id, line_no, sku_id, disputed_qty, unit_price_paisa, line_total_paisa, reason, notes, created_at
    ) values (
      gen_random_uuid(), v_dispute_id, v_line_no, v_sku_id, v_qty, v_unit_price, v_line_total, v_reason, v_notes, now()
    );
  end loop;

  -- Queue alert notification for Manager & Owner
  insert into control.notification_queue (
    event_kind, recipient_role, recipient_email, subject, body_text, metadata
  ) values (
    'product_dispute_alert',
    'manager',
    'office@kirandms.local',
    'New Product Dispute Submitted: ' || v_dispute_no,
    'Salon has submitted a product dispute (' || v_dispute_no || ') on invoice ' || v_inv.number || ' totaling Rs ' || (v_total_disputed / 100)::text || '.',
    jsonb_build_object(
      'dispute_id', v_dispute_id,
      'dispute_number', v_dispute_no,
      'invoice_id', p_invoice_id,
      'invoice_number', v_inv.number,
      'salon_id', v_salon_id,
      'total_disputed_paisa', v_total_disputed
    )
  );

  return jsonb_build_object(
    'dispute_id', v_dispute_id,
    'dispute_number', v_dispute_no,
    'status', 'submitted',
    'total_disputed_paisa', v_total_disputed,
    'lines_count', v_line_no,
    'message', 'Product dispute submitted successfully and is under review.'
  );
end $$;

-- 2. Office resolves product dispute (approve credit, reject, investigate)
create or replace function app.office_resolve_product_dispute(
  p_client_id           uuid,
  p_dispute_id          uuid,
  p_action              text,
  p_resolution_note     text,
  p_credit_amount_paisa bigint default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role           public.app_role;
  v_dispute        record;
  v_crn_id         uuid;
  v_crn_no         text;
  v_credit_paisa   bigint;
  v_rem_credit     bigint;
  v_inst           record;
  v_alloc          bigint;
  v_salon_user_id  uuid;
  v_salon_email    text;
begin
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'client_id is required';
  end if;

  v_role := app.assert_office();

  if p_action not in ('approve_credit', 'reject', 'investigate') then
    raise exception using errcode = '22023', message = 'action must be approve_credit, reject, or investigate';
  end if;

  select * into v_dispute from public.product_dispute where id = p_dispute_id for update;
  if v_dispute.id is null then
    raise exception using errcode = '22023', message = 'product dispute not found';
  end if;

  -- Replay check
  if v_dispute.status in ('credit_approved', 'rejected') then
    select number into v_crn_no from public.credit_note where id = v_dispute.credit_note_id;
    return jsonb_build_object(
      'dispute_id', v_dispute.id,
      'status', v_dispute.status,
      'credit_note_id', v_dispute.credit_note_id,
      'credit_note_number', v_crn_no,
      'total_credited_paisa', v_dispute.total_credited_paisa,
      'resolution_note', v_dispute.resolution_note,
      'message', 'Dispute already resolved'
    );
  end if;

  -- Fetch salon user email for notification
  select u.id, u.email into v_salon_user_id, v_salon_email
  from auth.users u
  where u.id = v_dispute.disputed_by;

  if p_action = 'approve_credit' then
    v_credit_paisa := coalesce(p_credit_amount_paisa, v_dispute.total_disputed_paisa);
    if v_credit_paisa <= 0 then
      raise exception using errcode = '22023', message = 'credit amount must be greater than zero';
    end if;

    -- Zero-Trust Financial Authority: Credit notes > Rs 10k (1,000,000 paisa) require Owner approval
    if v_credit_paisa > 1000000 and v_role <> 'owner' then
      perform app.raise_denied('credit notes exceeding Rs 10,000 require Owner approval');
    end if;

    v_crn_id := gen_random_uuid();
    v_crn_no := app.next_doc_number('CRN');

    insert into public.credit_note (
      id, number, client_id, salon_id, invoice_id,
      amount_paisa, reason, issued_by, issued_at
    ) values (
      v_crn_id, v_crn_no, p_client_id, v_dispute.salon_id, v_dispute.invoice_id,
      v_credit_paisa, 'Dispute resolved: ' || v_dispute.dispute_number || ' - ' || coalesce(p_resolution_note, 'Credit approved'),
      auth.uid(), now()
    );

    -- Auto-allocate credit against open installments (target invoice first, then oldest open)
    v_rem_credit := v_credit_paisa;
    for v_inst in
      select x.installment_id, x.remaining_paisa, x.invoice_id
      from app.installment_state(v_dispute.salon_id) x
      where x.remaining_paisa > 0
      order by case when x.invoice_id = v_dispute.invoice_id then 0 else 1 end, x.due_on asc, x.seq asc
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

    update public.product_dispute
    set status = 'credit_approved',
        credit_note_id = v_crn_id,
        total_credited_paisa = v_credit_paisa,
        resolved_by = auth.uid(),
        resolved_at = now(),
        resolution_note = nullif(btrim(p_resolution_note), ''),
        updated_at = now()
    where id = p_dispute_id;

    if v_salon_email is not null then
      insert into control.notification_queue (
        event_kind, recipient_role, recipient_id, recipient_email, subject, body_text, metadata
      ) values (
        'product_dispute_resolved',
        'salon',
        v_salon_user_id,
        v_salon_email,
        'Product Dispute Approved: ' || v_dispute.dispute_number,
        'Your product dispute (' || v_dispute.dispute_number || ') has been approved. Credit Note ' || v_crn_no || ' for Rs ' || (v_credit_paisa / 100)::text || ' has been applied to your balance.',
        jsonb_build_object(
          'dispute_id', p_dispute_id,
          'dispute_number', v_dispute.dispute_number,
          'credit_note_id', v_crn_id,
          'credit_note_number', v_crn_no,
          'total_credited_paisa', v_credit_paisa,
          'status', 'approved',
          'resolution_note', p_resolution_note
        )
      );
    end if;

    return jsonb_build_object(
      'dispute_id', p_dispute_id,
      'status', 'credit_approved',
      'credit_note_id', v_crn_id,
      'credit_note_number', v_crn_no,
      'total_credited_paisa', v_credit_paisa,
      'resolution_note', p_resolution_note,
      'message', 'Credit note generated and dispute approved.'
    );

  elsif p_action = 'reject' then
    update public.product_dispute
    set status = 'rejected',
        resolved_by = auth.uid(),
        resolved_at = now(),
        resolution_note = nullif(btrim(p_resolution_note), ''),
        updated_at = now()
    where id = p_dispute_id;

    if v_salon_email is not null then
      insert into control.notification_queue (
        event_kind, recipient_role, recipient_id, recipient_email, subject, body_text, metadata
      ) values (
        'product_dispute_resolved',
        'salon',
        v_salon_user_id,
        v_salon_email,
        'Product Dispute Rejected: ' || v_dispute.dispute_number,
        'Your product dispute (' || v_dispute.dispute_number || ') was reviewed and rejected. Reason: ' || coalesce(p_resolution_note, 'No reason specified'),
        jsonb_build_object(
          'dispute_id', p_dispute_id,
          'dispute_number', v_dispute.dispute_number,
          'status', 'rejected',
          'resolution_note', p_resolution_note
        )
      );
    end if;

    return jsonb_build_object(
      'dispute_id', p_dispute_id,
      'status', 'rejected',
      'credit_note_id', null,
      'credit_note_number', null,
      'total_credited_paisa', 0,
      'resolution_note', p_resolution_note,
      'message', 'Product dispute rejected.'
    );

  else -- investigate
    update public.product_dispute
    set status = 'under_review',
        resolution_note = nullif(btrim(p_resolution_note), ''),
        updated_at = now()
    where id = p_dispute_id;

    return jsonb_build_object(
      'dispute_id', p_dispute_id,
      'status', 'under_review',
      'credit_note_id', null,
      'credit_note_number', null,
      'total_credited_paisa', 0,
      'resolution_note', p_resolution_note,
      'message', 'Dispute marked under investigation.'
    );
  end if;
end $$;

-- 3. Salon lists own product disputes
create or replace function app.salon_list_product_disputes()
returns table (
  id                   uuid,
  dispute_number       text,
  client_id            uuid,
  salon_id             uuid,
  invoice_id           uuid,
  invoice_number       text,
  status               text,
  reason               text,
  photo_urls           text[],
  total_disputed_paisa bigint,
  total_credited_paisa bigint,
  credit_note_id       uuid,
  credit_note_number   text,
  disputed_by          uuid,
  resolved_by          uuid,
  resolved_by_name     text,
  resolution_note      text,
  resolved_at          timestamptz,
  created_at           timestamptz,
  updated_at           timestamptz,
  lines                jsonb
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_salon_id uuid := app.assert_salon_member();
begin

  return query
  select
    d.id,
    d.dispute_number,
    d.client_id,
    d.salon_id,
    d.invoice_id,
    i.number as invoice_number,
    d.status,
    d.reason,
    d.photo_urls,
    d.total_disputed_paisa,
    d.total_credited_paisa,
    d.credit_note_id,
    cn.number as credit_note_number,
    d.disputed_by,
    d.resolved_by,
    u.full_name as resolved_by_name,
    d.resolution_note,
    d.resolved_at,
    d.created_at,
    d.updated_at,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', l.id,
            'dispute_id', l.dispute_id,
            'line_no', l.line_no,
            'sku_id', l.sku_id,
            'sku_code', s.code,
            'product_name', p.name,
            'variant', s.variant,
            'disputed_qty', l.disputed_qty,
            'unit_price_paisa', l.unit_price_paisa,
            'line_total_paisa', l.line_total_paisa,
            'reason', l.reason,
            'notes', l.notes,
            'created_at', l.created_at
          ) order by l.line_no asc
        )
        from public.product_dispute_line l
        join public.sku s on s.id = l.sku_id
        join public.product p on p.id = s.product_id
        where l.dispute_id = d.id
      ),
      '[]'::jsonb
    ) as lines
  from public.product_dispute d
  join public.invoice i on i.id = d.invoice_id
  left join public.credit_note cn on cn.id = d.credit_note_id
  left join public.user_profile u on u.id = d.resolved_by
  where d.salon_id = v_salon_id
  order by d.created_at desc;
end $$;

-- 4. Office lists all product disputes
create or replace function app.office_list_product_disputes(p_status text default null)
returns table (
  id                   uuid,
  dispute_number       text,
  client_id            uuid,
  salon_id             uuid,
  salon_name           text,
  invoice_id           uuid,
  invoice_number       text,
  status               text,
  reason               text,
  photo_urls           text[],
  total_disputed_paisa bigint,
  total_credited_paisa bigint,
  credit_note_id       uuid,
  credit_note_number   text,
  disputed_by          uuid,
  disputed_by_email    text,
  resolved_by          uuid,
  resolved_by_name     text,
  resolution_note      text,
  resolved_at          timestamptz,
  created_at           timestamptz,
  updated_at           timestamptz,
  lines                jsonb
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_office();

  return query
  select
    d.id,
    d.dispute_number,
    d.client_id,
    d.salon_id,
    sal.name as salon_name,
    d.invoice_id,
    i.number as invoice_number,
    d.status,
    d.reason,
    d.photo_urls,
    d.total_disputed_paisa,
    d.total_credited_paisa,
    d.credit_note_id,
    cn.number as credit_note_number,
    d.disputed_by,
    au.email::text as disputed_by_email,
    d.resolved_by,
    u.full_name as resolved_by_name,
    d.resolution_note,
    d.resolved_at,
    d.created_at,
    d.updated_at,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', l.id,
            'dispute_id', l.dispute_id,
            'line_no', l.line_no,
            'sku_id', l.sku_id,
            'sku_code', s.code,
            'product_name', p.name,
            'variant', s.variant,
            'disputed_qty', l.disputed_qty,
            'unit_price_paisa', l.unit_price_paisa,
            'line_total_paisa', l.line_total_paisa,
            'reason', l.reason,
            'notes', l.notes,
            'created_at', l.created_at
          ) order by l.line_no asc
        )
        from public.product_dispute_line l
        join public.sku s on s.id = l.sku_id
        join public.product p on p.id = s.product_id
        where l.dispute_id = d.id
      ),
      '[]'::jsonb
    ) as lines
  from public.product_dispute d
  join public.salon sal on sal.id = d.salon_id
  join public.invoice i on i.id = d.invoice_id
  left join auth.users au on au.id = d.disputed_by
  left join public.credit_note cn on cn.id = d.credit_note_id
  left join public.user_profile u on u.id = d.resolved_by
  where (p_status is null or d.status = p_status)
  order by d.created_at desc;
end $$;

-- 5. Rep schedules visit follow-up when decision-maker unavailable
create or replace function app.rep_schedule_visit_followup(
  p_client_id uuid,
  p_visit_id  uuid,
  p_salon_id  uuid,
  p_due_at    timestamptz,
  p_notes     text default null
)
returns public.rep_visit_followup
language plpgsql security definer set search_path = '' as $$
declare
  v_role   public.app_role;
  v_rec    public.rep_visit_followup;
  v_rep_id uuid;
begin
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'client_id is required';
  end if;

  -- Replay check
  select * into v_rec from public.rep_visit_followup where client_id = p_client_id;
  if v_rec.id is not null then
    return v_rec;
  end if;

  v_role := app.assert_actor_ready();
  if v_role = 'rep' then
    if app.my_open_day_id() is null then
      perform app.raise_denied('check in before scheduling follow-ups (PIP-09)');
    end if;
    if not app.rep_can_reach_salon(p_salon_id) then
      perform app.raise_denied('reps schedule follow-ups only for salons in their own territories');
    end if;
    v_rep_id := auth.uid();
  else
    perform app.assert_office();
    v_rep_id := auth.uid();
  end if;

  if not exists (select 1 from public.salon where id = p_salon_id) then
    raise exception using errcode = '22023', message = 'unknown salon';
  end if;

  if p_due_at is null or p_due_at <= now() then
    raise exception using errcode = '22023', message = 'followup_due_at must be in the future';
  end if;

  insert into public.rep_visit_followup (
    client_id, visit_id, salon_id, rep_id, followup_due_at, status, context_notes
  ) values (
    p_client_id, p_visit_id, p_salon_id, v_rep_id, p_due_at, 'scheduled', nullif(btrim(p_notes), '')
  ) returning * into v_rec;

  return v_rec;
end $$;

-- 6. List scheduled follow-ups
create or replace function app.rep_list_scheduled_followups(p_status text default 'scheduled')
returns table (
  id              uuid,
  client_id       uuid,
  visit_id        uuid,
  salon_id        uuid,
  salon_name      text,
  rep_id          uuid,
  rep_name        text,
  followup_due_at timestamptz,
  status          text,
  context_notes   text,
  outcome_notes   text,
  completed_at    timestamptz,
  created_at      timestamptz,
  updated_at      timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.app_role;
begin
  v_role := app.assert_actor_ready();
  return query
  select
    f.id,
    f.client_id,
    f.visit_id,
    f.salon_id,
    s.name as salon_name,
    f.rep_id,
    u.full_name as rep_name,
    f.followup_due_at,
    f.status,
    f.context_notes,
    f.outcome_notes,
    f.completed_at,
    f.created_at,
    f.updated_at
  from public.rep_visit_followup f
  join public.salon s on s.id = f.salon_id
  join public.user_profile u on u.id = f.rep_id
  where (p_status is null or f.status = p_status)
    and (v_role in ('owner', 'manager') or f.rep_id = auth.uid())
  order by f.followup_due_at asc, f.created_at desc;
end $$;

-- 7. Rep completes follow-up
create or replace function app.rep_complete_followup(
  p_client_id     uuid,
  p_followup_id   uuid,
  p_outcome_notes text default null
)
returns public.rep_visit_followup
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role;
  v_rec  public.rep_visit_followup;
begin
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'client_id is required';
  end if;

  select * into v_rec from public.rep_visit_followup where id = p_followup_id;
  if v_rec.id is null then
    raise exception using errcode = '22023', message = 'follow-up not found';
  end if;

  if v_rec.status = 'completed' then
    return v_rec;
  end if;

  v_role := app.assert_actor_ready();
  if v_role = 'rep' and v_rec.rep_id <> auth.uid() then
    perform app.raise_denied('reps may only complete their own scheduled follow-ups');
  end if;

  update public.rep_visit_followup
  set status = 'completed',
      outcome_notes = nullif(btrim(p_outcome_notes), ''),
      completed_at = now(),
      updated_at = now()
  where id = p_followup_id
  returning * into v_rec;

  return v_rec;
end $$;

create or replace function app.enqueue_due_rep_followups()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
  v_rec record;
begin
  perform app.assert_office();

  for v_rec in
    select
      f.id as followup_id,
      f.rep_id,
      u.full_name as rep_name,
      au.email as rep_email,
      s.id as salon_id,
      s.name as salon_name,
      s.address as salon_address,
      f.followup_due_at,
      f.context_notes
    from public.rep_visit_followup f
    join public.user_profile u on u.id = f.rep_id
    left join auth.users au on au.id = f.rep_id
    join public.salon s on s.id = f.salon_id
    where f.status = 'scheduled'
      and f.followup_due_at <= now()
      and not exists (
        select 1 from control.notification_queue q
        where q.event_kind = 'rep_followup_reminder'
          and (q.metadata->>'followup_id')::uuid = f.id
      )
  loop
    if v_rec.rep_email is not null then
      insert into control.notification_queue (
        event_kind,
        recipient_role,
        recipient_id,
        recipient_email,
        subject,
        body_text,
        metadata
      ) values (
        'rep_followup_reminder',
        'rep',
        v_rec.rep_id,
        v_rec.rep_email,
        'Reminder: Follow-up visit due for ' || v_rec.salon_name,
        'You have a scheduled follow-up visit for ' || v_rec.salon_name || ' scheduled for ' || to_char(v_rec.followup_due_at, 'YYYY-MM-DD HH24:MI') || '. Notes: ' || coalesce(v_rec.context_notes, 'None'),
        jsonb_build_object(
          'followup_id', v_rec.followup_id,
          'rep_name', v_rec.rep_name,
          'salon_id', v_rec.salon_id,
          'salon_name', v_rec.salon_name,
          'salon_address', v_rec.salon_address,
          'due_at', v_rec.followup_due_at,
          'notes', v_rec.context_notes
        )
      );
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;

-- ------------------------------------------------------------- grants --------

grant execute on function app.salon_submit_product_dispute(uuid, uuid, jsonb, text[], text) to authenticated;
grant execute on function app.office_resolve_product_dispute(uuid, uuid, text, text, bigint) to authenticated;
grant execute on function app.salon_list_product_disputes() to authenticated;
grant execute on function app.office_list_product_disputes(text) to authenticated;
grant execute on function app.rep_schedule_visit_followup(uuid, uuid, uuid, timestamptz, text) to authenticated;
grant execute on function app.rep_list_scheduled_followups(text) to authenticated;
grant execute on function app.rep_complete_followup(uuid, uuid, text) to authenticated;
grant execute on function app.enqueue_due_rep_followups() to authenticated;
