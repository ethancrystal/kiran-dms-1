# Plan set: quick synthesis, 2026-11-26

**Basis:** `docs/plans/README.md` (its own assessment, dated 2026-11-06 against main `c2348fb`), the headers of the three newest plans, `docs/ACTIVITY.md` section 12 rows for P1-05, P1-08, P1-09, P1-12, P1-18 and P1-31, and `docs/log/2026-11-20-mj-rep-scope-stock-investors.md`. **Not** a per-plan audit: the 28-plan review workflow was started twice and stopped both times, so no plan below was re-read in full today. Main today is `75ec0f1`.

## 1. The one fact that makes most of the set stale

The plan index (`docs/plans/README.md`) assessed every plan on **2026-11-06 against main `c2348fb`**. Main has since moved through the phase-1 completion slices, the vault, the storefront, the Gemini port and roughly a hundred commits to `75ec0f1`. So the index's per-plan verdicts are three weeks and one large merge train out of date, and every "still open" line in it has to be re-checked before it is believed.

## 2. Plans that are stale, and why

| Plan | What is stale | Evidence |
|---|---|---|
| `implemented/2026-11-03-office-orders-and-cards.md` | Status block still says the branch is not pushed | README's own assessment |
| `implemented/2026-11-04-delivery-submission-approval.md` | Status line still reads NOT STARTED | README; slice merged as P1-21 |
| `in-progress/2026-11-05-remaining-implementation.md` | Several items listed as open are done (C1, REP-20, AUTH-08, AUTH-15, AUTH-16, M7); REP-05 describes the wrong screen; the audit that defines its ids is not in the repo | README |
| `in-progress/2026-11-05-frontend-structure.md` | Header still DRAFT FOR REVIEW; screen catalogue carries older status words; F1 to F4 and F8 are unbuilt and have no step-level plan | README |
| `in-progress/2026-11-08-p1-09-offline-rep-app.md` | Written against "NOT STARTED"; the board now says IN PROGRESS with the outbox core merged | board row P1-09 (pull request 103 at 8b80918) |
| `in-progress/2026-11-09-p1-12-security-acceptance-and-restore-drill.md` | Same: "none of it has been run" is no longer true | board row P1-12 (pull request 108 at 7774620) |
| `in-progress/2026-11-24-phase-0-plan.md` | Says "Not committed, not on the board, no log entry yet"; it is committed now | file header |
| `in-progress/2026-11-24-phase-1-closure-plan.md` | Same, plus it was checked against `b3e59a2`; and it records that its per-step tables were never saved, so its section 3 steps rest on summaries | file header |
| `in-progress/2026-11-25-scope-ordering-inventory-billing-rep.md` | Built on `8b85856`, 60 migrations; main now has more, and the vault landed after it | file header |
| `docs/audit-2026-10-31/execution-map.md` | Its rep delivery and custody wording is superseded by the 2026-11-20 rep-scope ruling | cited as superseded by the scope plan itself |

## 3. One contradiction between the board and the tree

`docs/ACTIVITY.md` section 12 still shows **P1-05 NOT STARTED**, but the vault foundation migration `20261121150000` is merged on main (pull request 137) and its encryption route is the open blocker B-63. Either the row is stale or the merge did not count as progress; the row should say which.

## 4. Not stale, and why it matters

- `implemented/hermes.md` — H1 to H15 merged. Kept as the record; nothing to build.
- `will-be-implemented/2026-11-10-khsalon-storefront-plan-c` to `-g` — waiting on B-54 to B-59, which are MJ's unanswered decisions. Blocked, not stale.
- `will-be-implemented/2026-11-06-not-yet-planned.md` — a register, not a plan. It is the right place for everything below that has no step-level plan.

## 5. Way forward

