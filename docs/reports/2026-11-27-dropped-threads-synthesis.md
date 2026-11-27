# Dropped threads synthesis — Kiran DMS workspace (C:\Users\moizjmj\K), 2026-11-27

## How this was produced (surveyor-gap note)

The ask's "Batch summaries to read:" list was **empty**: the flow script
(.zwork/flow-drafts/Continue-dropped-agent-work-20261127-174149-a5a6.ts) interpolates the
batch-file paths returned by 5 surveyor agents, and all 5 returned null (their results were
filtered out), so no .zwork/synthesis-2026-11-27/batch-*.md files exist. I filled the gap
directly: **all 66 subagent transcripts under .zwork/runs/ (23 run dirs) were read in full**
during this ask, plus workspace artifacts and the repo state below. Everything cited as
"verified" was checked in this session with the command shown.

## Current repo state (verified this session)

- git status (run): branch fix/outbox-tried-assertion, modified uncommitted:
  apps/web/lib/outbox/types.ts; untracked: docs/plans/will-be-implemented/2026-11-27-khsalon-storefront-plan-a.md
  and docs/reports/2026-11-27-{billing,crosscut,inventory,orders,payments,visits}-map.md
  (actual file names end -area-map.md for billing; the six are near-copies — ±1 byte — of the
  **tracked** scratch/minscope-{billing,crosscut,inventory,orders,payments,visits}.md).
- git log --oneline -2: 2f05208 (fix(deps): align lockfile) sits on top of 5b58f1f
  "playwright" — one commit newer than the orchestrator's stated head.
- origin/main is now 6ddf119 = **Merge PR #162** (feat/p1-09-wire-outbox-1126:
  f34d819 "queue the visit in the outbox and mount the sync loop (P1-09)", c0a3a3b).
  The local branch predates this; PR 162's apps/web/lib/outbox/actions.ts does not exist
  in the local checkout.
- gh pr list --state open (run): #167 (chore preserve — this branch, all checks green),
  #164 (minscope M1–M3), #165 (minscope-m5 visits), #166 (minscope-m6 reveal cap).
- Check runs (via gh pr view … --json statusCheckRollup): #164 failing
  "migrations + RLS matrix", "lint + format"; #165 failing "migrations + RLS matrix",
  "typecheck + service-role scan", "lint + format", "office browser tests"; #166 failing
  "activity-log-check"; #167 none failing.
- git worktree list (run): ~80 worktrees. Relevant: K-worktrees/minscope,
  minscope-m5, minscope-m6, vault, offline (feat/p1-09-outbox-wiring),
  p1-09-wire-1126 (PR 162, merged).
- docs/ACTIVITY.md (read): P1-44, P1-46, P1-47 VERIFIED; P1-09 IN PROGRESS (row still says
  "no page calls submit and startSync is not mounted" — stale after PR 162); P1-08 NOT
  STARTED (partially stale, see thread p1-08-control-layer); **no B-64 row exists**
  (Select-String docs\ACTIVITY.md 'B-6[45]' matched B-63 only).
- git grep verifications: owner_writeoff_receivable + office_record_bank_deposit exist
  on main (supabase/migrations/20261122020000_operational_completion.sql); B-62 storefront
  schema isolation landed (20261122010000_storefront_schema_isolation.sql); 429bb04
  (INV-12) is an ancestor of origin/main; packages/shared/package.json exists;
  apps/web/e2e/fixtures does **not** exist; no "assurance" usage under apps/web/app/api;
  no B-31c "1 hour" validity-window implementation found in supabase/migrations.

---

## Dropped threads

### 1. outbox-remaining-writes (P1-09 tasks 6–9) — priority 1
**Evidence:** runs 1f563414/6, 1f563414/7 (full rep-write -> RPC -> client_id table, incl.
rep_park_salon / rep_reorder_route / rep_add_stop), 87e15de2/1 ("submit and startSync have
no call sites"), 6e0d4e05 slice S5, ceb851a6/0-/1. PR 162 (merged, f34d819) wired
**only** log_visit and mounted startSync — origin/main
apps/web/lib/outbox/actions.ts has just visitInput. The **uncommitted**
apps/web/lib/outbox/types.ts edit on this branch (diff verified) drops the retired
rep_submit_delivery/rep_attach_signature and adds rep_park_salon, rep_reorder_route,
rep_add_stop — **this edit IS the first step of this thread**.
**Resume:** rebase/merge origin/main (6ddf119) into fix/outbox-tried-assertion; keep the
types.ts allowlist edit; add builders in apps/web/lib/outbox/actions.ts; switch callers
(rep-day.tsx:170/330 check-in/out, route/page.tsx:185/182, rep-day.tsx:279/233,
salons/[id]/page.tsx:232 park, cards/page.tsx:140 cancel) from direct rpc() to
submit; per 1f563414/7 those three functions take **no** client_id, so decide the id
strategy (idempotency key without a server client_id arg — replay-safe sequencing);
commands: pnpm agent:preflight, pnpm lint, pnpm typecheck, targeted outbox unit specs,
log entry.
**Risk:** direct conflict surface with PR 162's files (actions.ts, layout.tsx,
salons/[id]/page.tsx) — merge origin/main first, never re-edit over it; interacts with
thread b31c-window (captured-time for check-in/out); rep_record_payment/record_count
entries are dead per P1-47 (MJ 2026-11-20 ruling) — consider pruning them in the same edit.
**stillRelevant:** true (the uncommitted edit is itself this thread).

