interface GateOut {
  /** the script run, e.g. "pnpm db:test" */
  gate: string;
  exitCode: number;
  /** decisive output tail, <=1500 chars */
  tail: string;
}

interface BaselinePlan {
  allGreen: boolean;
  gates: GateOut[];
  /** correction of blocker B-64, only when allGreen */
  b64: {
    corrected: boolean;
    commit: string;
  };
  /** <=3 sentences the next agent must know */
  notes: string;
}

interface Slice {
  /** S1..S6, execution order */
  id: string;
  title: string;
  /** B-xx / P1-xx / INV-xx ids this slice implements, comma separated */
  sourceIds: string;
  /** ids of slices this one builds on */
  dependsOn: string[];
  /** expected tables, RPCs, routes, files, tests, <=300 chars */
  scope: string;
  /** 2-5 testable acceptance criteria */
  acceptance: string[];
  /** '' when clear, else the open branch/PR it would collide with */
  conflict: string;
}

interface SlicerPlan {
  /** short sha the branch was created from */
  branchBase: string;
  /** <=6 fully specified slices, execution order */
  slices: Slice[];
  /** remaining work, one line each, in execution order */
  deferred: string[];
  /** one line: Wave E/F excluded per H-22, plus any recorded dependency */
  h22Note: string;
  /** <=3 sentences: coverage, conflicts, what could not be verified */
  notes: string;
}

interface ImplResult {
  sliceId: string;
  /** implemented only when own checks green and committed, else blocked */
  status: string;
  /** short sha, '' when blocked */
  commit: string;
  files: string[];
  /** commands run + results, <=600 chars */
  evidence: string;
  /** the docs/log file written for this slice */
  logEntry: string;
  /** '' if none */
  blockers: string;
  notes: string;
}

interface VerifyResult {
  sliceId: string;
  /** verified | failed | unverifiable */
  verdict: string;
  /** <=600 chars: commands and results */
  evidence: string;
  /** concrete issues, each saying what to change and where; empty only when verified */
  issues: string[];
}

interface BlockerResult {
  logged: boolean;
  logEntry: string;
  blockerRow: string;
  commit: string;
}

interface SliceOutcome {
  sliceId: string;
  title: string;
  /** verified | unverified | blocked | skipped */
  status: string;
  commit: string;
  evidence: string;
  issues: string[];
}

interface FinalGates {
  gates: GateOut[];
  statusLine: string;
  /** git log --oneline -12 output, <=1200 chars */
  logTail: string;
  /** uncommitted file paths */
  dirty: string[];
  notes: string;
}

const IMPL_BRANCH = "feat/impl-pass-2026-11-23";
const SLICE_FILE = "plan/implementation-pass-2026-11-23.md";

phase("Baseline & branch");

const baseline = await agent("baseline-runner").ask<BaselinePlan>(`You are the baseline runner for an implementation pass over the Kiran DMS repository (workspace root C:/Users/moizjmj/K, current branch fix/roles-coverage-salon-refusal). Your job: establish the baseline honestly, and — only if everything is green — correct one stale blocker record. Everything else is read-only.

Run these four gates sequentially from the repository root, and record for each: the exact command, the exit code, and a tail of <=1500 chars of the decisive output:
1. pnpm agent:preflight
2. pnpm typecheck
3. pnpm lint
4. pnpm db:test — the full RLS/invariant suite; it replays every migration on a fresh embedded Postgres and can run past 10 minutes. Your foreground exec ceiling is 10 minutes per call: if a foreground run risks the ceiling, run it detached in the background and watch its log file to completion before reading the exit code. Never shorten the suite, never skip files, never fake a result.

Honesty rules: a gate that cannot run is a failure (record exitCode -1 with the error text), not a pass; quote real output, never summarize from memory; preserve any pre-existing uncommitted work. Do not edit code, do not open .env.local, do not push or merge.

Then, ONLY IF all four exit codes are 0: correct the record of blocker B-64, which was logged earlier today against a faulty orchestrator — its lint and db:test failures were runner-side (an orchestrator timeout above the host's 10-minute exec ceiling, and a flaky process spawn), not repository failures, and a local rerun shows lint green.
a) Append a short 'Correction (2026-11-23)' section to docs/log/2026-11-23-impl-pass-baseline-blocked.md quoting today's real gate results (commands and exit codes).
b) In docs/ACTIVITY.md section 14, change the B-64 row's Status from OPEN to RESOLVED and append to its item text: 'runner-side fault corrected; baseline re-established green, see log entry'.
c) Make ONE coherent commit containing only those two doc changes. Never push, never merge.
If any gate is red, leave B-64 untouched and record the failure honestly.

RETURN: allGreen (boolean), gates (array of {gate, exitCode, tail}), b64 ({corrected, commit} — corrected false when not applicable), notes (<=3 sentences: anything the next agent must know, including pre-existing uncommitted work you preserved).`);
log(`Baseline ${baseline.allGreen ? "green" : "RED"}: ${baseline.gates.map((g) => g.gate + "=" + g.exitCode).join(", ")}; B-64 ${baseline.b64.corrected ? "corrected " + baseline.b64.commit : "left as-is"}`);

