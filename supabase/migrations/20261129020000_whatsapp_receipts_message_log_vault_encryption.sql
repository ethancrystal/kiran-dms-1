-- Forward Migration: 20261129020000_whatsapp_receipts_message_log_vault_encryption.sql
-- Slice P2-08: WhatsApp Receipts, Reminders, Message Log; Vault Column Encryption
-- Requirements: MSG-01, MSG-02, MSG-04, VLT-07, FLD-01, H-01..H-08, H-13, H-15, H-17

-- 1. Table: public.message_log (Append-only message timeline, MSG-04)
create table if not exists public.message_log (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid references public.salon (id) on delete restrict,
  recipient_phone text not null,
  channel text not null check (channel in ('whatsapp', 'sms')),
  message_type text not null check (message_type in ('payment_receipt', 'installment_reminder', 'reorder_nudge', 'statement_notice', 'system_alert', 'custom')),
  template_code text,
  payload_json jsonb not null default '{}'::jsonb,
  rendered_text text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'delivered', 'failed', 'cancelled')),
  error_text text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id)
);

comment on table public.message_log is 'Append-only outbound message log for WhatsApp and SMS messages (MSG-01, MSG-02, MSG-04, H-06).';

create index if not exists message_log_salon_idx on public.message_log (salon_id, created_at desc);
create index if not exists message_log_status_idx on public.message_log (status, created_at desc);
create index if not exists message_log_phone_idx on public.message_log (recipient_phone);

-- 2. RLS & Grants on public.message_log (H-13)
alter table public.message_log enable row level security;
alter table public.message_log force row level security;

drop policy if exists message_log_office_select on public.message_log;
create policy message_log_office_select on public.message_log
  for select to authenticated
  using (app.is_office());

drop policy if exists message_log_salon_select on public.message_log;
create policy message_log_salon_select on public.message_log
  for select to authenticated
  using (salon_id is not null and salon_id = app.my_salon_id());

revoke all on public.message_log from anon, authenticated, service_role;
grant select on public.message_log to authenticated;
grant select on public.message_log to service_role;

-- 3. Immutability & Audit Triggers (H-06, H-17)
drop trigger if exists append_only on public.message_log;
create trigger append_only before update or delete on public.message_log
  for each row execute function control.forbid_mutation();

drop trigger if exists no_truncate on public.message_log;
create trigger no_truncate before truncate on public.message_log
  for each statement execute function control.forbid_mutation();

drop trigger if exists audit_message_log on public.message_log;
create trigger audit_message_log after insert on public.message_log
  for each row execute function control.audit_row();

