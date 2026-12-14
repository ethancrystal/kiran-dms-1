interface PlanCopy {
  /** Workspace-relative path of the copied plan inside the new worktree. */
  planPath: string;
  /** Workspace-relative path of the copied scope document inside the new worktree. */
  scopePath: string;
  /** Commit hash of the docs-only commit carrying both files. */
  commit: string;
  /** True only when both files are byte-identical to their sources. */
  copied: boolean;
  /** Hash values, before and after, and any command run. */
  evidence: string;
}

interface Baseline {
  /** True only when every gate ran to completion and exited 0. */
  green: boolean;
  /** One entry per command actually run, with the real exit code. */
  commands: { cmd: string; exitCode: number; tail: string }[];
  /** Failures read to file, line and assertion. Empty when green. */
  failures: string[];
  /** Plain words: may the branch be built on, and why. */
  summary: string;
}

interface Impl {
  /** The slice id this result belongs to. */
  sliceId: string;
  /** Branch the commits are on. */
  branch: string;
  /** Head commit after the slice, full hash. */
  commit: string;
  /** DONE only when every runnable check ran and passed. */
  status: "DONE" | "BLOCKED" | "FAILED";
  /** Commands run, real results, what was not run. */
  evidence: string;
  /** Path of the TASK log entry written for this slice. */
  logEntry: string;
  /** What is left, who must answer, gotchas. */
  notes: string;
}

interface Verify {
  /** The slice id this verdict belongs to. */
  sliceId: string;
  /** VERIFIED only after an attempt to break the control. */
  verdict: "VERIFIED" | "DEFECT" | "BLOCKED";
  /** The exact attempts made and their real outcomes. */
  evidence: string;
  /** Defects found; empty when VERIFIED. */
  defects: { problem: string; evidence: string }[];
  /** Path of the VERIFIED or BLOCKER log entry written. */
  logEntry: string;
}

interface Report {
  /** Workspace-relative path of the final report file. */
  path: string;
  /** Exactly one of PHASE 1 VERIFIED COMPLETE, PARTIALLY COMPLETE, BLOCKED, NOT COMPLETE. */
  verdict: string;
  /** Summary, baseline, results per slice, what remains, in a few lines. */
  summary: string;
}

const WT = ".worktrees/v1-impl-b";
const BR = "work/v1-impl-2026-11-25b";
const OLD_PLAN = ".worktrees/v1-completion/docs/plans/in-progress/2026-11-25-implementation-plan.md";
const ROOT_SCOPE = "docs/plans/in-progress/2026-11-25-scope-ordering-inventory-billing-rep.md";

const RULES = `
Binding rules for every task in this run (AGENTS.md, CLAUDE.md, docs/ACTIVITY.md):
- Work only inside ${WT} on branch ${BR}. Never edit the root checkout, main, or another worktree.
- Never push, merge, open a pull request, or change branch protection. MJ merges each pull request himself.
- Never touch production, staging or any hosted Supabase project. Never read or print a secret.
- Never weaken or skip a control: RLS, MFA, device binding, approvals, audit, append-only, idempotency. A blocked control means a BLOCKER entry, never a workaround (H-16).
- Supplier identity, cost and margin stay in the vault schema. No real salon, supplier or personal data. Products and prices stay [Dummy] (H-01 to H-05).
- Money is integer paisa. Server time is authoritative. Corrections are reversing rows.
- Every new or changed table ships RLS enabled and forced, its policies and its role x table tests in the same change (H-13).
- Every money, stock, stage, credit or approval write goes through a SECURITY DEFINER function with a pinned search_path and a client_id (H-08).
- Never claim a check passed without running it and reading the output. Say what did not run (H-23, H-24).
- One TASK entry per slice in docs/log/ inside the worktree, with commands, real results, the commit and the security checklist.
- Read a file immediately before editing it.
- origin/main is the truth; the root checkout is 137 commits behind it and must not be used as a base.
`;

