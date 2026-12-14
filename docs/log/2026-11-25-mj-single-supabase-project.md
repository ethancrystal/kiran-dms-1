# 2026-11-25 23:40 PKT · AutoClaw · AutoClaw runtime · work/v1-impl-2026-11-25b · DECISION
**Task:** — (hosted environment: the single Supabase project; area read: docs/deploy/railway-kiran-dms.md, docs/integration/2026-11-19-single-repository-consolidation.md, scripts/apply-kiran-migrations.mjs)
**What / why:** MJ stated in chat on 2026-11-25: "we are using just one supabase that is nwxidylbfeciungrqdkm". This settles an ambiguity the repository has carried since the consolidation: three project refs appear in historical scripts and branches (iurvazdyxzlspegygldo, nwxidylbfeciungrqdkm, jlanskjgpuyycarwjafn) and docs/integration/2026-11-19-single-repository-consolidation.md line 129 explicitly says not to run or deploy migrations until the project is confirmed. It is now confirmed: nwxidylbfeciungrqdkm is the one project Kiran DMS uses.

Consequences recorded, not yet acted on:
1. There is no separate staging project. Any hosted migration or configuration change lands on the live application. H-19 is unchanged and now stricter in practice: no agent applies a migration, runs a hosted SQL statement, or changes an auth setting without MJ's explicit approval quoted in a DECISION entry. Agents prepare instructions and MJ executes them.
2. The "two Supabase instances" line (PR 149, the field instance mbtrgtacikkqfyffbgbb) is not the current deployment shape. Nothing in this repository should be pointed at a second project without a new decision.
3. B-53 stays open for its remaining parts, narrowed: Site URL and redirect URLs, the auth settings, the owner account with TOTP, and the confirm-email choice are all now known to affect the live project, so they are MJ's dashboard steps alone (ACTIVITY section 10).
4. scripts/apply-kiran-migrations.mjs line 15 already targets this ref. That script applied to this project would write to the live database; agents must not run it. It is recorded here so the next agent does not treat it as a safe local helper.

**Evidence:** the quoted chat message above. `rg nwxidylbfeciungrqdkm` over the repository (excluding .git, node_modules and .worktrees) matches: .env.example line 10; docs/deploy/railway-kiran-dms.md lines 88, 102, 119, 151, 177; docs/integration/2026-11-19-single-repository-consolidation.md lines 50 and 129; scripts/apply-kiran-migrations.mjs line 15; docs/log/2026-11-18-antigravity-rep-day-no-bag-count.md line 4. No connection to the project was made from this session, no migration was applied, no key was read. The ref is a public identifier, not a secret; no key value is recorded.

**Next / needs:** MJ confirms the four hosted steps of B-53 when he is ready. Any future slice that needs a hosted read asks for approval first and names this project. This entry changes no code, migration, test or board status.

Security checklist (tick honestly):
[ ] RLS enabled+forced; policies + role×table tests added/updated (H-13) (n/a: decision entry only)
[ ] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) (n/a)
[ ] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) (n/a)
[ ] Audit trigger present; hash chain verifies (H-17) (n/a)
[ ] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) (no supplier or cost data)
[ ] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20) (a project ref only; no key)
[ ] Governance powers still owner-only + AAL2 (H-15) (unchanged)
[ ] No control weakened, skipped or temporarily disabled (H-16) (none touched; the single-project fact tightens H-19 in practice)
[ ] Docs match code; deviations logged (H-25) (this entry records the environment; no code changed)
[ ] Tests actually run; real results recorded (H-23, H-24) (no test relevant; nothing claimed as run)