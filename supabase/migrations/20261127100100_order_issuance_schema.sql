-- Minimal coherent scope (MJ's descope of 2026-11-27), slice M1, part 2: the schema of an invoice issued on a
-- confirmed order, with no delivery.
--
-- The flow: draft -> confirmed -> invoiced. Issuance (slice M2, app.office_issue_order_invoice) writes the gapless
-- number, the issue-time snapshot and the sale stock movement in one transaction. Paid / Partially paid is derived on
-- read (slice M3); no status is written for it. The delivery path (confirmed -> delivered) is unchanged: the two
-- paths are exclusive by state, because issuance needs the status `confirmed` and the transition guard does not
-- let an invoiced order be delivered.
--
-- The signature rule (D-49) is NOT relaxed: every invoice that finalises a delivery still refuses without an unused
-- signed acknowledgement. An invoice issued on an order with no delivery hands over no goods, so the gate has
-- nothing to check and returns. The owner's descope of 2026-11-27 defers deliveries and signatures together.

-- ---------------------------------------------------------------- 1. the order ----
alter table public.sales_order
  add column invoiced_at timestamptz,
  add constraint sales_order_invoiced check ((status = 'invoiced') = (invoiced_at is not null));

comment on column public.sales_order.invoiced_at is
  'Minimal scope, 2026-11-27. Set once, when the order is invoiced (app.office_issue_order_invoice). Null unless the status is invoiced.';

-- The transition guard: migration 20261104090000's, plus confirmed -> invoiced and an issue time that is final.
-- An invoiced order is final: it can be neither cancelled nor closed (no rule exists for undoing an issued
-- invoice; a credit note is Phase 2, ORD-06), and its stock has already left the warehouse.
create or replace function control.sales_order_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '42501', message = 'orders are never deleted; cancel them';
  end if;
  if (new.id, new.client_id, new.salon_id, new.rep_id, new.rep_day_id, new.visit_id, new.plan, new.delivery_mode,
      new.subtotal_paisa, new.discount_paisa, new.total_paisa, new.discount_approval_id, new.created_at,
      new.created_at_client, new.source_channel, new.created_by, new.assigned_rep_id, new.intake_card_id,
      new.discount_by_owner)
     is distinct from
     (old.id, old.client_id, old.salon_id, old.rep_id, old.rep_day_id, old.visit_id, old.plan, old.delivery_mode,
      old.subtotal_paisa, old.discount_paisa, old.total_paisa, old.discount_approval_id, old.created_at,
      old.created_at_client, old.source_channel, old.created_by, old.assigned_rep_id, old.intake_card_id,
      old.discount_by_owner) then
    raise exception using errcode = '42501', message = 'an order''s parties and amounts are immutable';
  end if;
  if old.status in ('cancelled', 'closed', 'invoiced') then
    raise exception using errcode = '42501', message = 'a cancelled, invoiced or closed order is final';
  end if;
  if old.status <> 'draft' and (new.hold_credit, new.hold_discount, new.credit_snapshot, new.credit_override_by,
                                new.credit_override_reason, new.confirmed_at)
                               is distinct from (old.hold_credit, old.hold_discount, old.credit_snapshot,
                                                 old.credit_override_by, old.credit_override_reason, old.confirmed_at) then
    raise exception using errcode = '42501', message = 'a confirmed order''s checks are final';
  end if;
  -- The issue time is written once, by the transition to invoiced, and never again.
  if new.invoiced_at is distinct from old.invoiced_at
     and not (new.status = 'invoiced' and old.status <> 'invoiced' and old.invoiced_at is null) then
    raise exception using errcode = '42501', message = 'an invoice issue time is final';
  end if;
  if new.status is distinct from old.status and (old.status, new.status) not in (
       ('draft'::public.order_status, 'confirmed'::public.order_status), ('draft', 'cancelled'),
       ('confirmed', 'cancelled'), ('confirmed', 'partially_delivered'), ('confirmed', 'delivered'),
       ('confirmed', 'invoiced'),
       ('partially_delivered', 'delivered'), ('delivered', 'closed')) then
    raise exception using errcode = '42501', message = 'that order status change is not allowed (ORD-03)';
  end if;
  return new;
end $$;

-- --------------------------------------------------------------- 2. the invoice ----
-- An invoice is finalised by exactly one thing: a delivery (as before) or an issuance on a confirmed order.
-- issue_client_id is the idempotency key of the issuance. One issuance per order.
alter table public.invoice
  alter column delivery_id drop not null,
  add column issue_client_id uuid;

create unique index invoice_issue_client_id_key on public.invoice (issue_client_id);
create unique index invoice_one_issue_per_order on public.invoice (order_id) where delivery_id is null;

alter table public.invoice
  add constraint invoice_source check ((delivery_id is null) <> (issue_client_id is null));

-- delivered_by is who handed the goods over. An invoice issued on an order with no delivery has nobody: the stamp
-- is required exactly when there is a delivery. NOT VALID as before, so rows older than migration 20261105130100
-- are not re-judged (invoices are append-only, H-06).
alter table public.invoice drop constraint invoice_delivered_by_set;
alter table public.invoice
  add constraint invoice_delivered_by_set check ((delivery_id is null) = (delivered_by is null)) not valid;

comment on table public.invoice is
  'ORD-04, ADM-03. Immutable (doc 04): corrections are credit notes (Phase 2). One per delivery, or (minimal scope, 2026-11-27) one per confirmed order issued with no delivery; the number is gapless per financial year.';
comment on column public.invoice.issue_client_id is
  'Minimal scope, 2026-11-27. The idempotency key of app.office_issue_order_invoice. Null on every invoice a delivery finalised.';

-- ------------------------------------------------------------ 3. the schedule ----
-- PAY-01: the schedule starts on the delivery''s Karachi date, or, for an invoice with no delivery, on the day it
-- was issued (control.invoice_issue has stamped issued_at just before).
create or replace function control.invoice_installments() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_on date;
begin
  select (d.delivered_at at time zone 'Asia/Karachi')::date into v_on from public.delivery d where d.id = new.delivery_id;
  if v_on is null then
    v_on := (new.issued_at at time zone 'Asia/Karachi')::date;
  end if;
  insert into public.installment (invoice_id, salon_id, seq, of_count, pct_of_total, due_on, amount_due_paisa)
  select new.id, new.salon_id, s.inst_no, s.inst_count, s.pct_of_total, s.due_on, s.amount_paisa
  from app.plan_schedule(new.plan, new.total_paisa, v_on) s;
  return new;
end $$;

create or replace function control.backfill_installments() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  insert into public.installment (invoice_id, salon_id, seq, of_count, pct_of_total, due_on, amount_due_paisa)
  select i.id, i.salon_id, s.inst_no, s.inst_count, s.pct_of_total, s.due_on, s.amount_paisa
  from public.invoice i
  left join public.delivery d on d.id = i.delivery_id
  cross join lateral app.plan_schedule(i.plan, i.total_paisa,
                                       coalesce((d.delivered_at at time zone 'Asia/Karachi')::date,
                                                (i.issued_at at time zone 'Asia/Karachi')::date)) s
  where not exists (select 1 from public.installment x where x.invoice_id = i.id);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- --------------------------------------------------------- 4. the signature gate ----
-- Unchanged for every delivery. An invoice with no delivery hands over no goods, so there is nothing to
-- acknowledge and no use to record.
create or replace function control.invoice_signature_gate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  d     public.delivery;
  v_h   text;
  v_sub uuid;
  v_sig uuid;
begin
  if auth.uid() is null then return null; end if;               -- not an API caller (a migration or a fixture)
  if new.delivery_id is null then return null; end if;          -- issued on an order: no goods were handed over
  select * into d from public.delivery where id = new.delivery_id;
  select app.delivery_lines_hash(d.salon_id, d.order_id, coalesce(jsonb_agg(jsonb_build_object('sku_id', t.sku_id, 'qty', t.qty)), '[]'::jsonb))
    into v_h from (select dl.sku_id, sum(dl.qty)::integer qty from public.delivery_line dl where dl.delivery_id = d.id group by dl.sku_id) t;
  -- A rep's delivery is the order's one undecided submission with exactly these goods.
  select s.id into v_sub from public.delivery_submission s
   where s.order_id = d.order_id and app.submission_lines_hash(s.id) = v_h
     and not exists (select 1 from public.delivery_submission_decision x where x.submission_id = s.id)
   limit 1;
  select g.id into v_sig from public.delivery_signature g
   where g.order_id = d.order_id and g.outcome = 'signed' and g.lines_hash = v_h
     and g.submission_id is not distinct from v_sub
     and not exists (select 1 from public.delivery_signature_use u where u.signature_id = g.id)
   order by g.signed_at desc, g.id limit 1;
  if v_sig is null then
    raise exception using errcode = '55000',
      message = 'a delivery is final only with the salon''s signed acknowledgement of exactly these goods and the office''s approval (D-49)';
  end if;
  insert into public.delivery_signature_use (signature_id, delivery_id) values (v_sig, d.id);
  return null;
end $$;

-- -------------------------------------------------------------- 5. the document ----
-- The builder, as migration 20261105220000 wrote it, with one difference: the lines and the quantity come from the
-- delivery's lines, or, for an invoice issued on an order with no delivery, from the order's lines. Every other
-- key is as before; for a delivery's invoice the output is byte for byte the same.
create or replace function app.invoice_document_live(p_invoice_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  i      public.invoice;
  d      public.delivery;
  s      public.salon;
  dr     public.invoice_draft_version;
  v_area text;
  v_plan text;
  v_fy   integer;
  v_cname text; v_cphone text;
  v_officer text; v_deliverer text;
  v_lines jsonb;
  v_qty  bigint;
begin
  select * into i from public.invoice where id = p_invoice_id;
  if i.id is null then return null; end if;
  select * into d from public.delivery where id = i.delivery_id;
  select * into s from public.salon where id = i.salon_id;
  select a.name into v_area from public.area a where a.id = s.area_id;
  select t ->> 'name' into v_plan
  from public.app_config c, jsonb_array_elements(c.value) t
  where c.key = 'plan.templates' and t ->> 'code' = i.plan::text;
  select c.name, c.phone into v_cname, v_cphone from public.salon_contact c where c.salon_id = s.id and c.is_primary and c.active limit 1;
  select u.full_name into v_officer from public.user_profile u where u.id = i.commission_rep_id;
  select u.full_name into v_deliverer from public.user_profile u where u.id = i.delivered_by;
  select * into dr from public.invoice_draft_version where order_id = i.order_id order by version desc limit 1;
  v_fy := substring(i.number from 5 for 2)::integer;               -- INV-27-000001: the number carries its financial year
  -- The lines: the delivery's, or the order's own when the invoice was issued with no delivery.
  select x.lines, x.qty into v_lines, v_qty
  from (
    select coalesce(jsonb_agg(jsonb_build_object(
             'line_no', l.line_no, 'sku_id', l.sku_id, 'sku_code', l.sku_code, 'product', l.brand_label || ' ' || l.name,
             'variant', l.variant,
             'description', coalesce(nullif(btrim(dr.line_text ->> l.sku_id::text), ''), l.brand_label || ' ' || l.name || ' ' || l.variant),
             'uom', case when l.size_value is not null
                         then trim(trailing '.' from trim(trailing '0' from l.size_value::text)) || ' ' || l.unit else l.unit end,
             'expiry', null,
             'qty', l.qty, 'list_price_paisa', l.list_price_paisa,
             'unit_price_paisa', l.unit_price_paisa,
             'discount_paisa', (l.list_price_paisa - l.unit_price_paisa) * l.qty,
             'gross_paisa', l.list_price_paisa * l.qty,
             'line_total_paisa', l.line_total_paisa)
           order by l.line_no), '[]'::jsonb) as lines,
           coalesce(sum(l.qty), 0) as qty
    from (
      select ol.line_no, k.id sku_id, k.code sku_code, p.brand_label, p.name, k.variant, k.size_value, k.unit,
             dl.qty, dl.list_price_paisa, dl.unit_price_paisa, dl.line_total_paisa
      from public.delivery_line dl
      join public.sales_order_line ol on ol.id = dl.order_line_id
      join public.sku k on k.id = dl.sku_id
      join public.product p on p.id = k.product_id
      where dl.delivery_id = i.delivery_id
      union all
      select ol.line_no, k.id, k.code, p.brand_label, p.name, k.variant, k.size_value, k.unit,
             ol.qty, ol.list_price_paisa, ol.unit_price_paisa, ol.line_total_paisa
      from public.sales_order_line ol
      join public.sku k on k.id = ol.sku_id
      join public.product p on p.id = k.product_id
      where ol.order_id = i.order_id and i.delivery_id is null
    ) l
  ) x;
  return jsonb_build_object(
    'version', 2,
    'status', 'issued',
    'number', i.number,
    'financial_year', (2000 + v_fy - 1)::text || '-' || lpad(v_fy::text, 2, '0'),
    'issued_at', i.issued_at,
    'issue_date', (i.issued_at at time zone 'Asia/Karachi')::date,
    'order_reference', upper(left(i.order_id::text, 8)),
    'company', coalesce((select c.value from public.app_config c where c.key = 'company.profile'), '{}'::jsonb),
    'bank_accounts', coalesce((select c.value from public.app_config c where c.key = 'company.bank_accounts'), '[]'::jsonb),
    'salon', jsonb_build_object('name', s.name, 'address', s.address, 'area', v_area),
    'customer', jsonb_build_object('reference', upper(left(s.id::text, 8)), 'name', s.name, 'contact_person', v_cname,
                                   'telephone', v_cphone, 'billing_address', s.address, 'area', v_area),
    'sales_officer', v_officer,
    'delivery_person', v_deliverer,
    'delivery', jsonb_build_object('delivered_at', d.delivered_at, 'received_by_name', d.received_by_name, 'status', d.status),
    'plan', jsonb_build_object('code', i.plan, 'name', v_plan),
    'lines', v_lines,
    'totals', jsonb_build_object('subtotal_paisa', i.subtotal_paisa, 'discount_paisa', i.discount_paisa, 'total_paisa', i.total_paisa),
    'total_qty', v_qty,
    'notes', dr.notes,
    'payment_instructions', dr.payment_instructions,
    'schedule', coalesce((
      select jsonb_agg(jsonb_build_object(
               'no', x.seq, 'of', x.of_count, 'due_on', x.due_on, 'pct', x.pct_of_total, 'amount_paisa', x.amount_due_paisa)
             order by x.seq)
      from public.installment x where x.invoice_id = i.id), '[]'::jsonb),
    'notices', jsonb_build_array(
      jsonb_build_object('code', 'no_paper_receipts',
        'en', 'Only the numbered receipt the system sends to your registered phone is valid. A paper receipt is not valid.',
        'ur', 'صرف وہ نمبر والی رسید درست ہے جو سسٹم آپ کے رجسٹرڈ فون پر بھیجتا ہے۔ کاغذی رسید درست نہیں۔'),
      jsonb_build_object('code', 'official_accounts_only',
        'en', 'Pay only into the company accounts printed on this invoice. Never pay a rep''s personal account or wallet.',
        'ur', 'ادائیگی صرف اس انوائس پر چھپے کمپنی کے اکاؤنٹس میں کریں۔ کسی ریپ کے ذاتی اکاؤنٹ یا والیٹ میں ہرگز نہیں۔')));
end $$;

revoke execute on function control.backfill_installments(), control.invoice_installments(), control.invoice_signature_gate()
  from public, anon, authenticated, service_role;