phase("Prepare a clean branch and copy the plan");
const setup = await world.run("git", ["worktree", "add", "-b", BR, WT, "origin/main"]);
if (setup.exitCode !== 0) {
  return { stopped: "worktree", reason: setup.stderr || setup.stdout };
}

const copied = await agent("setup-copy-plan").ask<PlanCopy>(`
Bring the approved plan into the new worktree ${WT} on branch ${BR}, and nothing else.

${RULES}

Do exactly this:
1. Copy ${OLD_PLAN} to ${WT}/docs/plans/in-progress/2026-11-25-implementation-plan.md.
2. Copy ${ROOT_SCOPE} to ${WT}/docs/plans/in-progress/2026-11-25-scope-ordering-inventory-billing-rep.md.
3. Prove both copies are byte-identical by comparing file hashes before and after.
4. Commit only those two files on ${BR} with the message: docs(plans): the v1 implementation plan and its scope.
5. Do not change a single word in either file. Do not edit code, tests, migrations or the board.
6. Do not push.

Return the two paths, the commit hash, copied=true only when the hashes match, and the hash values as evidence.
`);

phase("Establish a green baseline");
const baseline = await agent("baseline-green").ask<Baseline>(`
Establish the real baseline of ${WT} on branch ${BR}. Nothing may be built on a red or unknown baseline (ACTIVITY section 2 step 6; B-64 is open).

Read the plan's section 2 and section 4 first: ${WT}/docs/plans/in-progress/2026-11-25-implementation-plan.md.

Run, from the repository root, in this order, and record each real exit code:
1. pnpm -C ${WT} install --frozen-lockfile
2. pnpm -C ${WT} agent:preflight
3. pnpm -C ${WT} lint
4. pnpm -C ${WT} typecheck
5. pnpm -C ${WT} -r --if-present test
6. pnpm -C ${WT} activity:check
7. node ${WT}/scripts/coverage/check.mjs if that file exists
8. The database suite: pnpm -C ${WT} db:test.

The database suite can exceed the exec call limit on this host. Run it in the background with its output written to a log file inside ${WT}, then read that log until it ends or 45 minutes pass. If it has not finished by then, record the partial counts and say plainly that it did not complete; do not call it green. Never infer a verdict from an exit code alone, and never report a run you did not read to the end.

Fix nothing. If a gate is red, read the failure to its file, line and assertion. Do not edit any file, do not commit, do not push.

green=true only when every gate ran to completion and exited 0. Return each command with its real exit code and the last lines of output, the failures with file and line, and a plain summary of whether the branch may be built on.
`);

if (!baseline.green) {
  return { stopped: "baseline", copied, baseline };
}

phase("Ordering: prove the office journey");
const ordering = await agent("impl-orders-office-prove").ask<Impl>(`
Implement slice S4 of the plan, orders-office-prove, in ${WT} on ${BR}.

${RULES}

Read: ${copied.planPath} section 5, slice S4 (its files, checks and definition of done), the scope at ${copied.scopePath}, and the five newest docs/log entries about orders, delivery approval and invoices.

The slice's job: prove, at the layers available on this host, that the office can create an order, be refused by the credit gate, require a second pair of eyes on a discount, deliver with the salon's acknowledgement and office approval, and issue a gapless invoice with an immutable snapshot and a PDF. Where a proof exposes a defect, fix the defect in a forward-only migration or the screen, add the regression test, and say in the entry what the defect was.

Follow the plan's ground rules: security definer for every write, RLS tests as real roles, no test loosened, one TASK entry, one commit. If the real-stack suite cannot run on this host, run the database and unit layers and say exactly which layer was not run and why; do not call that VERIFIED.

Run every command in the slice's checks list plus pnpm -C ${WT} lint and pnpm -C ${WT} typecheck. Read the complete output. Commit on ${BR}; do not push, do not merge.

Return the slice id, branch, head commit, DONE only when every runnable check passed, the commands with real results and what was not run, the log entry path, and what is left.
`);

