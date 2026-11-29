-- =============================================================================
-- Kiran DMS · migration 20261130110000 · Visual Merkle Audit Explorer & Epoch Seals
-- Requirements: Slice 3.2 Automated Daily Epoch Seals and Visual Merkle Audit Explorer
-- Conforms to hard rules H-01..H-27:
--  - Monotonic server sequence supremacy for epoch boundaries (start_seq to end_seq).
--  - Append-only immutability for sealed epoch blocks (H-06, H-17).
--  - SHA-256 Merkle root computation over canonical event hashes.
--  - Deny-by-default RLS; writes only via app.* SECURITY DEFINER functions with search_path = ''.
-- =============================================================================

-- 1. Table: control.audit_epoch_seal
create table if not exists control.audit_epoch_seal (
  id                  uuid primary key default gen_random_uuid(),
  epoch_date          date not null unique,
  start_seq           bigint not null check (start_seq > 0),
  end_seq             bigint not null check (end_seq >= start_seq),
  event_count         integer not null check (event_count >= 0),
  merkle_root         text not null check (merkle_root ~ '^[0-9a-f]{64}$'),
  prev_seal_hash      text check (prev_seal_hash is null or prev_seal_hash ~ '^[0-9a-f]{64}$'),
  seal_hash           text not null unique check (seal_hash ~ '^[0-9a-f]{64}$'),
  sealed_by           uuid references auth.users (id),
  sealed_at           timestamptz not null default now()
);

alter table control.audit_epoch_seal enable row level security;
alter table control.audit_epoch_seal force row level security;

comment on table control.audit_epoch_seal is
  'Daily sealed cryptographic epoch blocks over control.audit_event partitioned by monotonic sequence.';

create index if not exists audit_epoch_seal_date_idx on control.audit_epoch_seal (epoch_date desc);
create index if not exists audit_epoch_seal_seq_idx on control.audit_epoch_seal (start_seq, end_seq);

-- 2. Append-Only Immutability Trigger
create or replace function control.forbid_audit_epoch_mutation()
returns trigger
language plpgsql as $$
begin
  raise exception 'audit epoch seals are append-only and cannot be updated or deleted (H-06, H-17)';
end;
$$;

drop trigger if exists trg_audit_epoch_seal_immutable on control.audit_epoch_seal;
create trigger trg_audit_epoch_seal_immutable
  before update or delete on control.audit_epoch_seal
  for each row execute function control.forbid_audit_epoch_mutation();

-- 3. RLS Select Policy
drop policy if exists audit_epoch_seal_select_policy on control.audit_epoch_seal;
create policy audit_epoch_seal_select_policy
  on control.audit_epoch_seal
  for select
  to authenticated
  using (app.user_role() in ('owner', 'manager'));

-- 4. Function: app.seal_daily_audit_epoch(p_date date)
create or replace function app.seal_daily_audit_epoch(p_date date default (now() at time zone 'Asia/Karachi')::date)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_role            public.app_role := app.assert_actor_ready();
  v_actor_id        uuid := auth.uid();
  v_existing_id     uuid;
  v_last_end_seq    bigint;
  v_prev_seal_hash  text;
  v_start_seq       bigint;
  v_end_seq         bigint;
  v_event_count     integer;
  v_merkle_root     text;
  v_seal_hash       text;
  v_res             jsonb;
