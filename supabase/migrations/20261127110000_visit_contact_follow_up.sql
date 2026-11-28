-- =============================================================================
-- Kiran DMS · migration · Visit contact person and salon follow-ups (minimal scope M5)
-- Scope authority: docs/plans/in-progress/2026-11-27-minimal-coherent-scope.md, section 4, M5
-- (MJ's descope of 2026-11-27: "rep checks in at a salon, notes who they spoke to, sets a next
-- follow-up date").
-- Requirements: PIP-02 (visit: who the rep spoke to), PIP-09 (a rep works only on an open day),
-- H-06 (public.visit stays under control.forbid_mutation; this migration does not touch that
-- trigger), H-08 (writes only through SECURITY DEFINER functions with a pinned search_path and an
-- idempotency key), H-13, H-14 (a rep reads follow-ups only through a capped function for salons it
-- holds), H-17.
--
-- 1. public.visit gains contact_person (at most 120 characters). app.log_visit takes it last, so
--    every existing positional call is unchanged, and the name joins the replay comparison: a
--    replayed client_id that carries another name is refused like any other changed fact.
-- 2. public.salon_follow_up is the next follow-up for a salon. Mutable by design: a visit row can
--    never change, so a follow-up that must be reschedulable cannot live on it. Only NOT NULL and
--    length checks; "a closed follow-up is final" lives in the functions, which are its only writers.
-- 3. control.follow_up_request keeps the key of every accepted write. A reschedule or a close
--    changes a row instead of adding one, so without it a stale replay with the same key and a new
--    date could not be told from a new request. It is in control, which the API does not expose.
-- =============================================================================

-- ------------------------------------------------------- visit: contact person ----
alter table public.visit
  add column contact_person text check (contact_person is null or length(contact_person) <= 120);
comment on column public.visit.contact_person is
  'PIP-02: who the rep spoke to, as typed (at most 120 characters). Free text on purpose: the person may not be a recorded salon_contact. Personal data (doc 06): synthetic values only in tests.';

-- The name is the last parameter, so the calls already in the phone builds and the tests keep
-- their positional form. The eight-parameter function is dropped, not kept beside this one: two
-- candidates would make a named-argument call ambiguous.
drop function app.log_visit(uuid, uuid, public.visit_outcome, numeric, numeric, timestamptz, text, boolean);

-- Migration 0010, with the contact person. Everything else is as it was: rep on the approved
-- device, an open day today, a salon the rep holds, idempotent on client_id, stage moves kept.
create function app.log_visit(
  p_client_id uuid, p_salon_id uuid, p_outcome public.visit_outcome, p_lat numeric, p_lng numeric,
  p_arrived_at_client timestamptz default null, p_notes text default null, p_mock_location boolean default false,
  p_contact_person text default null)
returns public.visit
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v      public.visit;
  v_day  uuid;
  s      public.salon;
  v_dist integer;
  v_who  text := nullif(btrim(p_contact_person), '');
begin
  if v_role <> 'rep' then perform app.raise_denied('only reps log visits'); end if;
  select * into v from public.visit where client_id = p_client_id;
  if v.id is not null then
    -- Replay: the same facts return the same visit. The contact person is one of the facts, so a
    -- replay that carries another name (or a name where there was none) is refused, never dropped.
    if v.rep_id = auth.uid() and v.salon_id = p_salon_id and v.outcome = p_outcome
       and v.contact_person is not distinct from v_who then
      return v;
    end if;
    raise exception using errcode = '23505', message = 'client_id already used with different content';
  end if;
  v_day := app.my_open_day_id();
  if v_day is null then perform app.raise_denied('check in before logging visits (PIP-09)'); end if;
  if not app.rep_can_reach_salon(p_salon_id) then
    perform app.raise_denied('reps visit only salons in their own territories');
  end if;
  select * into s from public.salon where id = p_salon_id;
  if s.lat is not null and p_lat is not null and p_lng is not null then
    v_dist := app.distance_m(s.lat, s.lng, p_lat, p_lng);
  end if;
  perform app.set_purpose('visit: ' || p_outcome::text);
  insert into public.visit (client_id, rep_day_id, rep_id, salon_id, outcome, arrived_at_client, lat, lng,
                            distance_from_pin_m, mock_location, notes, contact_person)
  values (p_client_id, v_day, auth.uid(), p_salon_id, p_outcome, p_arrived_at_client, p_lat, p_lng,
          v_dist, coalesce(p_mock_location, false), nullif(btrim(p_notes), ''), v_who)
  returning * into v;
  if p_outcome in ('sample', 'quote') and s.stage in ('prospect', 'visited') then
    perform app.move_stage(p_salon_id, 'trial', 'visit', 'visit outcome ' || p_outcome::text);
  elsif p_outcome <> 'not_present' and s.stage = 'prospect' then
    perform app.move_stage(p_salon_id, 'visited', 'visit', 'first visit');
  end if;
  return v;
end $$;

-- Migration 0010's read, same gate, cap and order, with the contact person as the last column.
drop function app.salon_visits(uuid);
create function app.salon_visits(p_salon_id uuid)
returns table (id uuid, rep_id uuid, outcome public.visit_outcome, arrived_at timestamptz, distance_from_pin_m integer,
               notes text, contact_person text)
language sql stable security definer set search_path = '' as $$
  select v.id, v.rep_id, v.outcome, v.arrived_at, v.distance_from_pin_m, v.notes, v.contact_person
  from public.visit v
  where v.salon_id = p_salon_id and (app.rep_can_reach_salon(p_salon_id) or app.is_office())
  order by v.arrived_at desc, v.id
  limit 50
$$;

-- ------------------------------------------------------------------- tables ----
create table public.salon_follow_up (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null unique,                          -- the key of the request that set it
  salon_id    uuid not null references public.salon (id),
  set_by      uuid not null references public.user_profile (id),
  due_on      date not null,                                 -- Karachi calendar day
  note        text check (note is null or length(note) <= 500),
  closed_on   date,                                          -- Karachi day it was closed; never cleared
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index salon_follow_up_salon_idx on public.salon_follow_up (salon_id, due_on);
create index salon_follow_up_open_idx on public.salon_follow_up (due_on) where closed_on is null;
comment on table public.salon_follow_up is
  'PIP-02: the next follow-up set for a salon after a visit. Mutable by design: a visit row never changes, so a follow-up that must be reschedulable is its own row. Written only through app.set_follow_up, app.reschedule_follow_up and app.close_follow_up (no application role holds a write privilege); every change is in the audit chain. A closed follow-up is final: the functions refuse to reschedule it and nothing clears closed_on.';

-- The request keys of the three writes (H-08). Insert + select only.
create table control.follow_up_request (
  id            uuid primary key default gen_random_uuid(),
  client_id     uuid not null unique,
  follow_up_id  uuid not null references public.salon_follow_up (id),
  action        text not null check (action in ('set', 'reschedule', 'close')),
  salon_id      uuid references public.salon (id),              -- set
  due_on        date,                                             -- set, reschedule
  note          text check (note is null or length(note) <= 500), -- set
  actor_id      uuid not null references public.user_profile (id),
  created_at    timestamptz not null default now()
);
comment on table control.follow_up_request is
  'H-08: the key of every accepted follow-up write. Append-only. A reschedule or a close changes a row instead of adding one, so the key is kept here: a replay returns the follow-up as it is now, and the same key with other facts, or from another actor, is refused. In control, which the API does not expose; no application role may read it.';
create trigger append_only before update or delete on control.follow_up_request
  for each row execute function control.forbid_mutation();
create trigger no_truncate before truncate on control.follow_up_request
  for each statement execute function control.forbid_mutation();
create trigger audit after insert or update or delete on control.follow_up_request
  for each row execute function control.audit_row();
create trigger audit after insert or update or delete on public.salon_follow_up
  for each row execute function control.audit_row();

-- -------------------------------------------------------------------- gates ----
-- The gate of the three writes, the one app.log_visit and app.reveal_phone use: a rep on its
-- approved phone, on an open day today, for a salon it holds (R4); the office (owner or manager
-- at AAL2) for any salon. Each write calls app.assert_actor_ready itself before anything is read.
create function app.assert_follow_up_actor(p_salon_id uuid) returns void
language plpgsql set search_path = '' as $$
declare v_role public.app_role := app.assert_actor_ready();
begin
  if v_role = 'rep' then
    if app.my_open_day_id() is null then
      perform app.raise_denied('check in before working on follow-ups (PIP-09)');
    end if;
    if not app.rep_can_reach_salon(p_salon_id) then
      perform app.raise_denied('reps handle follow-ups only for salons in their own territories');
    end if;
  else
    perform app.assert_office();
  end if;
end $$;

-- The follow-up a client_id already produced (a replay by the same actor with the same facts), or
-- null when the key is unused. A key reused with other facts, or by another actor, is refused.
-- (The facts are compared with plain boolean arms: plpgsql refuses a CASE expression inside an
-- IF condition with "syntax error at end of input".)
create function app.follow_up_replayed(p_client_id uuid, p_action text, p_follow_up_id uuid,
                                       p_salon_id uuid, p_due_on date, p_note text)
returns uuid
language plpgsql set search_path = '' as $$
declare q control.follow_up_request;
begin
  select * into q from control.follow_up_request where client_id = p_client_id;
  if q.id is null then return null; end if;
  if q.action = p_action and q.actor_id = auth.uid()
     and (   (p_action = 'set'        and q.salon_id = p_salon_id and q.due_on = p_due_on
                                   and q.note is not distinct from p_note)
          or (p_action = 'reschedule' and q.follow_up_id = p_follow_up_id and q.due_on = p_due_on)
          or (p_action <> 'set' and p_action <> 'reschedule'
                                   and q.follow_up_id = p_follow_up_id) ) then
    return q.follow_up_id;
  end if;
  raise exception using errcode = '23505', message = 'client_id already used with different content';
end $$;

-- ------------------------------------------------------------------- writes ----
-- Set the next follow-up for a salon. Idempotent on client_id.
create function app.set_follow_up(p_client_id uuid, p_salon_id uuid, p_due_on date, p_note text default null)
returns public.salon_follow_up
language plpgsql security definer set search_path = '' as $$
declare
  v      public.salon_follow_up;
  v_id   uuid;
  v_note text := nullif(btrim(p_note), '');
begin
  perform app.assert_actor_ready();
  v_id := app.follow_up_replayed(p_client_id, 'set', null, p_salon_id, p_due_on, v_note);
  if v_id is not null then
    select * into v from public.salon_follow_up where id = v_id;
    return v;
  end if;
  perform app.assert_follow_up_actor(p_salon_id);
  if not exists (select 1 from public.salon where id = p_salon_id) then
    raise exception using errcode = '22023', message = 'unknown salon';
  end if;
  if p_due_on is null or p_due_on < app.karachi_today() then
    raise exception using errcode = '22023', message = 'a follow-up is due today or a later day';
  end if;
  perform app.set_purpose('follow-up set');
  insert into public.salon_follow_up (client_id, salon_id, set_by, due_on, note)
  values (p_client_id, p_salon_id, auth.uid(), p_due_on, v_note)
  returning * into v;
  insert into control.follow_up_request (client_id, follow_up_id, action, salon_id, due_on, note, actor_id)
  values (p_client_id, v.id, 'set', p_salon_id, p_due_on, v_note, auth.uid());
  return v;
end $$;

-- Move an open follow-up to another day. A closed follow-up is final.
create function app.reschedule_follow_up(p_client_id uuid, p_follow_up_id uuid, p_due_on date)
returns public.salon_follow_up
language plpgsql security definer set search_path = '' as $$
declare
  v    public.salon_follow_up;
  v_id uuid;
begin
  perform app.assert_actor_ready();
  v_id := app.follow_up_replayed(p_client_id, 'reschedule', p_follow_up_id, null, p_due_on, null);
  if v_id is not null then
    select * into v from public.salon_follow_up where id = v_id;
    return v;
  end if;
  select * into v from public.salon_follow_up where id = p_follow_up_id for update;
  -- The gate comes before the existence check, so a rep gets the territory words for an unknown
  -- id too: an id proves nothing to somebody who does not hold the salon.
  perform app.assert_follow_up_actor(v.salon_id);
  if v.id is null then
    raise exception using errcode = '22023', message = 'unknown follow-up';
  end if;
  if v.closed_on is not null then
    perform app.raise_denied('a closed follow-up cannot be rescheduled');
  end if;
  if p_due_on is null or p_due_on < app.karachi_today() then
    raise exception using errcode = '22023', message = 'a follow-up is due today or a later day';
  end if;
  if p_due_on = v.due_on then return v; end if;                      -- already due that day: nothing to change
  perform app.set_purpose('follow-up rescheduled');
  update public.salon_follow_up
     set due_on = p_due_on, updated_at = now()
   where id = v.id
   returning * into v;
  insert into control.follow_up_request (client_id, follow_up_id, action, due_on, actor_id)
  values (p_client_id, v.id, 'reschedule', p_due_on, auth.uid());
  return v;
end $$;

-- Close a follow-up. Closing one that is already closed changes nothing; nothing reopens it.
create function app.close_follow_up(p_client_id uuid, p_follow_up_id uuid)
returns public.salon_follow_up
language plpgsql security definer set search_path = '' as $$
declare
  v    public.salon_follow_up;
  v_id uuid;
begin
  perform app.assert_actor_ready();
  v_id := app.follow_up_replayed(p_client_id, 'close', p_follow_up_id, null, null, null);
  if v_id is not null then
    select * into v from public.salon_follow_up where id = v_id;
    return v;
  end if;
  select * into v from public.salon_follow_up where id = p_follow_up_id for update;
  perform app.assert_follow_up_actor(v.salon_id);
  if v.id is null then
    raise exception using errcode = '22023', message = 'unknown follow-up';
  end if;
  if v.closed_on is not null then return v; end if;
  perform app.set_purpose('follow-up closed');
  update public.salon_follow_up
     set closed_on = app.karachi_today(), updated_at = now()
   where id = v.id
   returning * into v;
  insert into control.follow_up_request (client_id, follow_up_id, action, actor_id)
  values (p_client_id, v.id, 'close', auth.uid());
  return v;
end $$;

-- --------------------------------------------------------------------- reads ----
-- The calling rep's open follow-ups, for the salons it holds, earliest first, capped (H-14).
create function app.my_follow_ups()
returns table (id uuid, salon_id uuid, salon_name text, area_name text, due_on date, note text,
               set_by uuid, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select f.id, f.salon_id, s.name, a.name, f.due_on, f.note, f.set_by, f.created_at, f.updated_at
  from public.salon_follow_up f
  join public.salon s on s.id = f.salon_id
  left join public.area a on a.id = s.area_id
  where f.closed_on is null and app.rep_can_reach_salon(f.salon_id)
  order by f.due_on, f.id
  limit 50
$$;

-- The office's open follow-ups: every one, or with p_on those due on or before that day.
create function app.office_follow_ups(p_on date default null)
returns table (id uuid, salon_id uuid, salon_name text, area_name text, due_on date, note text,
               set_by uuid, created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.assert_office();
  return query
  select f.id, f.salon_id, s.name, a.name, f.due_on, f.note, f.set_by, f.created_at, f.updated_at
  from public.salon_follow_up f
  join public.salon s on s.id = f.salon_id
  left join public.area a on a.id = s.area_id
  where f.closed_on is null and (p_on is null or f.due_on <= p_on)
  order by f.due_on, f.id
  limit 50;
end $$;

-- ---------------------------------------------------------------------- RLS -----
alter table public.salon_follow_up   enable row level security;
alter table public.salon_follow_up   force  row level security;
alter table control.follow_up_request enable row level security;
alter table control.follow_up_request force  row level security;

-- Salon data, office-only at the table, like public.visit (H-14): reps read through app.my_follow_ups.
create policy salon_follow_up_select on public.salon_follow_up for select to authenticated
  using ((select app.is_office()));
-- control.follow_up_request has no policy: nobody reads it, not even the office.

-- ----------------------------------------------------------------- privileges ----
revoke all on public.salon_follow_up, control.follow_up_request from public, anon, authenticated, service_role;
grant select on public.salon_follow_up to authenticated, service_role;

revoke execute on function
  app.log_visit(uuid, uuid, public.visit_outcome, numeric, numeric, timestamptz, text, boolean, text),
  app.salon_visits(uuid),
  app.assert_follow_up_actor(uuid), app.follow_up_replayed(uuid, text, uuid, uuid, date, text),
  app.set_follow_up(uuid, uuid, date, text), app.reschedule_follow_up(uuid, uuid, date), app.close_follow_up(uuid, uuid),
  app.my_follow_ups(), app.office_follow_ups(date)
  from public, anon, authenticated, service_role;

grant execute on function
  app.log_visit(uuid, uuid, public.visit_outcome, numeric, numeric, timestamptz, text, boolean, text),
  app.salon_visits(uuid),
  app.set_follow_up(uuid, uuid, date, text), app.reschedule_follow_up(uuid, uuid, date), app.close_follow_up(uuid, uuid),
  app.my_follow_ups(), app.office_follow_ups(date)
  to authenticated;