phase("Inventory: Excel sheet upload");
const xlsx = await agent("impl-inventory-xlsx").ask<Impl>(`
Implement slice S10 of the plan, inventory-xlsx, in ${WT} on ${BR}.

${RULES}

Read: ${copied.planPath} section 5, slice S10, the scope at ${copied.scopePath}, the five newest docs/log entries about the sheet import, and the current page and parser before changing them.

The slice's job: the office uploads an .xlsx sheet, sees a dry-run preview with row numbers and per-row problems, and nothing is written until they apply. Reuse the existing CSV path and the existing RPCs; do not build a second import engine. The parser must be safe with an untrusted file: a size cap, a row cap, no formula evaluation, no macros, clear errors. Replay of the same file must write once (H-08). Keep [Dummy] data rules.

Add unit tests for the parser and a database-level test proving a replayed batch changes nothing. Follow the plan's ground rules: one TASK entry, one commit, no loosened tests.

Run every command in the slice's checks list plus pnpm -C ${WT} lint and pnpm -C ${WT} typecheck. Read the complete output. Commit on ${BR}; do not push, do not merge.

Return the slice id, branch, head commit, DONE only when every runnable check passed, the commands with real results and what was not run, the log entry path, and what is left.
`);

phase("Independent verification");
const built = [ordering, xlsx];
const verified = (
  await Promise.all(
    built
      .filter((r) => r.status === "DONE")
      .map(async (r) => {
        try {
          return await agent(`verify-${r.sliceId}`).ask<Verify>(`
Independently verify slice ${r.sliceId} of Kiran DMS. You did not build it. Break it, do not repeat the builder's summary.

${RULES}

Builder result:
${JSON.stringify(r, null, 2)}

Work read-only: run commands, read the diff with git -C ${WT} show ${r.commit}, read the tests. Edit nothing except the log entry you write under ${WT}/docs/log/.

Attempt, as real signed-in roles rather than the database owner:
1. A write the slice should refuse: wrong role, wrong territory, wrong salon, AAL1 where AAL2 is required.
2. A replay of the same mutation, proving one effect.
3. Bad input and a missing reference, including a hostile sheet for the import.
4. Reading another salon's or another territory's data.
5. A weakened control in the diff: a skipped or loosened test, a direct table write, a control disabled temporarily.

Run the slice's own checks and the adjacent suites; read every failure to its file and line.

VERIFIED only after those attempts were actually made and refused, with the commands and outputs shown. Otherwise DEFECT with evidence, or BLOCKED when the facts cannot be established. Write the matching log entry and return its path.
`);
        } catch (error) {
          return {
            sliceId: r.sliceId,
            verdict: "BLOCKED" as const,
            evidence: `The verification ask did not complete: ${String(error)}`,
            defects: [],
            logEntry: "",
          };
        }
      }),
  )
).flat();

phase("Write the round report");
const report = await agent("report-round2").ask<Report>(`
Write the second-round report for MJ at ${WT}/docs/plans/in-progress/2026-11-25-v1-round2-report.md.

Inputs:
- Worktree creation exit code: ${setup.exitCode}
- Copied plan: ${JSON.stringify(copied)}
- Baseline: ${JSON.stringify(baseline)}
- Ordering slice: ${JSON.stringify(ordering)}
- Excel slice: ${JSON.stringify(xlsx)}
- Verification: ${JSON.stringify(verified)}

The report states: what this round did; the baseline commands and real numbers; each slice's commit and checks; verification verdicts; what was not run; and the remaining slices S5, S6, S7, S8, S9, S11, S12, S13, S14, S15, S16, S17, S18, S19, S20, S21, S22, S23, naming Q1 (revoking the rep delivery, bag and cash writes) and Q3 (staging checks and the hosted auth settings) as the two questions that stop work. Exactly one verdict from PHASE 1 VERIFIED COMPLETE, PARTIALLY COMPLETE, BLOCKED, NOT COMPLETE, with the reason. Do not edit any other file, do not commit, do not push.

Return the path, the verdict, and a short summary.
`);

return {
  worktree: WT,
  branch: BR,
  copied,
  baseline,
  ordering,
  xlsx,
  verified,
  report,
};