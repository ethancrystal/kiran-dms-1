-- Close the schema-hygiene gaps introduced by the Gate 2 and inventory work:
-- every table in the guarded schemas needs one enabled AFTER ROW INSERT/UPDATE/DELETE
-- trigger calling control.audit_row(), with no WHEN clause and no UPDATE OF list
-- (schema-hygiene AUDIT_GAPS). message_log keeps its append-only BEFORE UPDATE/DELETE
-- guard; this trigger is the compliant audit row it now also needs.
create trigger audit
  after insert or update or delete on public.message_log
  for each row execute function control.audit_row();

create trigger audit
  after insert or update or delete on public.product_line
  for each row execute function control.audit_row();

create trigger audit
  after insert or update or delete on supplier_vault.encryption_key
  for each row execute function control.audit_row();