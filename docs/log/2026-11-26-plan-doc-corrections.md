# 2026-11-26 03:46 PKT · AutoClaw · AutoClaw runtime · fix/roles-coverage-salon-refusal · TASK
**Task:** plan-document corrections per the 2026-11-26 implementation-plan review (docs only: implementation_plan (3).md and this log; no code, migration, route, screen or test changed).
**What / why:** MJ asked in chat to read the review reports (derived/review/: implementation-plan-7-review.md, ordering.md, inventory.md, billing.md, rep.md, backend-security.md, frontend-auth-filesize.md) and implement them on the plan document. The reviewed file "implementation_plan (7).md" does not exist in this workspace; the only plan file is implementation_plan (3).md (tracked at commit 232e384), so the review's correction list was mapped onto the claims (3) actually makes. 28 corrections were applied, each backed by origin/main 0a5246e evidence from the review:
- wired sheet import is CSV-only (sheet-import.ts: "Excel .xlsx is deferred"); no zip-bomb cap, macro/VBA rejection or formula-cell neutralization exists anywhere; dry-run preview, per-row problems, sha256 file-hash batch id and replay idempotency stated as the real behavior; BulkCatalogueImport named nowhere (it does not exist).
- office_bulk_import_catalogue plus /api/import/parse marked as the ORPHAN parallel path (zero production callers on origin/main; live and authenticated-granted on the hosted project), pending MJ's retire-or-keep decision; the wired importer is sheet-import.ts plus /office/products/upload.
- 60-minute offline check-in grace enforced nowhere (B-31c deferred to the P1-09 offline layer, operational_completion.sql:18-21); journey text and the outbox decision item now say so.
- offline outbox marked built-and-tested but NOT wired (submit has no production caller, enqueue/startSync zero callers, rep writes go direct via lib/rpc.ts; /app/outbox "sent by themselves" copy currently false).
- stock_lot batch/expiry marked shipped in migration 20261122020000 against B-46 and the gemini-port REJECT verdict, with no UI, self-declared quantities, MJ keep-or-drop pending; product_batch Phase-2 wording replaced.
- office_close_order marked shipped (manual, delivered-and-settled only; the decided part-delivered remainder closure omitted, B-45 rework); /api/invoices/[id]/pdf marked shipped (A4, pagination, role-scoped, no watermark in the PDF); bank deposits and owner receivable write-offs marked shipped with UI (write-off owner-only single-step, maker-checker not wired on the receivable path); /api/cron/reminders and the owner audit viewer marked shipped; Railway schedule and email adapter (B-61) plus anomaly/digest/notification additions remain.
- superseded rep pages (bag/delivery/handover) marked already retired to redirect stubs per MJ's 2026-11-20 ruling.
- a correction-pass NOTE was added at the top of the plan, naming the review evidence; the security-architecture section was left intact (the review verified it accurate), as were claims already correct in (3): office email+password+TOTP AAL2, salon 6-digit email OTP, /office/team and /office/people both existing.

**Evidence:**
- pnpm agent:preflight: exit 0, "PREFLIGHT OK: governance files and references are in place" (branch fix/roles-coverage-salon-refusal, clean worktree before this change).
- Correction basis: derived/review/ reports against origin/main 0a5246e (154 commits ahead of this branch); hosted facts from the read-only Supabase MCP read recorded in 2026-11-26-autoclaw-plan7-code-review.
- git: exactly one tracked file modified (implementation_plan (3).md) plus this new log entry; derived/review/ left untracked as the review session left it; no other uncommitted work touched.
- pnpm activity:check: exit 1, pre-existing causes only (the same 44 already-merged docs/log files flagged because this checkout predates origin/main, and the pre-existing untracked workflows/impl-pass-2026-11-23.ts secret-looking flag); this entry file introduced no new finding.
- Not run (docs-only change): pnpm db:test, typecheck, lint, e2e, builds. B-64 baseline gate untouched and still open.
- Commit: see the sha of this entry's commit on branch fix/roles-coverage-salon-refusal.

**Next / needs:** MJ still holds the three decisions from the review: (1) retire or keep the orphan bulk-import path, (2) keep or drop stock_lot, (3) who prepares the vault hosted-migration step (20261121150000 is merged on main but not applied hosted, vault_api has 0 functions). This entry changed documentation only; nothing was claimed as executed beyond the preflight and activity:check runs recorded above.

Security checklist (tick honestly):
[ ] RLS enabled+forced; policies + role×table tests added/updated (H-13) (n/a: docs only)
[ ] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) (n/a: docs only)
[ ] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) (n/a: docs only)
[ ] Audit trigger present; hash chain verifies (H-17) (n/a: docs only)
[ ] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) (no such data appears in the diff)
[ ] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20) (none)
[ ] Governance powers still owner-only + AAL2 (H-15) (no permission described or changed)
[ ] No control weakened, skipped or temporarily disabled (H-16) (docs only; corrections strengthen claim-vs-reality accuracy)
[ ] Docs match code; deviations logged (H-25) (the purpose of this entry: plan claims now match origin/main 0a5246e as evidenced in derived/review/)
[ ] Tests actually run; real results recorded (H-23, H-24) (no test run required for a docs-only change; preflight and activity:check results recorded verbatim)