if (!baseline.allGreen) {
  const failed = baseline.gates.filter((g) => g.exitCode !== 0).map((g) => g.gate + " exit " + g.exitCode).join(", ");
  const blocker = await agent("blocker-logger").ask<BlockerResult>(`The implementation pass baseline is RED on branch fix/roles-coverage-salon-refusal in the Kiran DMS repository (workspace C:/Users/moizjmj/K). Per docs/ACTIVITY.md section 2 step 6, no implementation is built on a red baseline: your only job is to log the blocker, then stop.

Failed gates: ${failed}.
Gate results (exit codes and decisive output tails):
${JSON.stringify(baseline.gates.filter((g) => g.exitCode !== 0), null, 2)}

Do exactly this, nothing more:
1. Read docs/ACTIVITY.md section 14 and the newest docs/log/ entries to learn the row and entry formats, and the next free B-id (B-64 is taken — use the next free one).
2. Add ONE row to section 14: item = implementation pass blocked at baseline (${failed}); blocks = the whole implementation pass; default agents must use meanwhile = fix the failing check before any new implementation; owner MJ; status OPEN.
3. Write docs/log/2026-11-23-impl-pass-baseline-blocked-2.md following the format of the newest entries: intent, then evidence (the exact commands, exit codes and the decisive output lines quoted above), then status BLOCKED.
4. Make ONE coherent commit containing only those two doc changes. Never push, never merge, never fix application code in this task, never open .env.local.
Return: logged, logEntry (file path), blockerRow (the B-id), commit (short sha).`);
  return {
    pass: "implementation pass 2026-11-23",
    stopped: "baseline red — no implementation started (ACTIVITY section 2 step 6)",
    failedGates: failed,
    baseline,
    blocker,
  };
}

phase("Slice the plan");