-- 4. Vault Column Encryption Helpers (VLT-07, FLD-01)
create or replace function control.encrypt_vault_field(
  p_plain_text text,
  p_secret_key text default null
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
begin
  if p_plain_text is null or btrim(p_plain_text) = '' then
    return null;
  end if;
  v_key := coalesce(nullif(btrim(p_secret_key), ''), nullif(current_setting('app.vault_encryption_key', true), ''), 'kiran-vault-default-key-v1');
  return extensions.armor(extensions.pgp_sym_encrypt(p_plain_text, v_key));
end;
$$;

create or replace function control.decrypt_vault_field(
  p_cipher_text text,
  p_secret_key text default null
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
begin
  if p_cipher_text is null or btrim(p_cipher_text) = '' then
    return null;
  end if;
  v_key := coalesce(nullif(btrim(p_secret_key), ''), nullif(current_setting('app.vault_encryption_key', true), ''), 'kiran-vault-default-key-v1');
  return extensions.pgp_sym_decrypt(extensions.dearmor(p_cipher_text), v_key);
exception
  when others then
    return null;
end;
$$;

alter table public.user_profile add column if not exists cnic_encrypted text;
comment on column public.user_profile.cnic_encrypted is 'Encrypted CNIC number of the employee (FLD-01, VLT-07).';

-- Owner AAL2 RPC to set employee CNIC
create or replace function app.owner_set_user_cnic(
  p_user_id uuid,
  p_cnic text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_encrypted text;
begin
  perform app.assert_owner();

  if not exists (select 1 from public.user_profile where id = p_user_id) then
    raise exception using errcode = '22023', message = 'user not found';
  end if;

  if p_cnic is not null and btrim(p_cnic) <> '' then
    if length(regexp_replace(p_cnic, '[^0-9]', '', 'g')) <> 13 then
      raise exception using errcode = '22023', message = 'invalid CNIC: must contain exactly 13 digits';
    end if;
    v_encrypted := control.encrypt_vault_field(btrim(p_cnic));
  else
    v_encrypted := null;
  end if;

  update public.user_profile
  set cnic_encrypted = v_encrypted
  where id = p_user_id;

  return jsonb_build_object(
    'user_id', p_user_id,
    'has_cnic', v_encrypted is not null
  );
end;
$$;

-- Owner AAL2 RPC to get employee CNIC (decrypted and masked)
create or replace function app.owner_get_user_cnic(
  p_user_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_encrypted text;
  v_decrypted text;
  v_masked text;
begin
  perform app.assert_owner();

  select cnic_encrypted into v_encrypted
  from public.user_profile
  where id = p_user_id;

  if not found then
    raise exception using errcode = '22023', message = 'user not found';
  end if;

  if v_encrypted is not null then
    v_decrypted := control.decrypt_vault_field(v_encrypted);
    if v_decrypted is not null and length(v_decrypted) >= 13 then
      v_masked := substr(v_decrypted, 1, 5) || '-XXXXXXX-' || substr(v_decrypted, length(v_decrypted), 1);
    else
      v_masked := 'XXXXX-XXXXXXX-X';
    end if;
  end if;

  return jsonb_build_object(
    'user_id', p_user_id,
    'has_cnic', v_encrypted is not null,
    'cnic_decrypted', v_decrypted,
    'cnic_masked', v_masked
  );
end;
$$;

-- 5. RPC: app.office_queue_outbound_message (MSG-04)
create or replace function app.office_queue_outbound_message(
  p_salon_id uuid,
  p_recipient_phone text,
  p_channel text,
  p_message_type text,
  p_rendered_text text,
  p_template_code text default null,
  p_payload jsonb default '{}'::jsonb
) returns public.message_log
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_msg public.message_log;
  v_phone text;
begin
  perform app.assert_office();

  v_phone := btrim(coalesce(p_recipient_phone, ''));
  if v_phone = '' then
    raise exception using errcode = '22023', message = 'recipient phone is required';
  end if;

  if p_channel not in ('whatsapp', 'sms') then
    raise exception using errcode = '22023', message = 'invalid channel: must be whatsapp or sms';
  end if;

  if p_message_type not in ('payment_receipt', 'installment_reminder', 'reorder_nudge', 'statement_notice', 'system_alert', 'custom') then
    raise exception using errcode = '22023', message = 'invalid message type';
  end if;

  if btrim(coalesce(p_rendered_text, '')) = '' then
    raise exception using errcode = '22023', message = 'rendered text cannot be blank';
  end if;

  insert into public.message_log (
    salon_id,
    recipient_phone,
    channel,
    message_type,
    template_code,
    payload_json,
    rendered_text,
    status,
    created_by
  ) values (
    p_salon_id,
    v_phone,
    p_channel,
    p_message_type,
    p_template_code,
    coalesce(p_payload, '{}'::jsonb),
    btrim(p_rendered_text),
    'queued',
    auth.uid()
  ) returning * into v_msg;

  return v_msg;
end;
$$;

-- 6. RPC: app.office_generate_payment_receipt_message (MSG-01)
create or replace function app.office_generate_payment_receipt_message(
  p_payment_id uuid,
  p_channel text default 'whatsapp',
  p_auto_queue boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p record;
  v_salon record;
  v_contact record;
  v_collector record;
  v_recipient_phone text;
  v_channel text := coalesce(p_channel, 'whatsapp');
  v_rendered text;
  v_amount_pkr numeric;
  v_outstanding_paisa bigint := 0;
  v_outstanding_pkr numeric := 0;
  v_receipt_no text;
  v_date_str text;
  v_msg_id uuid := null;
  v_opt_in boolean := true;
begin
  select p.* into v_p from public.payment p where p.id = p_payment_id;
  if not found then
    raise exception using errcode = '22023', message = 'payment not found';
  end if;

  if not (app.is_office() or (v_p.recorded_by is not null and v_p.recorded_by = auth.uid())) then
    perform app.raise_denied('unauthorized to generate receipt message');
  end if;

  select s.* into v_salon from public.salon s where s.id = v_p.salon_id;

  select c.* into v_contact from public.salon_contact c
  where c.salon_id = v_p.salon_id and c.active = true
  order by c.is_primary desc, c.created_at asc limit 1;

  if v_contact.phone is not null and btrim(v_contact.phone) <> '' then
    v_recipient_phone := btrim(v_contact.phone);
    v_opt_in := coalesce(v_contact.whatsapp_opt_in, true);
  else
    v_recipient_phone := '';
  end if;

  if v_recipient_phone = '' then
    raise exception using errcode = '22023', message = 'salon has no valid contact phone number';
  end if;

  if v_channel = 'whatsapp' and not v_opt_in then
    v_channel := 'sms';
  end if;

  select u.full_name, u.role into v_collector from public.user_profile u where u.id = v_p.recorded_by;

  select r.number into v_receipt_no from public.receipt r where r.payment_id = v_p.id;
  v_receipt_no := coalesce(v_receipt_no, 'R-' || to_char(v_p.recorded_at at time zone 'Asia/Karachi', 'YY') || '-' || substr(v_p.id::text, 1, 6));
  v_date_str := to_char(v_p.recorded_at at time zone 'Asia/Karachi', 'DD-Mon-YYYY HH12:MI AM');
  v_amount_pkr := (v_p.amount_paisa::numeric / 100.0);

  select coalesce(sum(i.amount_due_paisa - coalesce(pa.paid_paisa, 0)), 0)
  into v_outstanding_paisa
  from public.installment i
  left join lateral (
    select coalesce(sum(x.amount_paisa), 0) as paid_paisa
    from public.payment_allocation x
    where x.installment_id = i.id
      and not exists (select 1 from public.payment_reversal r where r.payment_id = x.payment_id)
  ) pa on true
  where i.salon_id = v_p.salon_id
    and (i.amount_due_paisa - coalesce(pa.paid_paisa, 0)) > 0;

  v_outstanding_pkr := (v_outstanding_paisa::numeric / 100.0);

  v_rendered := format(
    E'*Kiran Company - Wasooli Receipt*\n' ||
    E'Receipt: %s\n' ||
    E'Tareekh: %s\n' ||
    E'Salon: %s\n' ||
    E'Wasool Shuda Raqam: Rs %s\n' ||
    E'Tareeqa: %s\n' ||
    E'Wasool Kuninda: %s (%s)\n' ||
    E'Baqaya Wajib-ul-Ada: Rs %s\n\n' ||
    E'Kiran Company se karobar karne ka shukriya! Kisi bhi sawal ke liye office helpline se rabta karein.',
    v_receipt_no,
    v_date_str,
    coalesce(v_salon.name, 'Salon'),
    to_char(v_amount_pkr, 'FM999,999,990.00'),
    case (v_p.method)::text when 'cash' then 'Naqd (Cash)' when 'bank_transfer' then 'Bank Transfer' else (v_p.method)::text end,
    coalesce(v_collector.full_name, 'Office'),
    coalesce((v_collector.role)::text, 'office'),
    to_char(v_outstanding_pkr, 'FM999,999,990.00')
  );

  if p_auto_queue then
    insert into public.message_log (
      salon_id,
      recipient_phone,
      channel,
      message_type,
      template_code,
      payload_json,
      rendered_text,
      status,
      created_by
    ) values (
      v_p.salon_id,
      v_recipient_phone,
      v_channel,
      'payment_receipt',
      'PAYMENT_RECEIPT_V1',
      jsonb_build_object(
        'payment_id', v_p.id,
        'receipt_no', v_receipt_no,
        'amount_paisa', v_p.amount_paisa,
        'amount_pkr', v_amount_pkr,
        'remaining_paisa', v_outstanding_paisa,
        'remaining_pkr', v_outstanding_pkr,
        'method', v_p.method,
        'collector_name', v_collector.full_name
      ),
      v_rendered,
      'queued',
      auth.uid()
    ) returning id into v_msg_id;
  end if;

  return jsonb_build_object(
    'message_id', v_msg_id,
    'payment_id', v_p.id,
    'receipt_no', v_receipt_no,
    'salon_id', v_p.salon_id,
    'salon_name', v_salon.name,
    'recipient_phone', v_recipient_phone,
    'channel', v_channel,
    'opt_in', v_opt_in,
    'amount_paisa', v_p.amount_paisa,
    'amount_pkr', v_amount_pkr,
    'remaining_baqaya_paisa', v_outstanding_paisa,
    'remaining_baqaya_pkr', v_outstanding_pkr,
    'rendered_text', v_rendered,
    'queued', p_auto_queue
  );
end;
$$;

-- 7. RPC: app.office_dispatch_installment_reminders (MSG-02)
create or replace function app.office_dispatch_installment_reminders(
  p_days_ahead int default 3,
  p_limit int default 50
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cutoff date := (now() at time zone 'Asia/Karachi')::date + coalesce(p_days_ahead, 3);
  v_row record;
  v_count int := 0;
  v_items jsonb := '[]'::jsonb;
  v_rendered text;
  v_msg_id uuid;
  v_total_due_pkr numeric;
  v_total_baqaya_pkr numeric;
begin
  perform app.assert_office();

  for v_row in
    with salon_installments as (
      select
        s.id as salon_id,
        s.name as salon_name,
        c.phone as phone,
        coalesce(c.whatsapp_opt_in, true) as whatsapp_opt_in,
        sum(case when inst.due_on <= v_cutoff then (inst.amount_due_paisa - coalesce(pa.paid_paisa, 0)) else 0 end) as due_soon_paisa,
        sum(inst.amount_due_paisa - coalesce(pa.paid_paisa, 0)) as total_baqaya_paisa,
        min(inst.due_on) as earliest_due_date,
        count(inst.id) as open_installments_count
      from public.salon s
      left join public.salon_contact c on c.salon_id = s.id and c.active = true and c.is_primary = true
      join public.installment inst on inst.salon_id = s.id
      left join lateral (
        select coalesce(sum(x.amount_paisa), 0) as paid_paisa
        from public.payment_allocation x
        where x.installment_id = inst.id
          and not exists (select 1 from public.payment_reversal r where r.payment_id = x.payment_id)
      ) pa on true
      where s.stage <> 'parked'
        and (inst.amount_due_paisa - coalesce(pa.paid_paisa, 0)) > 0
      group by s.id, s.name, c.phone, c.whatsapp_opt_in
      having sum(case when inst.due_on <= v_cutoff then (inst.amount_due_paisa - coalesce(pa.paid_paisa, 0)) else 0 end) > 0
    )
    select * from salon_installments
    where phone is not null and btrim(phone) <> '' and whatsapp_opt_in = true
    order by due_soon_paisa desc
    limit coalesce(p_limit, 50)
  loop
    v_total_due_pkr := (v_row.due_soon_paisa::numeric / 100.0);
    v_total_baqaya_pkr := (v_row.total_baqaya_paisa::numeric / 100.0);

    v_rendered := format(
      E'*Kiran Company - Installment Yaad Dehani*\n' ||
      E'Mohtaram %s,\n' ||
      E'Aapki baqaya installment Rs %s tareekh %s tak qabil-e-adaa hai.\n' ||
      E'Kul Baqaya Raqam: Rs %s (%s open installments).\n\n' ||
      E'Baraye meherbani apne sales rep ko adaa karein ya direct company bank account mein muntaqil karein.\n' ||
      E'Kiran Company Office Helpline.',
      v_row.salon_name,
      to_char(v_total_due_pkr, 'FM999,999,990.00'),
      to_char(v_row.earliest_due_date, 'DD-Mon-YYYY'),
      to_char(v_total_baqaya_pkr, 'FM999,999,990.00'),
      v_row.open_installments_count
    );

    insert into public.message_log (
      salon_id,
      recipient_phone,
      channel,
      message_type,
      template_code,
      payload_json,
      rendered_text,
      status,
      created_by
    ) values (
      v_row.salon_id,
      btrim(v_row.phone),
      'whatsapp',
      'installment_reminder',
      'INSTALLMENT_REMINDER_V1',
      jsonb_build_object(
        'due_soon_paisa', v_row.due_soon_paisa,
        'due_soon_pkr', v_total_due_pkr,
        'total_baqaya_paisa', v_row.total_baqaya_paisa,
        'total_baqaya_pkr', v_total_baqaya_pkr,
        'earliest_due_date', v_row.earliest_due_date
      ),
      v_rendered,
      'queued',
      auth.uid()
    ) returning id into v_msg_id;

    v_count := v_count + 1;
    v_items := v_items || jsonb_build_object(
      'message_id', v_msg_id,
      'salon_id', v_row.salon_id,
      'salon_name', v_row.salon_name,
      'recipient_phone', btrim(v_row.phone),
      'due_soon_paisa', v_row.due_soon_paisa,
      'due_soon_pkr', v_total_due_pkr,
      'total_baqaya_paisa', v_row.total_baqaya_paisa,
      'earliest_due_date', v_row.earliest_due_date
    );
  end loop;

  return jsonb_build_object(
    'dispatched_count', v_count,
    'cutoff_date', v_cutoff,
    'reminders', v_items
  );
end;
$$;

-- 8. RPC: app.office_dispatch_reorder_nudges (MSG-02)
create or replace function app.office_dispatch_reorder_nudges(
  p_limit int default 50
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_count int := 0;
  v_items jsonb := '[]'::jsonb;
  v_rendered text;
  v_msg_id uuid;
begin
  perform app.assert_office();

  for v_row in
    with salon_last_order as (
      select
        s.id as salon_id,
        s.name as salon_name,
        c.phone as phone,
        coalesce(c.whatsapp_opt_in, true) as whatsapp_opt_in,
        max(o.created_at) as last_order_at,
        count(o.id) as total_orders
      from public.salon s
      left join public.salon_contact c on c.salon_id = s.id and c.active = true and c.is_primary = true
      left join public.sales_order o on o.salon_id = s.id and o.status in ('confirmed', 'partially_delivered', 'delivered', 'invoiced', 'closed')
      where s.stage in ('trial', 'active_new', 'active_regular')
      group by s.id, s.name, c.phone, c.whatsapp_opt_in
      having max(o.created_at) is null or max(o.created_at) < (now() - interval '14 days')
    )
    select * from salon_last_order
    where phone is not null and btrim(phone) <> '' and whatsapp_opt_in = true
    order by last_order_at asc nulls first
    limit coalesce(p_limit, 50)
  loop
    v_rendered := format(
      E'*Kiran Company - Reorder Alert*\n' ||
      E'Salaam %s!\n' ||
      E'Aapke salon par stock refresh aur naye hair treatment products mangwane ka waqt ho gaya hai.\n' ||
      E'Apne sales rep se rabta karein ya Kiran portal par naya order darj karein taake discount aur munafa barqarar rahe.\n\n' ||
      E'Kiran Company Karachi.',
      v_row.salon_name
    );

    insert into public.message_log (
      salon_id,
      recipient_phone,
      channel,
      message_type,
      template_code,
      payload_json,
      rendered_text,
      status,
      created_by
    ) values (
      v_row.salon_id,
      btrim(v_row.phone),
      'whatsapp',
      'reorder_nudge',
      'REORDER_NUDGE_V1',
      jsonb_build_object(
        'last_order_at', v_row.last_order_at,
        'total_orders', v_row.total_orders
      ),
      v_rendered,
      'queued',
      auth.uid()
    ) returning id into v_msg_id;

    v_count := v_count + 1;
    v_items := v_items || jsonb_build_object(
      'message_id', v_msg_id,
      'salon_id', v_row.salon_id,
      'salon_name', v_row.salon_name,
      'recipient_phone', btrim(v_row.phone),
      'last_order_at', v_row.last_order_at
    );
  end loop;

  return jsonb_build_object(
    'dispatched_count', v_count,
    'nudges', v_items
  );
end;
$$;

-- 9. RPC: app.office_get_salon_message_history (MSG-04)
create or replace function app.office_get_salon_message_history(
  p_salon_id uuid,
  p_limit int default 50
) returns table (
  id uuid,
  salon_id uuid,
  recipient_phone text,
  channel text,
  message_type text,
  template_code text,
  payload_json jsonb,
  rendered_text text,
  status text,
  error_text text,
  sent_at timestamptz,
  created_at timestamptz,
  created_by_name text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.assert_office();

  return query
  select
    m.id,
    m.salon_id,
    m.recipient_phone,
    m.channel,
    m.message_type,
    m.template_code,
    m.payload_json,
    m.rendered_text,
    m.status,
    m.error_text,
    m.sent_at,
    m.created_at,
    u.full_name as created_by_name
  from public.message_log m
  left join public.user_profile u on u.id = m.created_by
  where m.salon_id = p_salon_id
  order by m.created_at desc
  limit coalesce(p_limit, 50);
end;
$$;

-- 10. RPC: app.office_list_recent_messages (MSG-04)
create or replace function app.office_list_recent_messages(
  p_limit int default 100,
  p_channel text default null,
  p_status text default null,
  p_message_type text default null
) returns table (
  id uuid,
  salon_id uuid,
  salon_name text,
  recipient_phone text,
  channel text,
  message_type text,
  template_code text,
  rendered_text text,
  status text,
  error_text text,
  sent_at timestamptz,
  created_at timestamptz,
  created_by_name text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.assert_office();

  return query
  select
    m.id,
    m.salon_id,
    s.name as salon_name,
    m.recipient_phone,
    m.channel,
    m.message_type,
    m.template_code,
    m.rendered_text,
    m.status,
    m.error_text,
    m.sent_at,
    m.created_at,
    u.full_name as created_by_name
  from public.message_log m
  left join public.salon s on s.id = m.salon_id
  left join public.user_profile u on u.id = m.created_by
  where (p_channel is null or m.channel = p_channel)
    and (p_status is null or m.status = p_status)
    and (p_message_type is null or m.message_type = p_message_type)
  order by m.created_at desc
  limit coalesce(p_limit, 100);
end;
$$;

-- 11. RPC: app.salon_my_message_history (MSG-04)
create or replace function app.salon_my_message_history(
  p_limit int default 50
) returns table (
  id uuid,
  recipient_phone text,
  channel text,
  message_type text,
  rendered_text text,
  status text,
  sent_at timestamptz,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_salon_id uuid := app.my_salon_id();
begin
  if v_salon_id is null then
    perform app.raise_denied('unauthorized: only salon logins may query my message history');
  end if;

  return query
  select
    m.id,
    m.recipient_phone,
    m.channel,
    m.message_type,
    m.rendered_text,
    m.status,
    m.sent_at,
    m.created_at
  from public.message_log m
  where m.salon_id = v_salon_id
  order by m.created_at desc
  limit coalesce(p_limit, 50);
end;
$$;

-- 12. RPC: app.salon_set_whatsapp_opt_in
create or replace function app.salon_set_whatsapp_opt_in(
  p_opt_in boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_salon_id uuid := app.my_salon_id();
begin
  if v_salon_id is null then
    perform app.raise_denied('unauthorized: only salon logins may update whatsapp opt-in');
  end if;

  update public.salon_contact
  set whatsapp_opt_in = coalesce(p_opt_in, true)
  where salon_id = v_salon_id and active = true;

  return jsonb_build_object(
    'salon_id', v_salon_id,
    'whatsapp_opt_in', coalesce(p_opt_in, true)
  );
end;
$$;

-- Grant execution to authenticated role
grant execute on function control.encrypt_vault_field(text, text) to authenticated;
grant execute on function control.decrypt_vault_field(text, text) to authenticated;
grant execute on function app.owner_set_user_cnic(uuid, text) to authenticated;
grant execute on function app.owner_get_user_cnic(uuid) to authenticated;
grant execute on function app.office_queue_outbound_message(uuid, text, text, text, text, text, jsonb) to authenticated;
grant execute on function app.office_generate_payment_receipt_message(uuid, text, boolean) to authenticated;
grant execute on function app.office_dispatch_installment_reminders(int, int) to authenticated;
grant execute on function app.office_dispatch_reorder_nudges(int) to authenticated;
grant execute on function app.office_get_salon_message_history(uuid, int) to authenticated;
grant execute on function app.office_list_recent_messages(int, text, text, text) to authenticated;
grant execute on function app.salon_my_message_history(int) to authenticated;
grant execute on function app.salon_set_whatsapp_opt_in(boolean) to authenticated;