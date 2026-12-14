# Corrected next-agent handoff — 2026-11-26

**Status:** documentation. Written 2026-11-26 by AutoClaw from a branch based on `origin/main`.
It publishes, corrected, the handoff an earlier session produced in chat only. Where the two
disagree, this file wins; section 4 gives the evidence for each correction.

## 1. What this document is for

The next agent needs one trustworthy starting point. The earlier handoff could not serve as one:
it existed only in a chat window, and several of its statements did not survive re-checking
against this repository. Two of them — the deleted-file attribution and the phantom task id —
would have cost a reader real time on their first day.

Nothing here changes a board status, a rule, a permission or a control. It is a reading packet.

## 2. Where things stand (checked today)

| Item | Value |
|---|---|
| Primary checkout `C:/Users/moizjmj/K`, branch `main` | `2af8d94`, ahead 2 / behind 4, working tree clean |
| `origin/main` | `9f1d3e6` (merge of pull request 161) |
| Open pull requests | none |
| Recently closed | 161, 159, 158, 157 merged; 160 closed without merging |
| Worktree for this document | `C:/Users/moizjmj/K-worktrees/handoff-1126`, branch `docs/handoff-2026-11-26`, base `9f1d3e6` |

The shape of the two local commits matters, because it explains the red checks:

- `dcb59f9` ("commit") adds 50 files and 5,194 lines and deletes nothing. It was committed on an
  old base, `0b4955b`, not on top of `805ba2a`.
- `2af8d94` then merges `805ba2a`, which was the tip of `origin/main` at the time. Relative to
  `dcb59f9` that merge brings 166 commits and changes 284 files (19,699 insertions, 2,065
  deletions).

Local `main` therefore contains `origin/main` up to `805ba2a`, and is missing the four commits
after it (`14f44a4`, `d4f398a`, `6ee5c05`, `9f1d3e6`). One of those four restored the log entry
discussed in 4.1. Do not branch from local `main`, push it or merge it; create a worktree from
`origin/main` and work there.

## 3. What is verified today, and by which command

Run on the Windows host, 2026-11-26, read-only except for the two documentation files on this branch.

| Gate | Command | Result |
|---|---|---|
| Preflight, primary checkout | `pnpm agent:preflight` | exit 1: refuses `main` by design ("switch to an authorized feature branch") |
| Preflight, this worktree | `node scripts/agent-preflight.mjs` | exit 0: "PREFLIGHT OK: governance files and references are in place" |
| Typecheck | `pnpm typecheck` | exit 0: shared, import and web all clean |
| Web unit tests | `pnpm -C apps/web test` | exit 0: 4 files, 39 of 39 |
| Lint | `pnpm lint` | exit 1: 5 errors, 40 warnings — inconclusive, see below |
| Activity log check, primary checkout | `pnpm activity:check` | exit 1: "a log file already merged may not be changed or deleted" |
| Activity log check, this branch | `node scripts/activity-log-check.mjs 9f1d3e6` | exit 0: "1 new log entry, 2 changed files" |

The lint result needs care. The primary checkout has Biome 2.3.15 installed while `pnpm-lock.yaml`
pins 2.6.8, and running the installed binary with `--diagnostic-level=error` on the file the
earlier handoff blamed (`apps/web/app/office/(shell)/settings/page.tsx`) reports nothing: the
unused-suppression diagnostic there is a warning, not one of the five errors. The five are
therefore most likely format differences produced by the older binary, not defects in the code.
Treat the lint state as unknown until `pnpm install` matches the lockfile, or until CI reports on
the branch.

Quoted, not re-run today: the end-to-end suite at 123 of 123 and the database suite at 67 of 67
files (4,911 passed), from `docs/reports/2026-11-26-phase-a-baseline.md`. That report is not in
this branch's history. It was introduced by `dcb59f9` on the primary checkout's local `main`, and
it is absent at `805ba2a` and at `9f1d3e6`. Anyone working from `origin/main` cannot open it, so
those figures are only as good as that document until someone re-runs the suites on the host that
can.

## 4. Three corrections, and two smaller points

### 4.1 The log file was not deleted by the local commit

The earlier handoff said `dcb59f9` "deletes merged log
`docs/log/2026-11-19-claude-p1-09-outbox-wiring.md`" and moved a copy into
`docs/reports/2026-11-26-preserved/`. The second half is true; the first is not.