const plan = await agent("slicer").ask<SlicerPlan>(`You are the slicer for an implementation pass over the Kiran DMS repository (workspace root C:/Users/moizjmj/K, baseline green: agent:preflight, typecheck, lint and db:test all exit 0).

SETUP FIRST: create and switch to branch ${IMPL_BRANCH} from the current HEAD ('git checkout -b ${IMPL_BRANCH}'; if it already exists, switch to it with 'git checkout ${IMPL_BRANCH}' and verify with 'git branch --show-current'). If you cannot land on that branch, return slices: [] and explain in notes. Record the short sha you branched from as branchBase.

READ, in this order:
1. docs/ACTIVITY.md — hard rules section 5, log protocol section 4, status board section 12, blockers section 14; then the 5 newest entries in docs/log/ for the areas you are about to slice.
2. 'implementation_plan (3).md' — the plan of record. Section 5 Waves A-D are the Phase 1 scope. Waves E and F are Phase 2/3: H-22 forbids scheduling them; if a Phase 1 item truly depends on one Phase 2/3 piece, record the dependency in notes — do not slice the Phase 2/3 feature itself.
3. 'git branch -r' and, if available, 'gh pr list' (tolerate failure; say PR state unknown) — a slice that would collide with an open branch or pull request gets conflict set to that branch/PR name, or is dropped.
4. docs/03-requirements.md is the ID index for requirement IDs; docs/16-project-completion-goal.md is the authoritative business spec.

PRODUCE the full dependency-ordered breakdown of ALL remaining Phase 1 work as slices — each one coherent, one requirement group, finishable in one focused session:
- the first <=6 slices fully specified, ids S1..S6 in execution order, each with: title, sourceIds (B-xx / P1-xx / INV-xx as applicable), dependsOn (slice ids), scope (expected tables, RPCs, routes, files, tests, <=300 chars), acceptance (2-5 testable criteria), conflict ('' when clear);
- everything else, one line each, in deferred, in execution order.

Slice rules: a VERIFIED item in the status board is done — do not re-slice it; an IMPLEMENTED — NOT VERIFIED item becomes a verification-only slice (cheap, schedule early); NOT STARTED / PARTIALLY IMPLEMENTED is build work. Slices must not depend on an unresolved blocker in section 14 — if the remaining top work is all blocker-gated, say so in notes and slice only the unblocked remainder.

WRITE the complete breakdown to ${SLICE_FILE} (create or overwrite that one file; write nothing else), structured so an implementer can execute slice S1 without reading the 45 KB plan: per slice, quote the source requirement text, list the exact tables / RPCs / routes / tests expected, and the acceptance criteria. Also keep ONE log entry in docs/log/ for this planning task (intent, then evidence: what you read, the conflict checks you ran), following the format of the newest entries, and make ONE coherent commit containing only the breakdown and the log entry, on branch ${IMPL_BRANCH}. Never push, never merge, never open .env.local, never touch real data, and do not stage the untracked workflows/ directory.

RETURN the JSON: branchBase (short sha of HEAD when you started), slices (<=6, in order), deferred, h22Note (one line: Wave E/F excluded per H-22, plus any recorded dependency), notes (<=3 sentences: coverage judgement, conflicts found, what you could not verify).`);
log(`Slices: ${plan.slices.length} specified, ${plan.deferred.length} deferred. ${plan.notes}`);

const outcomes: SliceOutcome[] = await hole<SliceOutcome[]>(
  "Review the slice list",
  `Slice list ready on branch ${IMPL_BRANCH} (base ${plan.branchBase}), baseline green, breakdown at ${SLICE_FILE}.

${JSON.stringify(plan.slices, null, 2)}

DEFERRED (${plan.deferred.length}): ${plan.deferred.join(" | ") || "none"}
h22Note: ${plan.h22Note}
notes: ${plan.notes}

The fill body must: run slices strictly sequentially (one implementer at a time — they share one working tree); skip a slice whose conflict column is non-empty or whose dependencies failed; give each slice at most 2 rounds (implement -> independent verify; on failed verify, one repair round with the verifier's issues carried verbatim into the repair ask); keep unverified results labelled unconfirmed, never dropped; and never push or merge.`,
);

phase("Final gate");

const finalGates = await agent("final-gate-runner").ask<FinalGates>(`You are the final gate runner for the implementation pass over Kiran DMS (workspace root C:/Users/moizjmj/K, branch ${IMPL_BRANCH}). The implementation loop has finished; establish the closing evidence honestly, read-only (no edits, no commits, no push).

Run these five gates sequentially from the repository root; record for each the exact command, the exit code, and a tail of <=1500 chars of the decisive output:
1. pnpm typecheck
2. pnpm lint
3. pnpm db:test — full RLS/invariant suite on a fresh embedded Postgres; can run past 10 minutes, so if a foreground run risks your 10-minute exec ceiling, run it detached in the background and watch its log to completion. Never shorten or skip it.
4. pnpm service-role:scan
5. pnpm activity:check

Then capture repository state: 'git status --short --branch' (full output), 'git log --oneline -12', and the list of uncommitted files if any.

Honesty rules: a gate that cannot run is a failure (exitCode -1 with the error text), not a pass; quote real output.

RETURN: gates (array of {gate, exitCode, tail}), statusLine (the branch line of git status), logTail (the git log output, <=1200 chars), dirty (array of uncommitted file paths), notes (<=2 sentences).`);
log(`Final gates: ${finalGates.gates.map((g) => g.gate + "=" + g.exitCode).join(", ")}`);

return {
  pass: "implementation pass 2026-11-23",
  branch: IMPL_BRANCH,
  baseCommit: plan.branchBase,
  baseline,
  slicePlan: {
    file: SLICE_FILE,
    slices: plan.slices,
    deferred: plan.deferred,
    h22Note: plan.h22Note,
    notes: plan.notes,
  },
  outcomes,
  finalGates,
  pushedOrMerged: false,
};