1. **One authority for status.** The board is it; plans quote it (`2026-11-24-phase-0-plan.md` already says so). Every plan whose header states its own status should be read as history, not state.
2. **Stop reading the index as current.** Either re-date `docs/plans/README.md`'s assessment or replace it with a one-line pointer to the board. Cheapest real fix: a single PR that re-dates the section and deletes the per-plan verdicts that are now false, keeping the folder semantics.
3. **Retire, do not delete.** The rep delivery and custody plans describe flows MJ retired on 2026-11-20. Move them to `implemented/` with a one-line superseded note, or add a `retired/` note in the index. Deleting history is against the repo's own habit.
4. **Fix the two numbers that mislead decisions:** the P1-05 board row against the merged vault, and the "awaiting CI" wording on P1-18 to P1-31 where the pull requests merged green. That is C8 of the remaining-implementation plan and it is cheap.
5. **Only four things actually need a new step-level plan** before a field pilot: the rest of P1-09 (offline), the rest of P1-12 (security acceptance and restore drill), the receipt delivery provider (waits on OQ-11), and the vault encryption route (B-63). Everything else in the plan set is verification and retirement, not design.
6. **The real gap is verification, not planning.** No plan in `implemented/` has an independent verification entry. The next useful work is proving P1-18 to P1-31 on a real stack, not writing another plan.

## 6. What this synthesis did not do

It did not re-read all 28 plan files today, and it did not run anything. The per-plan verdicts it quotes from `docs/plans/README.md` are that document's findings from 2026-11-06, reproduced here because they are still the only per-plan assessment in the repository. A true audit needs the 28-plan sweep to complete.

## 7. Plan forward (ordered, 2026-11-26)

Ordered by what unblocks the most for the least risk. A = agent can do it now; M = MJ must decide first.

**Step 1 (A, unblocks everything). Record the baseline and close B-64.** The one red test in the local baseline was a 30 s timeout, now fixed at the cause and merged as PR 158 (`75ec0f1`). Re-run the full suite once on an idle host, write the result into B-64's row, and mark it closed. Until that row moves, every plan that says "no green baseline" stays blocked, and that is most of them. Done when: B-64 reads closed with a pass count and a date.

**Step 2 (A, one docs PR). Make the board the only status authority.** In one pull request: re-date or replace the per-plan assessment in `docs/plans/README.md` with a pointer to `docs/ACTIVITY.md` section 12; correct the two plans whose status blocks contradict their own merges; and add a superseded note to the retired rep delivery and custody plans rather than deleting them. Done when: no plan header claims a status the board contradicts.

**Step 3 (A, one docs PR). Fix the rows that mislead decisions.** P1-05 reads NOT STARTED while the vault foundation is merged and B-63 is open on it; P1-18 to P1-31 read "awaiting CI" where the pull requests merged with green checks. Both are the C8 clean-up the remaining-implementation plan already names. Done when: P1-05 names what merged and what is blocked, and the completed rows say what actually verified them.

**Step 4 (A, the only real engineering left before a pilot). Two gaps, in this order:**
- P1-09 remainder: the outbox exists and is tested but is not wired to any production caller; the rep writes still go direct. That is the difference between "offline app" and "app with offline code in it".
- P1-12 remainder: the acceptance index and runbook merged; the restore drill and its CI rehearsal did not. Gate 1 criteria 1 and 7 hang on it.
Everything else the scope plan calls missing (Excel upload, refunds) is either a decision or a small build, not a phase.

**Step 5 (A, verification not planning). Prove P1-18 to P1-31 on a real stack.** No plan in `implemented/` carries an independent verification entry, so Gate 1 has no evidence behind its largest block of merged work. CI is the only environment on this host with Docker, so the proof is a green full-stack run with the browser suites, not another document. Done when: the coverage matrix rows for those tasks cite a run.

**Step 6 (M, four decisions, then a plan each).** Receipt delivery waits on OQ-11 (provider and sender); the vault encryption route is B-63 (plain-text deviation, pgcrypto, or pgsodium parity); the rep-scope retirement needs a yes so B-49 and B-51 can be closed as moot; and whether the Excel import is by hand or built decides whether P1-02 part d is real work. These four are the whole of Phase 1's remaining design surface.

**Step 7 (M, the long tail).** The 32 decision rows in the blocker review are business answers, not engineering debt. They can be answered in batches; nothing in steps 1 to 5 waits on them.

**What not to do next:** do not start another plan audit, do not write a step-level plan for work already merged, and do not re-plan the phases. The plan set's problem is that it is three weeks behind the tree, not that it is thin.
