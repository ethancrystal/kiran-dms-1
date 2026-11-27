# Handoff — continue and finish the "dropped agent work" pass

**Read this first.** You are picking up work from AutoClaw workflow run
`dwfrun-d18cbfd2-33d4-4dec-946f-f9c270fb84cf` ("Continue dropped agent work"), stopped on
2026-11-27 because account credits ran low after ~11.4M tokens. Nothing is lost: every
expensive analysis is on disk, and every finished change is committed. Your job is to
finish the remaining threads, not to redo the analysis.

## Rule zero — do not regenerate the synthesis

- The full 12-thread synthesis, with evidence and per-thread resume instructions, is
  `docs/reports/2026-11-27-dropped-threads-synthesis.md`. It is final. Do not re-survey
  `.zwork/runs/`.
- Why this matters: the original run's survey phase **failed twice** (`files.glob(".zwork/runs/*/*.md")`
  returns 0 matches in this environment), and the synthesis was produced by reading all 66
  transcripts directly — twice, on the stop/resume cycle. Roughly 5–6M of the run's 11.45M
  tokens went to that duplicated synthesis. A future run that re-does phase 1 throws away
  more credits for identical content.
- No GitHub connector tool is needed for the existing threads: `gh` and `git push` work from
  subagents in this workspace (verified).

## Current state (as of the 2026-11-28 commit pass)