- `git show --name-status dcb59f9` lists exactly one entry for that path, an addition:
  `A docs/reports/2026-11-26-preserved/docs/log/2026-11-19-claude-p1-09-outbox-wiring.md`.
- The file does not exist at `805ba2a` or at `75ec0f1`; `git cat-file -e` exits 128 for both.
  It was never on this branch's lineage.
- It was added to `origin/main` by `14f44a4` (pull request 161), as
  `git log --diff-filter=A origin/main -- <path>` shows.

`scripts/activity-log-check.mjs` defaults its BASE to `origin/main` and compares it with the
worktree. A file that BASE contains and this branch never contained reads as a deletion, which is
the error the earlier handoff saw. On a branch cut from `origin/main` the error cannot arise, and
this branch shows it: with the base given explicitly, `node scripts/activity-log-check.mjs
9f1d3e6` exits 0 and reports one new log entry and two changed files.

The default invocation carries a second trap. It skips any candidate base equal to HEAD, so on a
fresh worktree with no commits yet `origin/main` is skipped and the script falls back to the local
`main`, which on this machine is the divergent branch. That run happens to pass, but it is
comparing the wrong trees and proves nothing about this one.

The practical consequence: the primary checkout is red for a git-base reason, not because a commit
damaged history. Nothing was lost, and nothing needs restoring.

### 4.2 The repository holds 61 migrations, not "70+"

`supabase/migrations` contains 61 `.sql` files and no subdirectories. The earlier handoff's
comparison of the hosted project ("14 migrations") against "70+ in repo" therefore overstates the
gap. The figure 14 itself came from an earlier session reading the live project; this document
did not re-check it, and nobody should quote it as confirmed until someone with dashboard access
counts again.

### 4.3 `P1-57` does not exist

The earlier handoff cites "the only independent completion assessment (P1-57: PARTIALLY
COMPLETE)". No task id matching `P1-5x` appears anywhere under `docs/`. The status board carries 45
`P1` rows, the highest being `P1-47`, and `P1-14` is the Gate 1 sign-off row. A reader who greps
for `P1-57` finds nothing.

Either name the file that holds that assessment, or drop the claim and cite the board.

### 4.4 Two smaller points

- Pull request 158's merged head was `19598a6`; `82ffc78` is the fix commit inside it. Both are
  real, but only the first is the pull request's head.
- Pull request 160 is also closed, and unmerged. The earlier handoff listed only 149 and 127.

## 5. Work an agent can pick up without a decision

Ordered by integrity value, not by ease. Items 1 to 3 were confirmed against source today; items 4
and 5 rest on the earlier assessment and on `docs/coverage/COVERAGE.md`, and are marked as such.

1. **P1-09, wire the offline outbox.** `startSync` is defined at
   `apps/web/lib/outbox/index.ts:255` and imported by nothing. `/app/outbox` imports `sync` and
   the read, retry and discard helpers, so a rep can drain the queue from that one page, but no
   rep write page imports `submit`. Every rep write therefore depends on a live request. The board
   row already says it: "no page calls submit and startSync is not mounted, so rep writes are
   still online only", and Gate 1 names the offline field test. This is the largest single gap.
   Confirmed.
2. **P1-08.B, write-off maker-checker.** `app.owner_writeoff_receivable` in
   `supabase/migrations/20261122020000_operational_completion.sql` inserts the write-off
   immediately with `approved_by = auth.uid()`; there is no checker and no approval request. The
   framework already carries the kind: `write_off` is in the `approval_kind` enum, and the newest
   `request_approval`, in `20261120020000_writeoff_checker_role.sql` line 29, pins the checker
   role for `write_off` to `manager`. `office_request_writeoff` and `office_post_writeoff` do not
   exist. Confirmed.
3. **P1-08.C, offboarding enforcement.** `app.owner_complete_offboard` refuses only when a handover
   is open or disputed, and when the target is the last active owner. It then closes days and
   territories without checking cash, bag units or an open day, and `owner_set_status` bypasses it.
   Confirmed.
4. **CTL-11 and CTL-15.** Both are `NOT STARTED` in the coverage table, so neither the weekly
   balance confirmations nor the daily owner exception digest exists yet.