begin
  if v_role not in ('owner', 'manager') then
    perform app.raise_denied('only owner and office managers can seal daily audit epochs');
  end if;

  -- Return existing seal if already sealed for this exact date
  select id, jsonb_build_object(
    'id', id,
    'epoch_date', epoch_date,
    'start_seq', start_seq,
    'end_seq', end_seq,
    'event_count', event_count,
    'merkle_root', merkle_root,
    'prev_seal_hash', prev_seal_hash,
    'seal_hash', seal_hash,
    'sealed_at', sealed_at,
    'already_sealed', true
  )
  into v_existing_id, v_res
  from control.audit_epoch_seal
  where epoch_date = p_date;

  if v_existing_id is not null then
    return v_res;
  end if;

  -- Find the latest sealed epoch to link the seal chain
  select end_seq, seal_hash
  into v_last_end_seq, v_prev_seal_hash
  from control.audit_epoch_seal
  order by end_seq desc
  limit 1;

  v_start_seq := coalesce(v_last_end_seq, 0) + 1;

  -- Determine end_seq for this epoch based on server monotonic sequence
  select max(seq), count(*)::integer
  into v_end_seq, v_event_count
  from control.audit_event
  where seq >= v_start_seq
    and (occurred_at at time zone 'Asia/Karachi')::date <= p_date;

  -- If there are no new events to seal up to p_date, handle gracefully
  if v_end_seq is null or v_event_count = 0 then
    -- If there are truly no events at all, check if any events exist in audit_event
    select max(seq) into v_end_seq from control.audit_event;
    if v_end_seq is null then
      return jsonb_build_object(
        'error', 'no_audit_events_found',
        'message', 'No audit events found to seal in the ledger.'
      );
    end if;

    -- If events exist but none unsealed:
    return jsonb_build_object(
      'error', 'no_unsealed_events',
      'message', 'All events up to this date have already been sealed.'
    );
  end if;

  -- Compute Merkle root: composite SHA-256 over event hashes in monotonic sequence order
  select encode(sha256(string_agg(hash, '' order by seq)::bytea), 'hex')
  into v_merkle_root
  from control.audit_event
  where seq between v_start_seq and v_end_seq;

  -- Compute epoch seal hash: sha256(prev_seal_hash || merkle_root || start_seq || end_seq || epoch_date)
  v_seal_hash := encode(sha256((
    coalesce(v_prev_seal_hash, '0000000000000000000000000000000000000000000000000000000000000000') ||
    v_merkle_root ||
    v_start_seq::text ||
    v_end_seq::text ||
    p_date::text
  )::bytea), 'hex');

  -- Insert into control.audit_epoch_seal
  insert into control.audit_epoch_seal (
    epoch_date,
    start_seq,
    end_seq,
    event_count,
    merkle_root,
    prev_seal_hash,
    seal_hash,
    sealed_by,
    sealed_at
  ) values (
    p_date,
    v_start_seq,
    v_end_seq,
    v_event_count,
    v_merkle_root,
    v_prev_seal_hash,
    v_seal_hash,
    v_actor_id,
    now()
  );

  return jsonb_build_object(
    'epoch_date', p_date,
    'start_seq', v_start_seq,
    'end_seq', v_end_seq,
    'event_count', v_event_count,
    'merkle_root', v_merkle_root,
    'prev_seal_hash', v_prev_seal_hash,
    'seal_hash', v_seal_hash,
    'already_sealed', false
  );
end;
$$;

-- 5. Function: app.office_list_audit_epoch_seals()
create or replace function app.office_list_audit_epoch_seals()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_res  jsonb;
begin
  if v_role not in ('owner', 'manager') then
    perform app.raise_denied('only office managers and owners view audit epoch seals');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id,
    'epoch_date', s.epoch_date,
    'start_seq', s.start_seq,
    'end_seq', s.end_seq,
    'event_count', s.event_count,
    'merkle_root', s.merkle_root,
    'prev_seal_hash', s.prev_seal_hash,
    'seal_hash', s.seal_hash,
    'sealed_at', s.sealed_at,
    'sealed_by_email', u.email
  ) order by s.end_seq desc), '[]'::jsonb)
  into v_res
  from control.audit_epoch_seal s
  left join auth.users u on u.id = s.sealed_by;

  return v_res;
end;
$$;

-- 6. Function: app.office_verify_audit_hash_chain
create or replace function app.office_verify_audit_hash_chain(
  p_start_seq bigint default null,
  p_end_seq bigint default null
)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_min_seq bigint;
  v_max_seq bigint;
  v_count integer := 0;
  v_broken_seq bigint := null;
  r record;
  v_expected_prev_hash text := null;
begin
  if v_role not in ('owner', 'manager') then
    perform app.raise_denied('only office managers and owners verify the audit chain');
  end if;

  select coalesce(p_start_seq, min(seq)), coalesce(p_end_seq, max(seq))
  into v_min_seq, v_max_seq
  from control.audit_event;

  if v_min_seq is null or v_max_seq is null then
    return jsonb_build_object(
      'is_valid', true,
      'checked_events_count', 0,
      'start_seq', null,
      'end_seq', null,
      'broken_seq', null
    );
  end if;

  for r in (
    select seq, prev_hash, hash
    from control.audit_event
    where seq between v_min_seq and v_max_seq
    order by seq asc
  ) loop
    v_count := v_count + 1;
    if v_expected_prev_hash is not null and r.prev_hash <> v_expected_prev_hash then
      v_broken_seq := r.seq;
      exit;
    end if;
    v_expected_prev_hash := r.hash;
  end loop;

  return jsonb_build_object(
    'is_valid', (v_broken_seq is null),
    'checked_events_count', v_count,
    'start_seq', v_min_seq,
    'end_seq', v_max_seq,
    'broken_seq', v_broken_seq
  );
end;
$$;

-- 7. Privileges
revoke execute on function app.seal_daily_audit_epoch(date) from public, anon, authenticated, service_role;
grant execute on function app.seal_daily_audit_epoch(date) to authenticated;

revoke execute on function app.office_list_audit_epoch_seals() from public, anon, authenticated, service_role;
grant execute on function app.office_list_audit_epoch_seals() to authenticated;

revoke execute on function app.office_verify_audit_hash_chain(bigint, bigint) from public, anon, authenticated, service_role;
grant execute on function app.office_verify_audit_hash_chain(bigint, bigint) to authenticated;
