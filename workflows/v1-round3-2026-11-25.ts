interface Gate {
  /** Command actually run. */
  cmd: string;
  /** Real exit code, or -1 when it did not complete. */
  exitCode: number;
  /** Last lines of real output. */
  tail: string;
  /** True when the command completed and exited 0. */
  ok: boolean;
}

interface Baseline {
  /** True only when every build-gating command completed and exited 0. */
  green: boolean;
  /** The cheap gates and the split database groups. */
  gates: Gate[];
  /** Files deliberately not run locally, with the reason and where they do run. */
  deferred: string[];
  /** Failures read to file, line and assertion. */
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
  /** What ran, what passed, what remains, in a few lines. */
  summary: string;
}

const WT = ".worktrees/v1-impl-b";
const BR = "work/v1-impl-2026-11-25b";
const PLAN = `${WT}/docs/plans/in-progress/2026-11-25-implementation-plan.md`;
const SCOPE = `${WT}/docs/plans/in-progress/2026-11-25-scope-ordering-inventory-billing-rep.md`;

const RULES = `
Binding rules for every task in this run (AGENTS.md, CLAUDE.md, docs/ACTIVITY.md):
- Work only inside ${WT} on branch ${BR}. Never edit the root checkout, main, or another worktree. Never delete another worktree or branch.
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
`;

phase("Re-check the cheap gates");
const cheap = await agent("gates-cheap").ask<Baseline>(`
Re-run the cheap build gates in ${WT} on ${BR}, exactly as they were run before, and record the real result of each.

${RULES}

Commands, from the repository root:
1. pnpm -C ${WT} agent:preflight
2. pnpm -C ${WT} lint
3. pnpm -C ${WT} typecheck
4. pnpm -C ${WT} -r --if-present test
5. pnpm -C ${WT} activity:check
6. cd ${WT} then node scripts/coverage/check.mjs (the script resolves docs/coverage/matrix.yaml against its cwd, so it must run from the worktree root; running it from the repository root is a known false failure).

Fix nothing. Do not edit any file, do not commit, do not push. Set deferred to an empty list and failures to an empty list for this phase; green=true only when all six exited 0. For each gate give the command, the real exit code and the last lines of output.
`);

if (!cheap.green) {
  return { stopped: "cheap-gates", cheap };
}

phase("Database baseline, split by cost");
const db = await agent("baseline-db-split").ask<Baseline>(`
Establish the database baseline of ${WT}, split by cost so it finishes on this host.

${RULES}

Why it is split: last attempt ran 48 minutes and reached 24 of 66 files, then sat in supabase/tests/log-check-rulings.test.ts, whose 36 cases each clone this 753-commit repository and run a full-history log check. Windows leaves hundreds of clone directories behind (256 stale kiran-* dirs, 11.8 GB in %TEMP%), so that file and the clone-based reverify probes cannot finish here.

Group A, the build gate: every test file under ${WT}/supabase/tests except these nine:
log-check-rulings.test.ts, reverify4-attacks.test.ts, reverify5-attacks.test.ts, reverify6-attacks.test.ts, reverify7-attacks.test.ts, reverify8-attacks.test.ts, reverify9-attacks.test.ts, reverify10-attacks.test.ts, reverify11-attacks.test.ts.
Run them with the repository's own config: pnpm -C ${WT} exec vitest run --config supabase/tests/vitest.config.ts <files or --exclude globs>. Batch the work so each exec call finishes inside the ten-minute call limit: for example six to ten files per call, or one --exclude run split by directory. Read every batch's complete output.
Group A passes only when every file in it ran and no test failed. Do not call a partial batch green.

Group B, deferred to CI: the nine files above. Do not run them here. Record each in deferred with the reason (each case clones the repository; the cleanup fails on this host) and where it does run (the CI job db-tests on Linux, plus activity-log-check). This is a named deferral, not a pass.

If any Group A test fails, read the failure to its file, line and assertion and record it in failures. Fix nothing, edit nothing, commit nothing, push nothing.

green=true only when the cheap gates recorded by the previous phase are true and Group A completed with zero failures. In summary say plainly whether the branch may be built on, and what is still unproven.
`);

if (!db.green) {
  return { stopped: "db-baseline", cheap, db };
}

