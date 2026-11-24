# 2026-11-22 07:48 PKT · AutoClaw (MJ's session agent) · AutoClaw runtime · docs/integration-plan-adoption · DECISION

**Task:** - (record MJ's Master Integration, Robustness and Completion Plan, supplied as the attachment implementation_plan.md in chat on 2026-11-22 with the instruction to proceed, as a repo record with per-item dispositions; docs only - no code, no migration, no database)

**What / why:** MJ attached the external plan in chat and said ok go ahead after the four-part read-only audit of the same day (two repository-state audits, one requirement and blocker id audit, one governance analysis; all against origin/main 0dad9f7). The plan is preserved byte-exact as evidence at docs/coverage/evidence/mj-integration-plan-2026-11-22.md and folded into the alignment plan as addendum section 13. Per-item dispositions, each grounded in the repo's own records:

1. Decision 1 (full Phases 1 to 3 scope): recorded as roadmap intent. H-22 and ACTIVITY section 8 stay binding: no Phase 2 or 3 work starts before Gate 1 is ACCEPTED by MJ. The plan's Phase 2 and 3 labels for P1-03, P1-05 with VLT-01 to 06, and the storefront lines P1-35 to P1-37 are corrected - the status board keeps them in Phase 1.
2. Decision 2 (separate Supabase projects per surface): parked, not adopted as buildable. The split-surface variable names exist in .env.example and the deploy record, but no code consumes them, the live service reads exactly two variables, and the Field versus Office project assignment is the unresolved conflict in docs/deploy/railway-kiran-dms.md section 4 that MJ owns. No surface-aware client factory is built before MJ answers section 4 and its section 3 open points.
3. Decision 3 (streamlined field rep experience): already recorded - the 2026-11-20 ruling (docs/log/2026-11-20-mj-rep-scope-stock-investors.md: no bag, no rep delivery, no rep money handling) and B-31c. No new authority needed. Facts on main: the dashboard links are already hidden, the pages remain URL-reachable (that removal is slice C3), and the 1-hour offline check-in window is decided but implemented nowhere (client timestamps are stored unconditionally) - it lands with P1-09 task 1.
4. Decision 4 (four workstreams): adopted with corrections. The receivable write-off follows MJ's 2026-11-20 override - an owner or a manager decides every write-off at any amount with maker unequal checker and AAL2 (docs/decisions/2026-11-20-mj-writeoff-and-cleanup.md, migration 20261120020000) - not the plan's owner-only phrasing. AUTH-16 is already done (PR 75, 2026-11-06). The plan's bulk catalogue import RPC is not adopted while pull request 135's per-row sheet import owns that area (one claim per area, section 3); a transactional bulk RPC becomes a new decision for MJ if wanted after 135 lands. Deposits map to slice C7, the server-side A4 PDF to slice C10 (B-46 decided; no logo key or bucket exists yet, so the logo source is net-new), the audit and anomaly viewer to C6 with the P1-08 backend (the anomaly half is CTL-14, Phase 2), and the reminder cron route to the P1-38 remainder, authenticating as service role per doc 06, a dry adapter until B-61 is answered.
5. Corrections recorded against the plan text and carried in addendum section 13: AUTH-16 stale; B-45's 3 to 300 character bound and automated closing of paid-in-full orders are the plan's inventions (the record says mandatory reason, owner or manager; when a fully delivered order closes stays open with MJ); 71 public tables of 77 total, all forced (no 77-plus public); B-52 stands as an open merge-order blocker - the payment_reversal filter exists in app.invoice_document but app.invoice_document_live still counts reversed payments as paid and no test covers either; railway.toml stays retired (pull request 131).

**Evidence:**
- The four audit reports of 2026-11-22 (AutoClaw cluster run 37f299aa): repository state verified via read-only git grep and git show against origin/main 0dad9f7; all 35 requirement, blocker and decision ids the plan cites exist in the repo records (none invented); the two hard contradictions are the owner-only write-off phrasing and the stale AUTH-16 item.
- Copy verification: implementation_plan.md copied byte-for-byte from MJ's attachment path into docs/coverage/evidence/mj-integration-plan-2026-11-22.md (Compare-Object on raw bytes: no differences).
- node scripts/activity-log-check.mjs origin/main and node scripts/agent-preflight.mjs: results recorded after the commits of this branch.
- Not run: lint, typecheck, tests, build - the branch changes docs only. Nothing pushed to production, no hosted database touched, no pull request merged (gates: PR 136 then PR 134, then this pull request, each on MJ's word in chat).

**Next / needs:** the branch stacks on docs/fe-alignment-mandate (PR 134) because the addendum edits the plan file that 134 lands; it rebases onto main when 134 merges. MJ: merge PR 136, then PR 134, then this one; answer the railway section 4 assignment (unblocks Wave A) and B-63, B-61 when ready.

Security checklist (docs-only change; n/a where marked):
[x] RLS enabled and forced; policies and role x table tests (H-13) - n/a, no database object touched
[x] Append-only respected (H-06, H-07) - n/a
[x] Mutations via SECURITY DEFINER functions (H-08) - n/a
[x] Audit trigger and hash chain (H-17) - n/a
[x] No vault, supplier or cost data outside vault (H-01, H-05) - the preserved plan names schema objects and requirement ids only
[x] No secrets or real personal or supplier data in the diff (H-02, H-03, H-20) - the attachment contains no secret values
[x] Governance powers owner-only and AAL2 (H-15) - n/a; the write-off correction restates MJ's own recorded ruling
[x] No control weakened, skipped or temporarily disabled (H-16) - nothing disabled
[x] Docs match code; deviations logged (H-25) - this entry and addendum section 13 are the record; the stale P1-33 B-62 cell is corrected in the same branch
[x] Tests actually run; real results recorded (H-23, H-24) - activity check and preflight recorded after the commits; the not-run list is explicit

Continuation 2026-11-22 14:58 PKT

**What / why:** the four audit reports behind this decision are now preserved in the repository, so the evidence survives beyond the runtime session records: the repository-state, id and governance audits of cluster run 37f299aa are committed verbatim under docs/coverage/evidence/ as mj-integration-plan-audit-2026-11-22-1-db-rpc-schema.md, -2-frontend-pwa-env.md, -3-requirement-and-blocker-ids.md and -4-governance-and-adoption.md.

**Evidence:** the four files copied verbatim from the run records (Compare-Object byte comparison: no differences) and committed on this branch; node scripts/activity-log-check.mjs origin/main re-run after the commit, exit 0; nothing else changed.

**Next / needs:** unchanged from the entry above.