5. **Small but real (carried, not re-checked today).** `scripts/e2e-stack-run.mjs` misdetects
   this Windows host as WSL and then fails on `supabase.ps1`; B-38 passes an empty bundle to the
   service-role scan; B-34 and B-35 want re-verification; B-52's source reading still lacks a test.

## 6. What waits on MJ

`docs/reports/2026-11-26-blocker-review.md` groups 32 of the 61 rows in section 14 of
`docs/ACTIVITY.md` as decisions only MJ can make, under six headings: hosted and human-only
(B-03, B-15, B-26, B-47, B-53, B-63); money rules (B-05, B-06, B-08, B-48 to B-51); order and
approval semantics (B-31, B-39, B-45, B-46); rulebook wording (B-27 to B-30); public shop (B-56 to
B-59); business policy (B-04, B-07, B-11, B-14, B-16, B-19, B-22). That review is on this branch;
its grouping and its count are its own work, not re-checked here.

The earlier handoff added three items that the review does not contain: a hosted-baseline rebuild
decision, rotating a token and a staging service-role key said to have been pasted into chat, and
D-CASH-1 to D-CASH-3. None of the three appears in that review or anywhere under `docs/`. If the
credential claim is true it matters more than anything else in this document, so MJ should confirm
it directly rather than rely on a handoff.

None of this is an agent's call, and none of it is cleared by this document.

## 7. Gotchas

- **Activity check and base.** Run it from a branch based on `origin/main` and pass the base
  explicitly: `node scripts/activity-log-check.mjs 9f1d3e6`. From a stale branch it reports phantom
  deletions (section 4.1); from an uncommitted new worktree it silently falls back to the local
  `main` and checks the wrong pair of trees.
- **`pnpm db:test` on this Windows host.** My attempt produced no output within 180 seconds and
  the process tree could not be confirmed terminated. A stale embedded Postgres from an earlier
  session (started 22:25, still alive at 22:55) is the most likely cause of a silent wait: stop it
  before a fresh run. This is consistent with, but does not prove, the stall the earlier handoff
  described.
- **End-to-end on a cold build.** `apps/web/playwright.config.ts` sets a 240 second webServer
  timeout, and the earlier session reported a cold first run hitting it. The baseline document
  records a different first-run failure, a Chromium build mismatch (the cache held 1243, Playwright
  1.65.1 wanted 1255). Install the browser first, then run it warm.
- **Package manager.** pnpm only. No `package-lock.json`, `yarn.lock` or `bun.lock` belongs in
  this repository.
- **The primary checkout's `main`.** See section 2. It is not a base.

## 8. The exact next action, ordered

1. Start from `origin/main`. A worktree for documentation already exists at
   `C:/Users/moizjmj/K-worktrees/handoff-1126`; create a separate one for the code branch.
2. Run preflight there. It exits 0 on a non-main branch; if it does not, stop and log a blocker.
3. Read `docs/ACTIVITY.md` (rules, board, blockers) and the five newest files in `docs/log/`:
   `2026-11-26-function-gates-planted-scan`, `2026-11-26-blocker-review`, `2026-11-26-b-52-closed`,
   `2026-11-25-vault-rpc-restored`, `2026-11-25-vault-reverify2-correction`.
4. Claim P1-09 and write the failing browser journey first. The eight existing outbox specs
   exercise the queue, drain, classification and crypto; the drain spec states in its header that
   it runs in Node with no page. None of them drives a rep write from a screen.
5. Add the entry, run the gates, and record real results.

## 9. What this handoff did not verify

- The hosted project: its migration count, its exposed schemas, its functions. No credential was
  used and nothing hosted was read or written.
- The end-to-end suite, the database suite and the web build on this host. The figures are quoted
  from a report that is not on this branch (section 3).
- The earlier handoff's "roughly fourteen merged slices are self-reported". That is a judgement
  about evidence quality; this document neither repeats nor disputes it per slice.
- The 32-of-61 count in section 6. Taken from the blocker review.
- The end-to-end suite beyond the outbox specs. I read enough to correct the "eight specs are
  Node-only" sentence, not to characterise the rest.
- Whether `P1-57` ever meant something. No trace of it exists under `docs/`.