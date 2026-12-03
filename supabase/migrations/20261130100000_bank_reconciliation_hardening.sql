-- =============================================================================
-- Migration: 20261130100000_bank_reconciliation_hardening.sql
-- Description:
--   - Bank Reconciliation Hardening (PAY-06)
--   - Maker != Checker Enforcement (H-12): office users cannot reconcile payments
--     or deposits they recorded themselves.
--   - Statement Line Deduplication: unique dedup_hash per line to prevent duplicate imports.
--   - Reconciliation Candidates RPC: fuzzy matching candidates for unmatched lines.
-- Invariants:
--   - Deny by default; office AAL2 for modifications
--   - Append-only audit trail
--   - Money in integer paisa (bigint)
-- =============================================================================

-- 1. Add deduplication and suggestion columns to bank_statement_line
alter table public.bank_statement_line
  add column if not exists dedup_hash text,
  add column if not exists suggested_payment_id uuid references public.payment (id),
  add column if not exists suggested_deposit_id uuid references public.bank_deposit (id),
  add column if not exists confidence_score numeric(4,2),
  add column if not exists match_reason text;

create unique index if not exists uq_bank_statement_line_dedup
  on public.bank_statement_line (dedup_hash)
  where dedup_hash is not null;

create index if not exists idx_bank_statement_line_suggested_pay
  on public.bank_statement_line (suggested_payment_id)
  where suggested_payment_id is not null;

create index if not exists idx_bank_statement_line_suggested_dep
  on public.bank_statement_line (suggested_deposit_id)
  where suggested_deposit_id is not null;

