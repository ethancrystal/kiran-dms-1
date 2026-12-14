-- Office users authenticate through the office portal and do not register rep devices.
-- Preserve the invited-rep email-code guard from 20261105230000.

create or replace function app.register_device(p_fingerprint text, p_platform text default null, p_label text default null)
returns public.device
language plpgsql security definer set search_path = '' as $$
declare
  v      public.device;
  v_hash text;
begin
  if app.user_role() is null then
    perform app.raise_denied('no active user profile for this session');
  end if;
  if app.user_role() is distinct from 'rep' then
    perform app.raise_denied('a device belongs to a rep; office logins use the office portal');
  end if;
  if not app.rep_session_ok() then
    perform app.raise_denied('sign in with the code emailed to you to use this account');
  end if;
  if length(coalesce(p_fingerprint, '')) not between 16 and 200 then
    raise exception using errcode = '22023', message = 'device id must be 16 to 200 characters';
  end if;
  v_hash := app.fingerprint_hash(p_fingerprint);
  select * into v from public.device where user_id = auth.uid() and device_fingerprint = v_hash for update;
  if v.id is not null and v.status = 'revoked' then
    perform app.raise_denied('device id revoked; generate a new one');
  end if;
  if v.id is not null then
    update public.device set last_seen_at = now() where id = v.id returning * into v;
    return v;
  end if;
  insert into public.device (user_id, device_fingerprint, platform, label, last_seen_at)
  values (auth.uid(), v_hash, p_platform, p_label, now())
  returning * into v;
  return v;
end $$;

revoke execute on function app.register_device(text, text, text) from public, anon, service_role;
grant execute on function app.register_device(text, text, text) to authenticated;