phase("Ordering: prove the office journey");
const ordering = await agent("impl-orders-office-prove").ask<Impl>(`
Implement slice S4 of the plan, orders-office-prove, in ${WT} on ${BR}.

${RULES}

Read: ${PLAN} section 5, slice S4 (its files, checks and definition of done), the scope at ${SCOPE}, and the five newest docs/log entries about orders, delivery approval and invoices.

The slice's job: prove, at the layers available on this host, that the office can create an order, be refused by the credit gate, require a second pair of eyes on a discount, deliver with the salon's acknowledgement and office approval, and issue a gapless invoice with an immutable snapshot and a PDF. Where a proof exposes a defect, fix the defect in a forward-only migration or the screen, add the regression test, and say in the entry what the defect was.

Budget discipline: you have one working session. Prefer the highest-value proof first (order to invoice to PDF, with the credit and discount refusals). If you run out of room, commit what is proven, mark BLOCKED with the exact remainder, and write the entry honestly. Never mark DONE on a layer you did not run.

Follow the plan's ground rules: security definer for every write, RLS tests as real roles, no test loosened, one TASK entry, one commit. The real-stack browser suite cannot run on this host; say so rather than implying it ran.

Run the slice's own database test files plus pnpm -C ${WT} lint and pnpm -C ${WT} typecheck, and the adjacent suites it touches. Read the complete output. Commit on ${BR}; do not push, do not merge.

Return the slice id, branch, head commit, DONE only when every runnable check passed, the commands with real results and what was not run, the log entry path, and what is left.
`);

phase("Inventory: Excel sheet upload");
const xlsx = await agent("impl-inventory-xlsx").ask<Impl>(`
Implement slice S10 of the plan, inventory-xlsx, in ${WT} on ${BR}.

${RULES}

Read: ${PLAN} section 5, slice S10, the scope at ${SCOPE}, the five newest docs/log entries about the sheet import, and the current page and parser before changing them.

The slice's job: the office uploads an .xlsx sheet, sees a dry-run preview with row numbers and per-row problems, and nothing is written until they apply. Reuse the existing CSV path and the existing RPCs; do not build a second import engine. The parser must be safe with an untrusted file: a size cap, a row cap, no formula evaluation, no macros, clear errors. Replay of the same file must write once (H-08). Keep [Dummy] data rules.

Add unit tests for the parser and a database-level test proving a replayed batch changes nothing. Follow the plan's ground rules: one TASK entry, one commit, no loosened tests.

Budget discipline: if the parser and its tests are done but the screen wiring cannot be finished, commit the working part, mark BLOCKED with the remainder, and say so. Never mark DONE on a layer you did not run.

Run the slice's own tests plus pnpm -C ${WT} lint and pnpm -C ${WT} typecheck. Read the complete output. Commit on ${BR}; do not push, do not merge.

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
const report = await agent("report-round3").ask<Report>(`
Write the round 3 report for MJ at ${WT}/docs/plans/in-progress/2026-11-25-v1-round3-report.md.

Inputs:
- Cheap gates: ${JSON.stringify(cheap)}
- Database baseline: ${JSON.stringify(db)}
- Ordering slice: ${JSON.stringify(ordering)}
- Excel slice: ${JSON.stringify(xlsx)}
- Verification: ${JSON.stringify(verified)}

The report states: what this round did; the cheap gates and the split database baseline with real numbers; the nine clone-based files not run locally and where they do run; each slice's commit and checks; verification verdicts; what was not run; and the remaining slices S5, S6, S7, S8, S9, S11, S12, S13, S14, S15, S16, S17, S18, S19, S20, S21, S22, S23, naming Q1 (revoking the rep delivery, bag and cash writes) and Q3 (staging checks and the hosted auth settings) as the two questions that stop work. Exactly one verdict from PHASE 1 VERIFIED COMPLETE, PARTIALLY COMPLETE, BLOCKED, NOT COMPLETE, with the reason. Do not edit any other file, do not commit, do not push.

Return the path, the verdict, and a short summary.
`);

return {
  worktree: WT,
  branch: BR,
  cheap,
  db,
  ordering,
  xlsx,
  verified,
  report,
};