-- 2. Update app.office_import_bank_statement with deduplication hash and candidate tagging
create or replace function app.office_import_bank_statement(
  p_bank_name text,
  p_account_number text,
  p_filename text,
  p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_import_id uuid;
  v_elem jsonb;
  v_line_no integer := 0;
  v_total_lines integer := 0;
  v_inserted_lines integer := 0;
  v_auto_matched integer := 0;
  v_date date;
  v_desc text;
  v_ref text;
  v_amount bigint;
  v_balance bigint;
  v_matched_payment uuid;
  v_matched_deposit uuid;
  v_suggested_payment uuid;
  v_suggested_deposit uuid;
  v_match_method text;
  v_match_reason text;
  v_confidence numeric(4,2);
  v_dedup_hash text;
  v_payment_recorder uuid;
  v_deposit_creator uuid;
begin
  if not app.is_office() then
    perform app.raise_denied('bank statement import requires office role');
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception using errcode = '22023', message = 'statement lines array cannot be empty';
  end if;

  v_total_lines := jsonb_array_length(p_lines);

  insert into public.bank_statement_import (bank_name, account_number, filename, line_count, imported_by)
  values (btrim(p_bank_name), nullif(btrim(p_account_number), ''), btrim(p_filename), v_total_lines, v_actor_id)
  returning id into v_import_id;

  for v_elem in select * from jsonb_array_elements(p_lines)
  loop
    v_line_no := v_line_no + 1;
    v_date := (v_elem->>'txn_date')::date;
    v_desc := coalesce(btrim(v_elem->>'description'), 'Transaction');
    v_ref := nullif(btrim(v_elem->>'reference'), '');
    v_amount := (v_elem->>'amount_paisa')::bigint;
    v_balance := (v_elem->>'balance_paisa')::bigint;

    v_matched_payment := null;
    v_matched_deposit := null;
    v_suggested_payment := null;
    v_suggested_deposit := null;
    v_match_method := null;
    v_match_reason := null;
    v_confidence := null;

    -- Calculate SHA-256 line deduplication hash based on stable statement fields
    v_dedup_hash := encode(sha256(convert_to(
      coalesce(btrim(p_bank_name), '') || '|' ||
      coalesce(btrim(p_account_number), '') || '|' ||
      v_date::text || '|' ||
      v_amount::text || '|' ||
      coalesce(v_ref, '') || '|' ||
      v_desc,
      'utf8'
    )), 'hex');

    -- Skip duplicate line if already imported
    if exists (select 1 from public.bank_statement_line where dedup_hash = v_dedup_hash) then
      continue;
    end if;

    v_inserted_lines := v_inserted_lines + 1;

    -- Only attempt match for inflow (positive amount)
    if v_amount > 0 then
      -- 1. Check for matching un-matched bank transfer payment
      select p.id, p.recorded_by into v_matched_payment, v_payment_recorder
      from public.payment p
      left join public.bank_statement_line bsl on bsl.matched_payment_id = p.id
      where p.method = 'bank_transfer'
        and p.amount_paisa = v_amount
        and bsl.id is null
        and (
          (v_ref is not null and p.bank_reference is not null and btrim(lower(p.bank_reference)) = btrim(lower(v_ref)))
          or (abs(p.recorded_at::date - v_date) <= 3)
        )
      order by
        case when v_ref is not null and p.bank_reference is not null and btrim(lower(p.bank_reference)) = btrim(lower(v_ref)) then 0 else 1 end,
        abs(p.recorded_at::date - v_date) asc
      limit 1;

      if v_matched_payment is not null then
        v_match_method := 'auto_exact';
        v_match_reason := 'Exact amount and date window match against salon bank transfer';
        v_confidence := 1.00;
        v_auto_matched := v_auto_matched + 1;
      else
        -- 2. Check for matching un-matched bank deposit
        select bd.id, bd.recorded_by into v_matched_deposit, v_deposit_creator
        from public.bank_deposit bd
        left join public.bank_statement_line bsl on bsl.matched_deposit_id = bd.id
        where bd.amount_paisa = v_amount
          and bsl.id is null
          and (
            (v_ref is not null and bd.reference is not null and btrim(lower(bd.reference)) = btrim(lower(v_ref)))
            or (abs(bd.deposited_on - v_date) <= 3)
          )
        order by
          case when v_ref is not null and bd.reference is not null and btrim(lower(bd.reference)) = btrim(lower(v_ref)) then 0 else 1 end,
          abs(bd.deposited_on - v_date) asc
        limit 1;

        if v_matched_deposit is not null then
          v_match_method := 'auto_exact';
          v_match_reason := 'Exact amount and date window match against office bank deposit';
          v_confidence := 1.00;
          v_auto_matched := v_auto_matched + 1;
        end if;
      end if;
    end if;

    insert into public.bank_statement_line (
      import_id, line_no, txn_date, description, reference, amount_paisa, balance_paisa,
      status, matched_payment_id, matched_deposit_id, match_method, matched_by, matched_at,
      dedup_hash, suggested_payment_id, suggested_deposit_id, confidence_score, match_reason
    )
    values (
      v_import_id, v_line_no, v_date, v_desc, v_ref, v_amount, v_balance,
      case when v_match_method is not null then 'matched' else 'unmatched' end,
      v_matched_payment, v_matched_deposit, v_match_method,
      case when v_match_method is not null then v_actor_id else null end,
      case when v_match_method is not null then now() else null end,
      v_dedup_hash, v_suggested_payment, v_suggested_deposit, v_confidence, v_match_reason
    );
  end loop;

  update public.bank_statement_import set line_count = v_inserted_lines where id = v_import_id;

  return jsonb_build_object(
    'import_id', v_import_id,
    'line_count', v_inserted_lines,
    'auto_matched_count', v_auto_matched,
    'unmatched_count', v_inserted_lines - v_auto_matched
  );
end;
$$;

-- 3. Hardened Manual Match with Maker != Checker (H-12)
create or replace function app.office_match_statement_line(
  p_line_id uuid,
  p_payment_id uuid default null,
  p_deposit_id uuid default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_line public.bank_statement_line%rowtype;
  v_payment_recorder uuid;
  v_deposit_creator uuid;
begin
  if not app.is_office() then
    perform app.raise_denied('matching statement line requires office role');
  end if;

  if (p_payment_id is null and p_deposit_id is null) or (p_payment_id is not null and p_deposit_id is not null) then
    raise exception using errcode = '22023', message = 'must provide exactly one of payment_id or deposit_id';
  end if;

  select * into v_line from public.bank_statement_line where id = p_line_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'bank statement line not found';
  end if;

  if p_payment_id is not null then
    perform 1 from public.bank_statement_line where matched_payment_id = p_payment_id and id <> p_line_id;
    if found then
      raise exception using errcode = '23505', message = 'payment is already matched to another statement line';
    end if;

    select recorded_by into v_payment_recorder from public.payment where id = p_payment_id;
    if not found then
      raise exception using errcode = 'P0002', message = 'target payment does not exist';
    end if;

    -- Enforce Maker != Checker (H-12): The user who recorded the payment cannot verify/reconcile it.
    if v_payment_recorder is not null and v_payment_recorder = v_actor_id then
      raise exception using errcode = '42501',
        message = 'Maker != Checker violation: you cannot reconcile a payment you recorded (doc 06 / H-12). Another office user or owner must verify.';
    end if;

    update public.bank_statement_line
    set status = 'manual_match',
        matched_payment_id = p_payment_id,
        matched_deposit_id = null,
        match_method = 'manual',
        matched_by = v_actor_id,
        matched_at = now(),
        notes = p_notes,
        confidence_score = 1.00,
        match_reason = coalesce(p_notes, 'Manually matched by office user')
    where id = p_line_id;
  else
    perform 1 from public.bank_statement_line where matched_deposit_id = p_deposit_id and id <> p_line_id;
    if found then
      raise exception using errcode = '23505', message = 'bank deposit is already matched to another statement line';
    end if;

    select recorded_by into v_deposit_creator from public.bank_deposit where id = p_deposit_id;
    if not found then
      raise exception using errcode = 'P0002', message = 'target bank deposit does not exist';
    end if;

    -- Enforce Maker != Checker (H-12): The user who created the deposit cannot verify/reconcile it.
    if v_deposit_creator is not null and v_deposit_creator = v_actor_id then
      raise exception using errcode = '42501',
        message = 'Maker != Checker violation: you cannot reconcile a bank deposit you created (doc 06 / H-12). Another office user or owner must verify.';
    end if;

    update public.bank_statement_line
    set status = 'manual_match',
        matched_payment_id = null,
        matched_deposit_id = p_deposit_id,
        match_method = 'manual',
        matched_by = v_actor_id,
        matched_at = now(),
        notes = p_notes,
        confidence_score = 1.00,
        match_reason = coalesce(p_notes, 'Manually matched by office user')
    where id = p_line_id;
  end if;

  return jsonb_build_object('line_id', p_line_id, 'status', 'manual_match');
end;
$$;

-- 4. Find Reconciliation Candidates for an Unmatched Statement Line
create or replace function app.office_find_reconciliation_candidates(
  p_line_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_line public.bank_statement_line%rowtype;
  v_candidates jsonb := '[]'::jsonb;
begin
  if not app.is_office() then
    perform app.raise_denied('finding reconciliation candidates requires office role');
  end if;

  select * into v_line from public.bank_statement_line where id = p_line_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'statement line not found';
  end if;

  -- Gather candidate payments and deposits matching amount or within date range
  select coalesce(jsonb_agg(candidate_row), '[]'::jsonb)
  into v_candidates
  from (
    -- Candidate payments (bank transfers)
    select
      'payment' as candidate_type,
      p.id as candidate_id,
      p.amount_paisa,
      p.recorded_at::date as transaction_date,
      p.bank_reference as reference,
      s.name as entity_name,
      up.full_name as recorder_name,
      (p.recorded_by = v_actor_id) as is_maker,
      -- Score calculation: 50 pts for exact amount, 30 for ref match, up to 20 for date proximity
      round(
        (case when p.amount_paisa = v_line.amount_paisa then 50 else 0 end) +
        (case when v_line.reference is not null and p.bank_reference is not null and lower(btrim(p.bank_reference)) = lower(btrim(v_line.reference)) then 30 else 0 end) +
        greatest(0, 20 - abs(p.recorded_at::date - v_line.txn_date) * 3)
      )::integer as match_score,
      case
        when p.amount_paisa = v_line.amount_paisa and v_line.reference is not null and lower(btrim(coalesce(p.bank_reference, ''))) = lower(btrim(v_line.reference))
          then 'Exact Paisa & UTR Match'
        when p.amount_paisa = v_line.amount_paisa
          then 'Exact Paisa Match (Date: ' || p.recorded_at::date || ')'
        else 'Fuzzy Amount / Date Match'
      end as score_reason
    from public.payment p
    join public.salon s on s.id = p.salon_id
    left join public.user_profile up on up.id = p.recorded_by
    left join public.bank_statement_line bsl on bsl.matched_payment_id = p.id
    where p.method = 'bank_transfer'
      and bsl.id is null
      and (
        p.amount_paisa = v_line.amount_paisa
        or abs(p.recorded_at::date - v_line.txn_date) <= 5
      )

    union all

    -- Candidate cash deposits
    select
      'deposit' as candidate_type,
      bd.id as candidate_id,
      bd.amount_paisa,
      bd.deposited_on as transaction_date,
      bd.reference as reference,
      bd.bank_name as entity_name,
      up.full_name as recorder_name,
      (bd.recorded_by = v_actor_id) as is_maker,
      round(
        (case when bd.amount_paisa = v_line.amount_paisa then 50 else 0 end) +
        (case when v_line.reference is not null and bd.reference is not null and lower(btrim(bd.reference)) = lower(btrim(v_line.reference)) then 30 else 0 end) +
        greatest(0, 20 - abs(bd.deposited_on - v_line.txn_date) * 3)
      )::integer as match_score,
      case
        when bd.amount_paisa = v_line.amount_paisa and v_line.reference is not null and lower(btrim(coalesce(bd.reference, ''))) = lower(btrim(v_line.reference))
          then 'Exact Paisa & Ref Match'
        when bd.amount_paisa = v_line.amount_paisa
          then 'Exact Paisa Match (Deposit Date: ' || bd.deposited_on || ')'
        else 'Fuzzy Date Match'
      end as score_reason
    from public.bank_deposit bd
    left join public.user_profile up on up.id = bd.recorded_by
    left join public.bank_statement_line bsl on bsl.matched_deposit_id = bd.id
    where bsl.id is null
      and (
        bd.amount_paisa = v_line.amount_paisa
        or abs(bd.deposited_on - v_line.txn_date) <= 5
      )
    order by match_score desc
    limit 10
  ) candidate_row;

  return jsonb_build_object(
    'line_id', p_line_id,
    'statement_amount_paisa', v_line.amount_paisa,
    'statement_date', v_line.txn_date,
    'statement_reference', v_line.reference,
    'candidates', v_candidates
  );
end;
$$;

grant execute on function app.office_find_reconciliation_candidates(uuid) to authenticated, service_role;
