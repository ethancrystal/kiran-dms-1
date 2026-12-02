-- control.invoice_issue used to stamp clock_timestamp() after the per-salon payment lock.
-- 20261128150000 kept any non-null issued_at so a backfill could set one. The column
-- default is now(), and a BEFORE INSERT trigger already sees that default, so the
-- stamp never ran. A receipt and a later invoice in the lock order then shared the
-- transaction start, and the receipt's remaining schedule included the later invoice.
-- A backfill that sets a time other than now() is still kept.
create or replace function control.invoice_issue() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('payment:' || new.salon_id::text, 0));
  if new.issued_at is null or new.issued_at = now() then
    new.issued_at := clock_timestamp();
  end if;
  return new;
end $$;
