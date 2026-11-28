-- Slice M6: the phone reveal cap (MJ, 2026-11-27, decision sheet item 1, option c; closes B-31 (b)).
-- A rep may reveal at most reveal.max_per_rep_day phone numbers per Karachi day. The 21st is refused and
-- writes no log row. Office reveals stay as built: unlogged and uncapped.

-- The cap. A count, like the other threshold keys; owner-settable through app.owner_set_config.
-- [default-unconfirmed] like every other threshold: MJ set 20 in the decision sheet; confirm it stays 20.
insert into public.app_config (key, value, rep_visible, note) values
  ('reveal.max_per_rep_day', '20', false, '[default-unconfirmed] doc 06 §4, B-31 (b): phone reveals per rep per Karachi day')
on conflict (key) do nothing;

-- doc 06 §4: one phone for one salon, and the reveal is logged.
-- A rep is capped at reveal.max_per_rep_day reveals per Karachi day (Asia/Karachi), counted from the
-- rep's own rows in control.phone_reveal since Karachi midnight, so the log is the counter. The cap is
-- read with app.config_number, which returns null for a missing key or a non-number: that refuses every
-- rep reveal (fail closed, the same rule as app.assert_manager_override_allowed), never unbounded. A
-- negative number is refused the same way. Owner and manager are not capped and not logged.
-- The grants on the function are unchanged (create or replace keeps them).
create or replace function app.reveal_phone(p_salon_id uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_cap  numeric;
  c      public.salon_contact;
begin
  if v_role = 'rep' and not app.rep_can_reach_salon(p_salon_id) then
    perform app.raise_denied('reps reveal phones only for salons in their own territories');
  end if;
  if v_role in ('owner', 'manager') and not app.is_office() then
    perform app.raise_denied('office actions require an MFA-verified (AAL2) session');
  end if;
  select * into c from public.salon_contact where salon_id = p_salon_id and is_primary and active;
  if c.id is null then return null; end if;
  if v_role = 'rep' then
    v_cap := app.config_number('reveal.max_per_rep_day');
    if v_cap is null or v_cap < 0 then
      perform app.raise_denied('the phone reveal cap is not configured; ask the owner');
    end if;
    -- The day starts at midnight Karachi time; the rep's logged reveals since then are the count.
    if (select count(*) from control.phone_reveal r
        where r.actor_id = auth.uid()
          and r.created_at >= (date_trunc('day', now() at time zone 'Asia/Karachi') at time zone 'Asia/Karachi')) >= v_cap then
      perform app.raise_denied('daily limit reached: no more phone numbers today; try again tomorrow');
    end if;
    insert into control.phone_reveal (salon_id, contact_id, actor_id) values (p_salon_id, c.id, auth.uid());
  end if;
  return c.phone;
end $$;
