interface TreeState {
  /** Branch checked out in the worktree. */
  branch: string;
  /** Full head commit hash. */
  head: string;
  /** Tracked files with uncommitted changes; empty when clean. */
  dirty: string[];
  /** Untracked paths, for the record. */
  untracked: string[];
  /** True only when the branch and head are the expected ones. */
  expected: boolean;
  evidence: string;
}

interface FullBaseline {
  /** True only when the whole database suite ran to the end and no test failed. */
  green: boolean;
  /** True only when the run reached its summary line rather than being cut short. */
  completed: boolean;
  /** Wall-clock minutes the suite took. */
  minutes: number;
  /** File and test counts from the summary. */
  files: number;
  tests: number;
  failed: number;
  /** The summary lines verbatim. */
  tail: string;
  /** Failures read to file, line and assertion. */
  failures: string[];
  summary: string;
}

interface BaselineReport {
  /** Workspace-relative path of the report written. */
  path: string;
  /** One line verdict: B-64 closed or still open. */
  verdict: string;
  summary: string;
}

const WT = ".worktrees/v1-impl-b";
const BR = "work/v1-impl-2026-11-25b";
const EXPECTED_HEAD = "c95bb0e";

const RULES = `
Binding rules (AGENTS.md, CLAUDE.md, docs/ACTIVITY.md):
- Work only inside ${WT} on branch ${BR}. Never edit the root checkout, main, or another worktree.
- Never push, merge, open a pull request, or change branch protection.
- Never touch production, staging or any hosted Supabase project. Never read or print a secret.
- Never weaken or skip a control (H-16).
- Never claim a check passed without running it and reading the output (H-23, H-24).
- Do not delete anything outside ${WT}, and do not delete another worktree, branch or log.
`;

phase("Confirm the tree before the run");
const tree = await agent("tree-check").ask<TreeState>(`
Confirm the state of ${WT} before a full database baseline.

${RULES}

Run: git -C ${WT} rev-parse --abbrev-ref HEAD ; git -C ${WT} rev-parse HEAD ; git -C ${WT} status --porcelain.

Expected: branch ${BR}, head starting ${EXPECTED_HEAD}. There is one known untracked file, .probe.cjs, left by an earlier baseline attempt; record it and leave it alone.

expected=true only when the branch matches and the head starts with ${EXPECTED_HEAD}. Do not change anything. Return the branch, head, dirty paths, untracked paths, expected, and the commands with their output.
`);

if (!tree.expected) {
  return { stopped: "tree", tree };
}

phase("Run the whole database suite, unsplit");
const baseline = await agent("baseline-full").ask<FullBaseline>(`
Run the COMPLETE database suite in ${WT}, with no file excluded and no group deferred. MJ has ruled that the database baseline must not be split.

${RULES}

Start it detached so it outlives one exec call, with its own temporary directory so the clone debris stays inside the worktree:
1. Create ${WT}/.tmp-dbtest and use it as TEMP and TMP for the child process only.
2. Start pnpm -C ${WT} db:test with stdout and stderr redirected to ${WT}/.full-dbtest.log, detached, and save the process id to ${WT}/.full-dbtest.pid.
3. Poll about every five minutes: sleep, then read the LAST 40 lines of the log and check whether the process is alive. Do not read the whole log on every poll.
4. Stop when the log shows vitest's final summary (a line with Test Files and a line with Tests, or a Duration line) or the process exits, or six hours have passed.

A known slowness, not a reason to skip: supabase/tests/log-check-rulings.test.ts and the reverify4 to reverify11 probes each clone the repository per case, and this Windows host takes minutes per clone. That is exactly why the run is long. Do not exclude them, do not raise their timeout, do not mark them skipped, and do not edit any test.

When it ends, read the summary lines and, for any failure, the file, line and assertion. completed=true only when vitest's final summary was actually printed. green=true only when completed and failed=0. minutes is the wall-clock duration.

Do not edit, commit or push. Do not delete the log or the temporary directory; report their paths.
`);

if (!baseline.green) {
  return { stopped: "baseline", tree, baseline };
}

phase("Record the baseline");
const report = await agent("baseline-report").ask<BaselineReport>(`
Write the baseline record for MJ at ${WT}/docs/plans/in-progress/2026-11-25-baseline-record.md.

${RULES}

Inputs:
- Tree: ${JSON.stringify(tree)}
- Full database suite: ${JSON.stringify(baseline)}

State: the branch and head; the exact command; wall-clock minutes; file and test counts; the failure count; the summary lines verbatim; the log path; and what this means for B-64 (closed only if the whole suite ran and no test failed; otherwise still open, with the failing test named). Say plainly whether the branch may now be built on.

Do not edit any other file, do not commit, do not push. Return the path, the verdict line and a short summary.
`);

return { tree, baseline, report };