### 2. minscope-ci-repair (open PRs #164/#165/#166 red) — priority 1
**Evidence:** gh pr view check rollups run this session (see state above); mapping runs
d9f3b198 (5 mappers -> tracked scratch/minscope-*.md), 92ac4387 (branch/worktree survey,
scratch/mvp-scoping-2026-11-27/*, committed 39abb8f); the untracked
docs/reports/2026-11-27-*-map.md are near-duplicates of the tracked scratch maps —
consolidate or delete one copy, don't maintain two.
**Resume:** in worktrees K-worktrees/minscope (#164), minscope-m5 (#165), minscope-m6
(#166): fix the named failing gates (lint/format diffs, migration/RLS suite failures,
activity-log-check on #166 — likely a log-entry format issue), re-run pnpm activity:check,
targeted pnpm db:test -- -t <name>, pnpm lint, pnpm typecheck; push to the same branch
(the PRs exist; merging still needs MJ's word per ACTIVITY section 10).
**Risk:** #165's office-browser failure may be the Journey-4 page-wide locator class
(e2175f8e/0: .last() picks the older pending device row); the M1–M3 order-issuance
redesign (invoice-at-confirm, signature-gate off) carries the MJ open questions recorded in
scratch/minscope-*.md / docs/decisions/2026-11-27-mj-decision-sheet.md (issuance click vs
action, reversal > Rs 10,000, cash below zero, N days, source warehouse, commission stamping
move) — repair CI only, do not redesign.
**stillRelevant:** true.

### 3. api-route-aal2-hardening — priority 1
**Evidence:** run e2175f8e/1 (full case matrix): neither /api/cron/reminders nor
/api/import/parse checks AAL2; reminders route returns **500** (not 403) to an AAL1 owner
and to a suspended owner; import route returns **200** to an AAL1 owner (real hole — nothing
DB-gated behind it). Run 86cf1b45/1 repeats the finding. Verified today:
git grep -n "assurance" -- apps/web/app/api -> no hits (fix not applied).
**Resume:** in both route files use the already-exported assurance() from
apps/web/lib/supabase/server.ts to require aal2, and add a status === "active" check on
the reminders owner-session branch; return 403 not 500. Add the named tests: e2e-stack
CR-04/CR-07/IM-04, supabase tests for owner-at-AAL1 -> 42501 on app.owner_due_reminders /
app.owner_record_due_reminders. Commands: pnpm typecheck, pnpm lint, targeted vitest;
e2e-stack is CI-only (no Docker locally).
**Risk:** pure hardening — must not weaken anything (H-16/H-15 unaffected); touches files
overlapping PR 167's preserve branch only if ci/env files change (they don't). Branch off
origin/main.
**stillRelevant:** true.

### 4. b31c-window (B-31c captured-time validity) — priority 2
**Evidence:** decided 2026-11-19 ("an offline check-in stays valid for 1 hour after capture",
docs/decisions/2026-11-19-mj-answers.md); run 37f299aa/0 finding 6 (no 60-minute check
anywhere); P1-09 board row still lists plan task 1 as unblocked-not-built; today's
git grep for "1 hour"/"valid for" in supabase/migrations found no window implementation.
1f563414/7 warns it must land together with outbox queuing of check-in/out (drain-time
my_open_day_id() mis-files or rejects midnight-crossing captures).
**Resume:** one migration adding the window check inside app.rep_check_in, rep_check_out,
log_visit client-timestamp validation + db tests; board/log entry; run targeted
pnpm db:test -- -t visits and the rep-day units.
**Risk:** must ride the same branch cycle as thread outbox-remaining-writes (they touch the
same RPCs from opposite ends); H-16 — do not weaken any existing check, additive only.
**stillRelevant:** true.

### 5. p1-08-control-layer (digest, balance confirmations, offboarding UI, bank-detail lock) — priority 2
**Evidence:** run caffaee3 selected **CTL-11 balance-confirmation list** as the one fully
specified Phase 1 slice with no code/branch/PR — never started. Run 87e15de2/1 mapped the
rest: write-off approvals one-step owner-only (since partially reworked —
20261122020000_operational_completion.sql has owner_writeoff_receivable, and
docs/log/2026-11-25-office-deposits-writeoffs.md records deposits/write-off screens);
offboarding RPCs owner_offboard_readiness/owner_complete_offboard still have zero callers
(team page calls only owner_set_status); bank-detail lock CTL-16 absent; digest CTL-14/15
absent (today's docs/reports/2026-11-27-crosscut-map.md section 1 confirms: no digest table,
function or page). Board row P1-08 still NOT STARTED (stale in part).
**Resume:** smallest first slice = CTL-11 balance-confirmation list per doc 03:183 / doc
04:141/143 / doc 13:127, inputs exist (app.salon_balance); then app.owner_digest() +
one /office page (crosscut map section 1); then offboarding readiness screen on /office/team;
new feature branch + preflight + log entry per protocol.
**Risk:** overlaps minscope M-series (write-off wording already handled there); MJ
open-questions for C6 wording (B-48–51) still PENDING — build only the parts with decided
semantics (balance confirmations and the read-only digest page are unblocked).
**stillRelevant:** true (partially advanced, core still absent).

### 6. e2e-role-fixture-harness + missing journeys — priority 2
**Evidence:** run e2175f8e/3 designed the full two-tier strategy (stub harness
e2e/fixtures/supabase-stub.ts + roles.ts; stack auth.setup per-role storageState with
kiran.device pinning + approved device row) — **never built** (Test-Path
apps\web\e2e\fixtures -> False today). Run 86cf1b45/0 lists journey gaps: /app/order-notes
and /app/receipts/[id] zero browser refs; unapproved-device/suspended-rep real-stack
journeys absent; NFR-01 offline capture->sync has no real-backend journey (still open —
PR 162 made it testable for the visit).
**Resume:** build the fixtures per the run's file layout/signatures (it is a ready
blueprint), then the 11-test ordered list (salon login happy path, AUTH-06 refusals,
rep-gate, order-notes save, receipt view, device-gate, suspended rep). Stack specs verified
in CI only (no Docker on host — 86cf1b45/0, 87e15de2/3).
**Risk:** intercepted role tests are UI-wiring evidence only, never authorization evidence
(run's section 6.4); env change can perturb the 118-test suite — acceptance is one full
green run (Option A) with Option B fallback; seeded suspended rep + salon membership needed
in scripts/e2e-stack-seed.mjs (synthetic, H-03-safe).
**stillRelevant:** true.

### 7. storefront-decisions-docs (P1-32, khsalon plan A) — priority 2
**Evidence:** board row P1-32 IN PROGRESS "docs-only pull request from branch
claude/storefront-decisions" — but gh pr list shows **no** such open PR today, so that
thread was dropped mid-flight. The untracked
docs/plans/will-be-implemented/2026-11-27-khsalon-storefront-plan-a.md on this branch is
that plan's docs-only task list (D-51–D-61 DECISION entries, doc 12 rows, board rows
P1-32…P1-38, blockers B-54–B-61, A-23, CONTEXT-MAP storefront context) — nothing of it is
committed anywhere.
**Resume:** finish the docs PR on branch claude/storefront-decisions (check git branch
before recreating) or commit the plan-a file from this branch into PR #167 and log the
entry; run pnpm activity:check + pnpm agent:preflight (the file's own done-criteria).
**Risk:** do not double-track the same plan on two PRs (#167 vs a storefront branch) — pick
one carrier; P1-35/36/37 shop *pages* remain NOT STARTED and wait on B-56–B-59 (MJ
PENDING) — docs only now.
**stillRelevant:** true.

### 8. salon-persona-rls-tests — priority 2
**Evidence:** run e2175f8e/2 (rls-gap-map.md): no salon persona in
supabase/tests/rls-matrix.test.ts:18-29 / helpers/db.ts:19-26 / fixtures.ts; five
missing assertion sets: app.office_close_order behavioural tests, salon_catalogue
is_low_stock, owner_writeoff_receivable success+replay+arithmetic, ownerAal1 refusals for
all owner-only RPCs, office_record_bank_deposit success + paired cash ledger rows.
**Resume:** add the salon persona to helpers/db.ts + fixtures.ts + the matrix P map;
add OWNER_AAL1 to every owner refusal set; attach the missing assertions to the slices that
own the functions (B-45 closure -> minscope M-series PRs; deposits/write-off -> the
2026-11-25 screens' branch if still open, else a fresh test-only branch). Run
pnpm db:test targeted.
**Risk:** overlaps thread minscope-ci-repair (their migrations+RLS jobs are already red;
adding tests there multiplies their fix surface) — either land the persona alone first or
hand the list to the PR owners.
**stillRelevant:** true.

### 9. b64-baseline-blocker-row — priority 3
**Evidence:** run fa4051d1: B-64 (implementation pass blocked at baseline, lint/db:test
exit -1) logged in commit 8cf4782 on fix/roles-coverage-salon-refusal; verified today
that **ACTIVITY.md has no B-64 row** (Select-String 'B-6[45]' matched only B-63) — the
blocker never reached main. But .zwork/baseline/* logs (keyed 0a5246e, per
87e15de2/3) record lint 0 / typecheck 0 / db:test 0 / 20/20 tests green, and PRs #164–#167
now run CI, so the blocker is probably stale.
**Resume:** one docs check on current origin/main: if pnpm lint / a CI run are green, log
a note (or reopen B-64 as the next free id only if a real red baseline is reproduced) — do
not resurrect the old branch for it.
**Risk:** trivial; only touches docs/log. Must not collide with the B-63 row.
**stillRelevant:** true but likely moot (baseline evidence suggests it was environmental).

### 10. packages-shared-typed-rpc (C4a/C4b) — priority 3
**Evidence:** run 7e843c58 (derived/cluster/c4-research.md): typed rpc generator plan,
blocker = 111 explicit generics in 48 files, recommended split C4a/C4b. Verified today:
packages/shared/package.json **exists** (run 42931d6a/4 already flagged CLAUDE.md's
"Planned, not built yet" as stale), so the thread was later taken up by someone else.
**Resume:** none as a new thread; if needed, verify only whether the 48-file generic sweep
was completed — not run in this session.
**Risk:** resuming from the old research would duplicate shipped work.
**stillRelevant:** false (repo already covers it, extent not fully verified).

### 11. reminder-scheduler (P1-38) — priority 3, MJ-blocked
**Evidence:** runs 37f299aa/0 finding 7, ceb851a6/1, 7b119a40/1, and today's crosscut
map: approval_reminders_due machinery + /api/cron/reminders route exist, but **no
scheduler/route schedule runs the reminder job**, and real sending waits on **B-61** (MJ
names the email service).
**Resume:** only after MJ answers B-61; then register the cron schedule (Railway/hosted
Supabase cron — MJ's own actions per section 10) with the bearer token; plus the
thread-3 hardening should land first so the route refuses AAL1/suspended cleanly.
**Risk:** MUST NOT be resumed by an agent alone — both the schedule and the provider are
MJ-gated; hard-coded Resend violates H-21 until B-61 answers.
**stillRelevant:** true but MJ-blocked.

### 12. gemini-port (reviewed -> REJECT) — priority 3, must NOT be resumed
**Evidence:** run 7b119a40 reviewed the Gemini-transplant branch (chore/gemini-port,
worktree K-worktrees/gemini-port, log docs/log/2026-11-23-gemini-port.md) and rejected
it on: npm instead of pnpm (deletes packageManager/pnpm-workspace.yaml, adds bun.lock),
railway.toml resurrected against PR 131's record, env placeholder regressions,
roles-coverage refusal regex back, deleted merged log entries (append-only breach), and
the DB reviewer's H-13/H-25 failures.
**Resume:** none. The branch stays as an archived port; do not rebase or revive it.
**stillRelevant:** false.

---

## Notes for execution

1. **Preflight:** not run in this session (no code was touched — synthesis only). Every
   resuming agent must run pnpm agent:preflight before implementation and read
   docs/ACTIVITY.md + the 5 newest docs/log/ entries for its area (repo protocol).
2. **Branch/worktree hygiene:** the primary checkout is dirty (uncommitted
   apps/web/lib/outbox/types.ts = thread 1's seed). Preserve it; do not start other work
   in C:\Users\moizjmj\K — use the existing worktrees (K-worktrees/minscope* for
   threads 2/8, fresh worktrees off origin/main 6ddf119 for threads 1/3/4).
3. **Threads that must NOT be resumed:** gemini-port (REJECT verdict, run 7b119a40);
   origin/preserve/kiran-dms-local-2026-11-26 (PR 160 closed, 302 behind — stale snapshot,
   run 92ac4387); reminder-scheduler and the vault grant toggle half of P1-46 (MJ-gated on
   B-61 and B-63 respectively); any Phase 2/3 item from the external-plan mapping run
   37f299aa/3 (H-22, section 8 gates not passed).
4. **Duplicate artifacts:** the untracked docs/reports/2026-11-27-*-map.md set duplicates
   the tracked scratch/minscope-*.md set (±1 byte each) — keep one, per thread 2.
5. **Orchestrator-state deltas found:** head is 2f05208 not 5b58f1f; PR 162 merged
   since the survey runs; PRs #164–#166 red; P1-09 board row text is stale (startSync is
   mounted on origin/main); P1-08 row partially stale.
6. **Merge rule:** all PR merges remain MJ-only (ACTIVITY section 10, H-19); CI repair PRs
   still need his word before merging.
