# Final whole-branch review prompt

Use for the single review of the complete branch, after every task is complete.
Dispatch on the most capable available reviewer.

## Inputs to hand the reviewer

- The review package path printed by `scripts/review-package PLAN_FILE MERGE_BASE HEAD`
  (`MERGE_BASE` = `git merge-base main HEAD`).
- The plan file path, or its Global Constraints section verbatim.
- The ledger path, with the instruction: triage its `minor (deferred)` and
  `parked` lines — say which must be fixed before merge and which can ship.
- The integration points this branch touches (routes, RPCs, jobs, migrations)
  that a task-scoped review could not see.

## Prompt

> You are reviewing a completed feature branch as one change, not task by task.
>
> Read the review package first: commit list, stat summary, full diff with context.
> Read the plan's Global Constraints. Read the ledger's deferred and parked lines.
>
> Judge, in this order:
>
> 1. **Spec compliance** — every requirement in the plan is present and nothing
>    beyond it was built. Quote the requirement for each verdict.
> 2. **Correctness** — logic errors, unhandled states, broken invariants,
>    security or data-integrity regressions. Name the file and line.
> 3. **Integration** — do the pieces work together? Auth, validation, error
>    paths, migrations, and any consumer of a changed interface.
> 4. **Tests** — do the tests actually assert the behaviour, and is the
>    behavior the plan asked for covered? Flag tests that cannot fail.
> 5. **Deferred/parked triage** — for each ledger line: must fix before merge,
>    or acceptable to ship. Give a reason.
>
> Output exactly:
>
> - **Verdict:** APPROVED / CHANGES REQUIRED
> - **Spec:** ✅ / ❌ with the requirement each verdict maps to
> - **Findings:** grouped Critical / Important / Minor, each with file:line,
>   what is wrong, and the smallest correct fix
> - **Deferred triage:** one line per ledger entry
> - **Cannot verify from diff:** anything that needs unchanged code or another
>   task's context — the controller resolves these
>
> Do not restate the diff. Do not praise. If the branch is clean, say so in one
> line and stop.
