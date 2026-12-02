-- The reminder whitelist is the only app surface service_role may call.
-- office_find_reconciliation_candidates is an office session function (authenticated).
revoke execute on function app.office_find_reconciliation_candidates(uuid) from service_role;
