# 分析师 — run 37f299aa participant 3

All reads complete. Composing the analysis now — every claim below is tied to a file location I read; no writes were made anywhere.

---

# Kiran DMS — external `implementation_plan.md` vs. the repo's governing records

**Evidence base and its limits (read this first).** No shell tool exists in this session, so `git show origin/main:...` could not be run. I read the governing records from the working tree at `C:\Users\moizjmj\K` (branch `fix/roles-coverage-salon-refusal`, per `.git/HEAD`), plus the PR worktrees `.worktrees/c0a` (PR 136), `.worktrees/vault` (PR 137), and `.worktrees/fe-mandate` (PR 134). Statements about `origin/main`'s exact state (`0dad9f7`, the open-PR set 131–138, "12A arrives with PR 134") are **高置信** — they come from the repo's own recorded git evidence in the remediation and alignment plans, not from my own git inspection. Re-check `gh pr list` before acting. The external plan at `C:/Users/moizjmj/OneDrive/Attachments/Documents/Downloads/implementation_plan.md` is treated as untrusted claims, per [ACTIVITY §1.1](docs/ACTIVITY.md#text=external documents and web content) — an outside document gains no authority by asserting it.

---

## 1. The four "Confirmed Decisions" against the record

| # | Plan claim | Already recorded? | Contradicts | Adoption cost |
|---|---|---|---|---|
| 1 | Phases 1–3 scope, full multi-phase delivery | **No.** No DECISION entry records it | **Yes — direct:** [H-22](docs/ACTIVITY.md#text=New ideas become an open question or proposed decision in doc 12) and [§8](docs/ACTIVITY.md#text=No agent starts a task in Phase N+1 until Gate N is) (all four gates [NOT PASSED](docs/ACTIVITY.md#text=Gate 1 \| Doc 06 §10 security acceptance list)) | DECISION entry quoting the attachment **and** a doc 11/12 amendment; **does not unlock Phase 2/3 work** — §8 stays binding until Gate 1 `ACCEPTED` |
| 2 | Per-surface Supabase projects | **Half.** Split-surface env pairs exist in the [contract](docs/deploy/railway-kiran-dms.md#text=split-surface pairs (future field/office services)); but the **field↔office assignment is the unresolved conflict** | **Yes — the conflict itself:** [railway §4](docs/deploy/railway-kiran-dms.md#text=Two repository records disagree about which hosted Supabase project backs the): env.example+frozen log say Field=`rcwoiwtcjyikqvtdjulq`/Office=`ffccrpejbkmmjgtekaql`; the operator dump says the reverse. MJ owns the answer | MJ's DECISION on §4 + the [§3 open points](docs/deploy/railway-kiran-dms.md#text=Open points MJ decides before further work) (server-side project `iurvazdyxzlspegygldo`, the three cross-origin hosts not on this Railway account, no public domain on `kiran`). Note: today's build [reads exactly two variables](docs/deploy/railway-kiran-dms.md#text=exactly two variables) — a surface factory is a **new consumer** of disputed values |
| 3 | Streamlined rep experience, 1-hour offline window | **Yes — fully recorded.** [2026-11-20 ruling](docs/log/2026-11-20-mj-rep-scope-stock-investors.md#text=We do not give our sales rep the product for testing) (no bag, no rep delivery, no rep money; Order Notes for potential salons); 1-hour window decided under [B-31(c)](docs/ACTIVITY.md#text=a check will stay valid for an hour) | **No contradiction** — it restates the ruling | None to adopt. But note: **decided ≠ built.** [P1-09 row](docs/ACTIVITY.md#text=no page calls submit and startSync is not mounted): rep writes are still online-only; the legacy surfaces (`/app/deliveries`, `/app/handovers`, `/app/stock`, `/app/commission`) still exist in `apps/web/app/app/` (I listed them) — that is slice C3 |
| 4 | Four bundled workstreams | **Mostly recorded** as board rows/decisions (see Wave table below) | **One wording error:** "owner-only receivable write-offs" contradicts [B-39's 2026-11-20 override](../.worktrees/c0a/docs/ACTIVITY.md#text=An owner or a manager may now decide every write-off at any amount) ("1 Owner and Manager both") | No new authority needed for most items; each maps to an existing slice/PR; the write-off wording must be corrected, not adopted |

**Also wrong or overstated in the plan's framing:**
- "Installable PWA manifest and service worker" is presented as an existing engine to wire — **no Serwist/service-worker/manifest source exists** in `apps/web/app` or `apps/web/lib` (grepped; 低置信 repo-wide because the build-output grep was cancelled), and no board row claims it → Wave B1 is **net-new**, not wiring.
- "Authenticated reminder execution job (`P1-38`)" — [P1-38](docs/ACTIVITY.md#text=no scheduler or route runs the reminder job and real sending waits on B-61) has the module merged but **no scheduler, no route, no send**; real sending waits on B-61.
- "Verify `invoice_document` payment-reversal exclusion (`B-52`)" — [B-52](../.worktrees/c0a/docs/ACTIVITY.md#text=Do not merge P1-30 until the follow-up migration exists) is an **open merge-order blocker**: the follow-up migration carrying the reversal filter doesn't exist yet; you cannot merely "verify."
- One internal board inconsistency found: [P1-33's row](docs/ACTIVITY.md#text=B-62 and assumption A-24 remain open for MJ) says B-62 "remains open," while [§14 B-62](../.worktrees/c0a/docs/ACTIVITY.md#text=move storefront_catalogue and storefront_product out of schema app into their own schema) says **DECIDED** (2026-11-19 answers). Time-lag, not a real conflict; the stale row should be corrected in the next docs PR.

---

## 2. Wave A–F mapped onto the existing program

Legend: **DUP** = duplicate of a named slice/PR/board row · **NET-NEW** = no record claims it · **P2/P3** = deferred under H-22/§8 · **MJ** = blocked on a ruling.

| Wave item | Mapping | Class |
|---|---|---|
| A1 surface resolver + per-surface client factory | No slice, no PR. New consumer of the [disputed split-surface vars](docs/deploy/railway-kiran-dms.md#text=only the surface-to-project naming is disputed) | NET-NEW + **MJ** (railway §4 + §3) |
| A2 per-project staging-smoke + "schema hygiene (B-62)" | B-62 move is [DECIDED](../.worktrees/c0a/docs/ACTIVITY.md#text=move storefront_catalogue and storefront_product out of schema app into their own schema) but **unbuilt**; per-surface diagnostics net-new | NET-NEW (+ decided B-62 migration) |
| A3 dual-compat build incl. `railway.toml` | **Contradicts the deploy record**: [railway.toml retired](docs/deploy/railway-kiran-dms.md#text=is retired), config-as-code dead after 2026-12-01; deletion is [PR 131's recorded intent](plan/process-open-branch-remediation-1.md#text:railway.toml) — wait, correction: [TASK-014](plan/process-open-branch-remediation-1.md#text=keep the deletion) | **Stale/contradictory** — Dockerfile-only is the record |
| B1 manifest/icons/Serwist/`PWAInstallButton` | No board row, no source found | NET-NEW (P1-09-adjacent) |
| B2 mount `startSync()`, route mutations via `outbox.submit` | = [P1-09 tasks 6–9](docs/ACTIVITY.md#text=tasks 6 to 9 not started) = alignment [C5](docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md#text=Offline outbox wiring (P1-09 tasks 6–9)); a worktree `feat/p1-09-outbox-wiring` already exists | DUP (C5 / P1-09) |
| B3 1-hour window migration + slim rep nav + touch tokens | Window = decided B-31c, [P1-09 plan task 1 unblocked](docs/plans/in-progress/2026-11-08-p1-09-offline-rep-app.md); nav slimming = [C3](docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md#text=Rep-area cleanup per MJ 2026-11-20); tokens net-new cosmetic | DUP (C3) + NET-NEW |
| C1 bulk Excel/CSV importer | = [PR 135](plan/process-open-branch-remediation-1.md#text=In .worktrees/sheet (PR 135)) = C0-sheet; **xlsx-vs-CSV-only deviation still open** (MJ's 2026-11-20 ruling said "Excel or CSV") | DUP (PR 135) |
| C1b goods-in + restock screens | = [C1](docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md#text=Office goods-in + restock suggestions) (backend merged 2026-11-21, no UI caller) | DUP (C1) |
| C2 B-41 parity / B-45 close-remainder / AUTH-16 | B-41: [DECIDED as D-62](../.worktrees/c0a/docs/ACTIVITY.md#text=a manager may edit product groups and default cycles), UI follow-up net-new; B-45: [DECIDED in part](../.worktrees/c0a/docs/ACTIVITY.md#text=owner or manager may close the remainder of a part-delivered order), RPC+screen net-new, "when does delivered become closed" still open (**MJ**); AUTH-16 **already done** (plans README assessment: AUTH-16 done, PRs 74–77) | Mixed: NET-NEW + DUP-of-merged |
| C3 server-side A4 PDF + logo | [B-46 DECIDED](../.worktrees/c0a/docs/ACTIVITY.md#text=server-side PDF with logo now); [P1-31 row](docs/ACTIVITY.md#text=no server-side PDF renderer, no logo): not built = C10 | DUP (C10) |
| C4 `/api/cron/reminders` + email adapter | P1-38 module merged; route/scheduler net-new; real send **MJ** ([B-61](../.worktrees/c0a/docs/ACTIVITY.md#text=Nothing is sent until MJ names the service)); no `/api` dir exists at all (verified) | NET-NEW + **MJ** (B-61) |
| C5 bank deposits; owner-only write-offs; audit/anomaly viewer | Deposits: [P1-07 deposits not started](docs/ACTIVITY.md#text=deposits not started) = C7; write-off screen: **wording wrong** (B-39 override), backend P1-08 not started = C6; audit viewer: owner-only per [H-15](docs/ACTIVITY.md#text=Governance powers are owner-only and AAL2), no record of a built viewer; **anomaly viewer (CTL-14) = [P2-06](docs/ACTIVITY.md#text=P2-06) → Phase 2** | Mixed: DUP (C6/C7) + P2 |
| D1 B-62 move; B-52 verify; coverage matrix | B-62 net-new migration; B-52 open blocker (above); matrix = [Phase B](docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md#text=Build the coverage matrix and its CI gate) = §12A on PR 134 | DUP (Phase B) + NET-NEW |
| D2 full E2E, scans, restore drill | = [P1-12](docs/ACTIVITY.md#text=PR A dependency/secret scans and PR C guarded restore/rehearsal remain) + [C12](docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md#text=Verification hardening); the real drill is MJ's human item | DUP (P1-12/C12) |
| D3 Gate 0/1 checklists on Railway staging | [Gates are MJ-only](docs/ACTIVITY.md#text=Signing phase gates (§8) and approving production releases (H-19)); staging read-only without approval (H-19) | **MJ-only** — not agent work |
| E1 map/telemetry (P1-03, PIP-12/13) | **P1-03 is a Phase 1 board row** (NOT STARTED, blocked by [H-21](docs/ACTIVITY.md#text=No new third party without MJ's approval) provider approval); PIP-12/13 = P2-01/02. The plan misfiles a Phase 1 item under a Phase 2 wave | P1 (H-21) + P2 |
| E2 PAY-08/06, CTL-14, CTL-10, MSG-01..04 | = [P2-03](docs/ACTIVITY.md#text=P2-03), [P2-06](docs/ACTIVITY.md#text=P2-06), [P2-08](docs/ACTIVITY.md#text=P2-08) | **P2** (H-22) |
| E3 returns/batch-expiry, RPT-03..05, agents P1-15 | P2-04/05, P2-07; **P1-15 is Phase 1** but blocked on [B-31(g) representation](docs/ACTIVITY.md#text=(g) how is an independent agent represented) | P2 + P1 (**MJ**) |
| F1 storefront + Shopify | **P1-35/P1-36 are Phase 1 board rows** (shop was added to Phase 1 by MJ's D-51–D-61, per plans README); [P1-37 waits on B-56/B-57](docs/ACTIVITY.md#text=waits on B-56, B-57) | P1 (**MJ**: B-56/57, B-59) — plan's "Phase 2/3" label contradicts the board |
| F2 vault UI, POs/claims, multi-warehouse | [P1-05](docs/ACTIVITY.md#text=P1-05) Phase 1, **ON HOLD on [B-63](../.worktrees/vault/docs/ACTIVITY.md#text=plain text under the access controls)** (three options in the [blocker entry](../.worktrees/vault/docs/log/2026-11-21-vault-encryption-options-blocker.md#text=column encryption for identity and cost fields)); POs/multi-warehouse = [P3-01](docs/ACTIVITY.md#text=P3-01) | P1 (**MJ**: B-63) + **P3** |
| F3 honeytokens, load test, pen test | = [P3-02](docs/ACTIVITY.md#text=P3-02), [P3-03](docs/ACTIVITY.md#text=P3-03) (Gate 3 condition) | **P3** |

**MJ-ruling gates, consolidated:** B-63 (vault encryption), B-61 (email provider), B-56/B-57 (Shopify store), H-21 (map provider), B-48/49/50/51 (C6 wording), B-45 sub-question, B-47(b), B-59, B-52, plus the railway §4 assignment and §3 open points, plus [per-PR merge approval](docs/ACTIVITY.md#text=an agent may merge a pull request only after MJ says so in chat for that pull request) and gate sign-offs.

---

## 3. Adoption mechanics under the repo protocol

1. **The only thing that makes the plan a repo record is a `DECISION` entry.** Pattern exists: the [2026-11-20 entry](docs/log/2026-11-20-mj-rep-scope-stock-investors.md) quotes MJ verbatim, names its authority under ACTIVITY §1, and records rulings. The external plan's four callouts need exactly that — one `DECISION` file in `docs/log/` quoting the attachment, plus per-item dispositions (Decision 3: cite the existing 2026-11-20 entry, no new ruling; Decision 4: correct the write-off wording against B-39; Decision 1: record as roadmap intent — H-22/§8 remain binding; Decision 2: **park** until the railway §4 answer exists, then record the assignment there).
2. **Plan placement follows [docs/plans/README.md](docs/plans/README.md#text=in-progress/)**: `git mv` between folders inside the PR that changes state; ACTIVITY/SPEC paths updated in the same PR. A never-built strategy doc belongs in `will-be-implemented/` — **but do not add it as a second execution plan.** MJ's own review disposition ([§12 of the alignment plan](docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md#text=do not repeat the planning exercise or recreate existing features)) is explicit: start from current main, don't repeat the planning exercise, don't recreate existing features.
3. **Reconcile INTO:** the approved third revision of [docs/plans/in-progress/2026-11-21-frontend-backend-alignment.md](../.worktrees/fe-mandate/docs/plans/in-progress/2026-11-21-frontend-backend-alignment.md#text=APPROVED BY MJ in chat on 2026-11-21) (arrives on main via PR 134, together with [§12A](../.worktrees/fe-mandate/docs/audit-2026-10-31/master-prompt-2026-11-01.md#text=12A. COMPLETE FRONTEND, BACKEND ALIGNMENT AND DATA PRESENTATION)). Keep the external document as evidence (the alignment plan's own pattern: `docs/coverage/evidence/`, §10) and fold its deltas — Wave A infra, Phase 2/3 roadmap statements — into it as an addendum plus doc 12 open questions. One canonical plan; the working-tree copy under `will-be-implemented/` is the v1/v2 duplicate that [TASK-010](plan/process-open-branch-remediation-1.md#text=shows no 2026-11-21-frontend-backend-alignment.md) removes from main.
4. **Can start immediately (no new MJ input):** PR 136 merge (work done, [green: run 44963768769 on 6e8a511, 53/53, all 8 jobs](plan/process-open-branch-remediation-1.md#text=run 44963768769 green on 6e8a511) — needs only MJ's word); then PR 138, PR 134, PR 132 disposition; C1/C2/C3/C4 slices; C10 (B-46 already decided); C7 deposits; P1-09 tasks 6–9 (C5) — except its [server-time DEVIATION needs MJ first](docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md#text=its server-time DEVIATION needs MJ first).
5. **Waits:** Wave A routing (railway §4 + §3 DECISIONs first — building it earlier bakes in one side of a live conflict); vault (B-63, PR 137 [held](plan/process-open-branch-remediation-1.md#text=ALT-004... Rejected: B-63 is a fixed decision owned by MJ)); reminder sending (B-61); Shopify (B-56/57); map (H-21); controls wording (B-48–51); Wave E/F (Gate 1/2 under §8, regardless of any DECISION recording intent); PR 131 strictly [last among deploy changes](plan/process-open-branch-remediation-1.md#text=it must be the last deploy-surface change).

---

## 4. Recommended merged execution order (next units)

Sequential clusters, dependency order, remediation plan's phases preserved:

1. **Cluster 0 — unblock everything:** MJ approves → merge PR 136 pinned to `6e8a511`. [Its office-browser green gates the required checks of every main-based PR](plan/process-open-branch-remediation-1.md#text=PR 136's office-browser green gates the required checks).
2. **Cluster 1 — docs carriers:** merge PR 138, then PR 134 (canonical plan + §12A + evidence set); post-merge verify TASK-010; close/strip PR 132 on MJ's word (TASK-009).
3. **Cluster 2 — the DECISION/addendum docs PR:** log the DECISION quoting MJ's attachment; add the Wave-A addendum + doc 12 open questions to the alignment plan; fix the stale P1-33 B-62 row; attach the external plan as evidence. Can ride immediately after Cluster 1.
4. **Cluster 3 — feature PRs:** PR 135 (rebase onto main; xlsx support per the 2026-11-20 "Excel or CSV" ruling, or a logged CSV-only DEVIATION), then PR 133 (env tests need [PR 135's vitest wiring](plan/process-open-branch-remediation-1.md#text=DEP-005)).
5. **Cluster 4 — deploy:** PR 131 last ([docker-image green first](plan/process-open-branch-remediation-1.md#text=Prove the Dockerfile in CI), then watch the first Railway build).
6. **Cluster 5 — Phase 1 slices** in the alignment plan's wave order: C1 → C2 → C3 → C4 → C5 → C7 → C10, C12 in parallel; C6/C8 after the P1-08 backend and B-48–51; C11 after B-59's default stands; backend-led P1-05/P1-08/P1-15/P1-03 stay in [§12.1 board order](docs/ACTIVITY.md#text=Recommended Phase 1 build order). PR 137/vault resumes only after B-63 is answered.
7. **Wave A (per-surface routing) and Waves E/F** stay parked behind the §4 assignment decision and Gate 1/2 respectively.

**Strongest counter-thesis (stated so it can be falsified):** my recommendation assumes the four decisions are *additive scope notes* that fold into the approved plan. If MJ actually intends the external plan as the new governing program (repeating "Phases 1–3," asking for Wave A before answering §4), folding it into someone else's document buries a scope change; a standalone Wave-A plan plus a doc 11 amendment would then be the honest structure. **Signal that I'm wrong:** MJ asks for field/office services to go live, or quotes the external plan's wave numbers in chat. Second counter: merging PR 136 first is only right if its head is still merge-clean against main; if the office-browser job re-reddens after taking origin/main, the repair repeats on the same branch (RISK-001 pattern) and the docs clusters shift right by one session.

---

## Contradiction register (condensed)

1. **Data vs data (live):** railway §4's two readings of Field↔Office project assignment — MJ owns; no code may consume the split vars until answered.
2. **Data vs data (stale row):** P1-33 row vs §14 B-62 (open vs DECIDED) — time-lag; fix in the next docs PR.
3. **Data vs assumption:** plan's "owner-only receivable write-offs" vs B-39's 2026-11-20 owner-or-manager ruling.
4. **Data vs assumption:** plan's "Phase 2/3 storefront" vs board Phase 1 rows P1-35–P1-37 (MJ added the shop to Phase 1, 2026-11-10).
5. **Data vs assumption:** plan's `railway.toml` dual-compat vs the retired-config record and PR 131.
6. **Data vs assumption:** plan's "PWA manifest and service worker" and "reminder execution job" presented as existing wiring vs no SW/manifest source and no scheduler/route.
7. **Assumption vs assumption:** plan assumes per-surface Railway services exist; deploy record §3 says the three cross-origin hosts are not on this Railway account and the live service has no public domain.

## Missing evidence

- **Git-level verification of `origin/main`** (no shell available): main at `0dad9f7` and the open-PR set rest on the plans' recorded evidence, not my inspection — re-run `gh pr list` / `git log origin/main -1` before executing anything.
- **P1-40/P1-41 rows and B-63's arrival on main:** B-63's §14 row is verified only on the vault branch; it presumably reaches main with PR 137.
- **`package.json` PWA deps:** the build-output grep was cancelled, so "no Serwist anywhere" is 低置信; it affects only Wave B1's classification, not any recommendation.
- **MJ's chat since 2026-11-22:** whether any of the four decisions has since been answered in chat is outside repo evidence — one line from MJ ("adopt as addendum" / "standalone plan" / "drop Wave A") is the single input that would move the recommendation; if MJ confirms §4's mapping, Wave A moves from parked to plannable immediately.