| Thread | Branch / worktree | State |
|---|---|---|
| 1. outbox-remaining-writes (P1-09 6–9) | `fix/p1-09-outbox-remaining-writes` / `K-worktrees/p1-09-remaining` | **DONE + independently VERIFIED**, pushed. 4 commits: allowlist rework, builders + specs, caller wiring, log entry. One formal gap: `docs/log/2026-11-27-p1-09-outbox-remaining-writes.md` lacks a `**Self-verification:**` line — add it when you next touch that branch. |
| 2. minscope-ci-repair | `feat/minimal-coherent-scope` / `K-worktrees/minscope` (PR #164) | Test-harness repair **committed, not yet pushed**; targeted suite **not re-run** after the last 7 fixes. |
| 2. minscope-ci-repair | `feat/minscope-m5-visits` / `K-worktrees/minscope-m5` (PR #165) | Migration-predicate + harness repair **committed, not yet pushed**; targeted suite **not re-run** after the last 5 fixes. |
| 2. minscope-ci-repair | `feat/minscope-m6-reveal-cap` / `K-worktrees/minscope-m6` (PR #166) | Log-entry fix committed (`dac1bf2`), clean tree, **not yet pushed**. |
| 3. api-route-aal2-hardening | not started | Brief below. |
| 4. storefront-decisions-docs | not started | Brief below; the plan file now sits committed on the primary branch as the carrier. |
| 5. b64-baseline-blocker-row | not started | Brief below. |
| primary checkout | `fix/outbox-tried-assertion` (PR #167) | Preservation commit holds the analysis docs, the khsalon plan-A file, the 2026-11-27 map reports, and the pre-existing `apps/web/lib/outbox/types.ts` edit. |

**Do not resume:** `b31c-window` (must ride the outbox RPC cycle — logged as a dependency),
`p1-08-control-layer` / `e2e-role-fixture-harness` / `salon-persona-rls-tests` (large slices,
separate runs), `reminder-scheduler` (MJ-blocked on B-61), `gemini-port` (REJECT verdict),
`packages-shared-typed-rpc` (already covered by the repo).

## Path A (cheapest, recommended) — finish thread 2 inline

No subagents needed. In each worktree, in this order:

```powershell
# PR #164 (order issuance / verifier-attack harnesses)
cd C:\Users\moizjmj\K-worktrees\minscope
pnpm agent:preflight
pnpm db:test -- -t order-issuance        # expect the remaining 8 harness failures to be gone; fix only harness defects, never behaviour
pnpm db:test -- -t verifier-attacks
pnpm lint; pnpm typecheck; pnpm activity:check
git push                                  # then: gh pr checks 164 --watch

# PR #165 (visit follow-ups)
cd C:\Users\moizjmj\K-worktrees\minscope-m5
pnpm agent:preflight
pnpm db:test -- -t visit-follow-up       # was 16/21 before the last 5 harness fixes
pnpm lint; pnpm typecheck; pnpm activity:check
git push                                  # then: gh pr checks 165 --watch

# PR #166 (reveal cap) — commit exists, just push
cd C:\Users\moizjmj\K-worktrees\minscope-m6
pnpm activity:check; git push             # then: gh pr checks 166 --watch
```

Rules while doing it: the migration in #165 is **already applied nowhere** and must not change
again; every remaining failure must be a harness defect (assertion, parameter binding, `.rows`,
date comparison) — if a failure exposes real behaviour, stop and log a BLOCKER, do not "fix" the
migration to match the test. If a semantic question belongs to MJ's open list (issuance action
vs click, reversal > Rs 10,000, cash below zero, N days, source warehouse, commission stamping),
it stays open. Never merge a PR — merging is MJ-only (ACTIVITY §10).

## Path B — resume the stopped run

`resume_workflow_run { run_id: "dwfrun-d18cbfd2-33d4-4dec-946f-f9c270fb84cf" }`

Finished steps replay from the journal; the thread-2 executor is re-dispatched and will find the
worktrees already repaired, so tell it (in the brief or by answering its escalation) to verify
and push rather than re-apply. Expect it to re-log the survey/synthesis (~2–3M tokens of waste) —
if you want to avoid that, prefer Path A + a small new workflow for threads 3–5.

## Path C — fresh small workflow for threads 3–5

`create_workflow { path: "docs/reports/2026-11-27-continue-dropped-work.flow.ts" }` — this is the
exact script that ran, and it already contains the correct briefs for every thread (the `extra`
map in its hole body). When the run parks at the decision hole, fill it with the same
executor+reviewer loop restricted to `["api-route-aal2-hardening","storefront-decisions-docs","b64-baseline-blocker-row"]`.
If you prefer a clean 3-thread script, keep the interfaces (`ExecResult`, `ReviewResult`), the
protocol preamble and the `extra` texts verbatim, and drop phases 1–2.

## Thread briefs (verbatim — reuse them unchanged)

Common preamble every executor gets:

> Follow the repo's mandatory build protocol exactly: (1) read `docs/ACTIVITY.md` (H-01…H-27,
> status board, blockers) and the 5 newest `docs/log/` entries for the task area before planning
> or editing; (2) run `pnpm agent:preflight` in your worktree — a failed preflight is a STOP
> condition, do not bypass it; (3) never touch production, secrets, real supplier or personal
> data; never weaken a security control (RLS, MFA, approvals, audit, append-only); Phase 1 scope
> only (H-22); (4) never work on `main`, never merge a pull request (MJ-only), never force-push,
> never rebase or reset others' branches — push only to your assigned branch; (5) preserve
> pre-existing changes, stage explicit files, one coherent commit per slice; (6) write exactly one
> `docs/log/` entry with real evidence (commands, results, commit SHA) and a
> `**Self-verification:**` line, then run `pnpm activity:check`; (7) use the status words exactly
> and say plainly what you did not run. The primary checkout `C:\Users\moizjmj\K` is READ-ONLY —
> its uncommitted changes belong to the user.

**Thread 2 — minscope-ci-repair**
> Existing worktrees: `K-worktrees/minscope` (PR #164), `minscope-m5` (#165), `minscope-m6` (#166).
> Repair CI ONLY — never redesign M1–M3 semantics; MJ's open questions (issuance action vs click,
> reversal > Rs 10,000, cash below zero, N days, source warehouse, commission stamping move) stay
> open (`scratch/minscope-*.md`, `docs/decisions/2026-11-27-mj-decision-sheet.md`). Failing gates:
> #164 migrations+RLS, lint; #165 migrations+RLS, typecheck+service-role scan, lint, office browser
> (suspect: Journey-4 page-wide `.last()` locator picking the older pending device row — fix the
> locator, never the behaviour); #166 activity-log-check. Per PR: fix the gate, run
> `pnpm activity:check`, targeted `pnpm db:test -- -t <name>`, `pnpm lint`, `pnpm typecheck` in that
> worktree, commit, push to the same branch. Leave the untracked `docs/reports/2026-11-27-*-map.md`
> duplicates in the primary checkout alone (cleanup follow-up).

**Thread 3 — api-route-aal2-hardening** (priority 1, cheapest real work)
> Fresh worktree off `origin/main`, branch `fix/api-route-aal2-hardening`. `/api/cron/reminders`
> and `/api/import/parse` must require AAL2 via the already-exported `assurance()` from
> `apps/web/lib/supabase/server.ts`; the reminders route must also refuse a suspended owner;
> return 403, not 500 (today reminders answers 500 to AAL1 and suspended, import answers 200).
> Additive hardening only — weaken nothing (H-15/H-16). Tests: supabase tests for owner-at-AAL1 →
> 42501 on `app.owner_due_reminders` / `app.owner_record_due_reminders`; add e2e-stack specs
> CR-04/CR-07/IM-04 but do not claim them run (no Docker on this host — say so). Checks:
> `pnpm typecheck`, `pnpm lint`, targeted vitest, `pnpm activity:check`.

**Thread 4 — storefront-decisions-docs**
> Docs-only. The khsalon plan-A file is already committed on the primary branch (PR #167) as the
> single carrier — do not create a second copy on a storefront branch. What remains: verify the
> plan's own done-criteria (board rows P1-32…P1-38, blockers B-54–B-61, D-51–D-61 entries,
> CONTEXT-MAP storefront context) are consistent with `docs/ACTIVITY.md`, run `pnpm activity:check`
> + `pnpm agent:preflight`, and log one entry. No code, no schema, no shop pages (they wait on
> MJ's B-56–B-59).

**Thread 5 — b64-baseline-blocker-row**
> Docs/log only. B-64 (commit `8cf4782` on `fix/roles-coverage-salon-refusal`) claimed a red
> baseline; `.zwork/baseline/*` logs record lint/typecheck/db:test all 0 and PR #167 is green, and
> `docs/ACTIVITY.md` has no B-64 row. Write one `docs/log/` entry recording B-64 as
> stale/environmental with that evidence. Do not add an ACTIVITY blocker row unless you reproduce
> a real red baseline. Run `pnpm activity:check`. No code, no branch resurrection.

## Definition of done

- Thread 2: all three PRs green on the exact head commit (`gh pr checks <n> --watch`), each change
  carry a log entry with `**Self-verification:**`, no migration semantics changed.
- Thread 3: both routes 403 for AAL1 and for a suspended owner, tests assert it, log entry exists.
- Thread 4/5: log entries landed, `pnpm activity:check` green.
- Nothing merged to `main` by an agent; PR merges are MJ's call.

## Pitfalls that cost the last run real money

1. **A parked subagent stalls the whole chain.** Executors escalate (`propose_detour` /
   question) when Zwork's auto-review blocks a multi-span edit as "scope escalation". This
   happened twice on test files. Answer within the turn, or pre-authorize in the brief: "a single
   multi-span edit to one test file is approved; list each span in the log entry".
2. **Survey phase is dead** (`.zwork/runs` glob returns 0) — never rebuild it.
3. **Resume re-runs synthesis** — budget ~2–3M extra if you choose Path B.
4. **Sequential executers are slow but safe**: thread 1 (executor+review) ≈ 45 min, thread 2 was
   81 min and unfinished. Budget: thread 2 finish ≈ 45 min; thread 3 ≈ 50 min; threads 4–5 ≈ 25 min.
5. **Token budget**: ~7–9M to finish the five-thread plan via workflow (~1.1M of it is threads 4–5);
   Path A gets thread 2 done for ~200–400k. The deferred polish pass (P1-08 slice, e2e fixtures,
   salon RLS tests) is a separate 12–18M.
6. Scratch files (`scratch-*.mjs`, `scratch-biome.json`) left in worktrees were deleted in the
   2026-11-28 commit pass; if an executor recreates them, delete before committing.

## Files you need

- `docs/reports/2026-11-27-dropped-threads-synthesis.md` — the 12-thread synthesis (input of record).
- `docs/reports/2026-11-27-continue-dropped-work-run-log.md` — run history, decisions, final state.
- `docs/reports/2026-11-27-continue-dropped-work.flow.ts` — the exact workflow script (briefs included).
- `K-worktrees/` — the four worktrees named above.
