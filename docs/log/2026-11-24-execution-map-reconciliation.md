# 2026-11-24 00:41 PKT · AutoClaw Agent · Claude · execution-map-reconciliation · TASK

**Task:** P1-49 (execution-map reconciliation; docs/audit-2026-10-31/execution-map.md, docs/04-domain-model.md, docs/ACTIVITY.md)

**What / why:** The handover note of 2026-11-24 said several capabilities already exist on main while their UI callers do not, that the offline outbox and the one-hour check-in window are unfinished, and that the multi-project Supabase design is unsafe until project assignment and cross-project authentication are settled. It also said the draft plan contradicts MJ's write-off decision. Rather than trust the note, each claim was checked against origin/main b3e59a2, and the existing canonical execution map was updated in place. No second master plan was written and no existing work was overwritten.

Verified true on main: Serwist PWA shell (apps/web/app/sw.ts, next.config.ts, package.json), order closure app.office_close_order, storefront schema isolation in migration 20261122010000, bulk catalogue import app.office_bulk_import_catalogue, bank deposits app.office_record_bank_deposit and app.office_bank_deposits, write-offs app.owner_writeoff_receivable and app.office_writeoffs, the reminder API (app/api/cron/reminders/route.ts, lib/email/reminder-job.ts), and the audit viewer (app.office_audit_events used by app/office/(shell)/audit/page.tsx).

Verified true as gaps: every operational function above except the audit one has no reference anywhere under apps/web; no page calls startSync or submits through the outbox; app.rep_check_in stores check_in_at_client but never compares it to now(), and no migration contains a one-hour interval rule.

Write-off rule: MJ's 2026-11-20 answer, "1 Owner and Manager both", overrides the 2026-11-19 split; an owner or a manager may decide every write-off at any amount, AAL2, never the maker, audited. Docs 06, 12 and 13 already carry it and migration 20261120020000 sets the checker floor. docs/04-domain-model.md still said owner-only and was corrected here.

Two facts in the handover note did not survive checking, and the map says so: the remote branch fix/roles-coverage-salon-refusal was 232e384, five commits ahead of and 103 behind main, not six ahead; and commit 8cf4782 is not present in the repository, so the note's base commit cannot be resolved. The file implementation_plan (3).md is not in the repository either, so it could not be edited; the canonical map now states the rule that a future plan must follow.

**Evidence:** branch docs/execution-map-reconciliation off origin/main b3e59a2, local commit only; nothing pushed and nothing merged.

```
git rev-list --left-right --count origin/main...origin/fix/roles-coverage-salon-refusal
  -> 103  5
git rev-parse origin/fix/roles-coverage-salon-refusal -> 232e384
git merge-base --is-ancestor 8cf4782 origin/fix/...  -> fatal: Not a valid object name
rg -l office_bulk_import_catalogue apps/web             -> (none)
rg -l office_record_bank_deposit apps/web               -> (none)
rg -l office_close_order apps/web                       -> (none)
rg -l -e owner_writeoff_receivable -e office_writeoffs apps/web -> (none)
rg -l office_audit_events apps/web                      -> app/office/(shell)/audit/page.tsx
rg -n startSync apps/web/app                            -> (none)
rg -n "interval ..1 hour" supabase/migrations           -> (none)
```

Not run, stated plainly: pnpm db:test and the Playwright suites in this checkout. This task changed Markdown only and installed no dependencies here; the suites were run in the deployment copy for the separate P1-48 work, not for this change. No hosted project was contacted (H-19).

**Next / needs:** (1) MJ reviews the gap table at the end of the execution map; the four missing screens come first because the database half is already paid for. (2) The outbox wiring and the one-hour check-in window need their own slices with tests, not a docs change. (3) The multi-project Supabase design stays unbuilt until MJ confirms the project assignment and the cross-project token trust; that is a provider setting, not code. (4) Nothing here is pushed; a push and a pull request need MJ's approval (ACTIVITY section 10).

Security checklist (tick honestly):
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13) n/a: docs only, no migration
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) n/a
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) n/a
[x] Audit trigger present; hash chain verifies (H-17) n/a
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) n/a
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15): unchanged; the write-off exception is MJ's recorded decision of 2026-11-20, not an agent's relaxation
[x] No control weakened, skipped or "temporarily" disabled (H-16)
[x] Docs match code; deviations logged (H-25): doc 04 corrected to match docs 06, 12, 13 and migration 20261120020000
[x] Tests actually run; real results recorded (H-23, H-24): the searches above, and the limit of what was not run is stated