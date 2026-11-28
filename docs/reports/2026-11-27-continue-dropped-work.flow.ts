interface RunSummary {
  dir: string;
  topic: string;
  state: "completed" | "partial" | "unclear";
  completed: string;
  dropped: string[];
  artifacts: string[];
}
interface BatchResult {
  file: string;
  runs: RunSummary[];
}
interface Thread {
  id: string;
  title: string;
  evidence: string;
  resume: string;
  risk: string;
  stillRelevant: boolean;
  priority: number;
}
interface Synthesis {
  file: string;
  threads: Thread[];
  notes: string;
}
interface ExecResult {
  threadId: string;
  done: boolean;
  summary: string;
  changedFiles: string[];
  blockers: string;
}
interface ReviewResult {
  threadId: string;
  verified: boolean;
  problems: string[];
}

log("Surveying the .zwork/runs transcript archive...");
phase("1. Survey run transcripts");
const transcripts = await files.glob(".zwork/runs/*/*.md");
const dirMap = new Map<string, string[]>();
for (const t of transcripts) {
  const seg = t.split("/");
  if (seg.length < 3) continue;
  const dir = seg[seg.length - 2];
  const arr = dirMap.get(dir) ?? [];
  arr.push(t);
  dirMap.set(dir, arr);
}
const runDirs = [...dirMap.keys()].sort();
log("Found " + runDirs.length + " past runs holding " + transcripts.length + " subagent transcripts.");

const batches: string[][] = [];
for (let i = 0; i < runDirs.length; i++) {
  const b = i % 5;
  const arr = batches[b] ?? [];
  arr.push(runDirs[i]);
  batches[b] = arr;
}

const surveyorBrief = (dirs: string[], idx: number): string => `You are surveying the transcript archive of previous AutoClaw workflow runs in the Kiran-dms workspace (C:\\Users\\moizjmj\\K, a Kiran DMS field-sales PWA repo). Each transcript file under .zwork/runs/<runId>/ holds the final reply of one subagent from a past run. Goal: reconstruct what each past run was trying to do and what it left unfinished.

Your batch (run dirs and their transcript files):
${dirs.map((d) => "- " + d + " -> " + (dirMap.get(d) ?? []).join(", ")).join("\n")}

For every transcript file in your batch: read it (use your read tool with offset/limit for long files; skim if huge — you need the task and the outcome, not every line). If a transcript references workspace files (plans, reports, worktrees, branches), you may open one or two briefly to confirm what exists, but keep it cheap.

Then write ONE summary file at .zwork/synthesis-2026-11-27/batch-${idx}.md with a section per run dir: topic, state (completed / partial / unclear), what was completed, what was dropped or left unfinished (concrete: file paths, branch or worktree names, doc/feature IDs), and artifacts produced. That batch file is your ONLY write — do not edit anything else in the workspace.

Return BatchResult: file = the batch file path exactly as written; runs = one RunSummary per run dir in your batch (dir = run id; completed, dropped and artifacts = short concrete strings, empty arrays when nothing applies).`;

const batchResults = (await Promise.all(batches.map(async (dirs, idx) => {
  try {
    return await agent("survey-" + idx).ask<BatchResult>(surveyorBrief(dirs, idx));
  } catch {
    return null;
  }
}))).filter((r): r is BatchResult => r !== null);

log("Survey done: " + batchResults.length + "/5 batch summaries written.");

phase("2. Synthesize dropped work");
const batchFiles = batchResults.map((b) => b.file).join(", ");
const synthesis = await agent("synthesizer").ask<Synthesis>(`Several batches of past AutoClaw run transcripts in the Kiran-dms workspace (C:\\Users\\moizjmj\\K, Kiran DMS field-sales PWA repo) have been surveyed. Batch summaries to read:
${batchFiles}

Current repo state (verified by the orchestrator just before this run): branch fix/outbox-tried-assertion; modified and uncommitted: apps/web/lib/outbox/types.ts; untracked: docs/plans/will-be-implemented/2026-11-27-khsalon-storefront-plan-a.md and docs/reports/2026-11-27-{billing,crosscut,inventory,orders,payments,visits}-map.md. Newest commits end at 5b58f1f "playwright".

Read every batch summary file. Open individual run transcripts under .zwork/runs/ or workspace artifacts when you need to resolve a conflict or fill a gap. You may also read docs/ACTIVITY.md, recent docs/log/ entries and docs/plans/ to check whether a dropped thread was later finished by someone else, and whether a thread conflicts with the project's Phase 1 scope or hard rules.

You may write exactly ONE file: .zwork/synthesis-2026-11-27/synthesis.md holding the full synthesis with per-thread evidence. Edit or create nothing else.

Deliverable: the DISTINCT threads of work that previous agents started but dropped. Merge runs that belong to the same effort. For each thread give: id (short slug), title, evidence (which runs/artifacts show it), resume (what continuing it concretely involves: files, areas, commands), risk (overlap with other threads, conflict with the current uncommitted outbox/types.ts edit, out-of-Phase-1 scope per docs/ACTIVITY.md, worktree or branch that must be reused), stillRelevant (does the current repo state already cover it — e.g. the uncommitted apps/web/lib/outbox/types.ts edit may itself BE one thread), priority 1 (do first) to 3.

Return Synthesis: file = the synthesis file path exactly as written; threads = the full list; notes = anything that affects execution (preflight state, worktrees to reuse, threads that must NOT be resumed and why).`);

log("Synthesis complete: " + synthesis.threads.length + " dropped threads identified. Full report: " + synthesis.file);

phase("3. Continue dropped changes");
return await hole<ExecResult[]>("Decide which dropped threads to continue", "Synthesis file: " + synthesis.file + "\nThreads: " + JSON.stringify(synthesis.threads) + "\nNotes: " + synthesis.notes + "\nDecide which threads to resume, with what exact scope and in which order, then fill this hole with the executor + reviewer fan-out (executors sequential, one reviewer each).", async () => {
  const chosenIds = ["outbox-remaining-writes", "minscope-ci-repair", "api-route-aal2-hardening", "storefront-decisions-docs", "b64-baseline-blocker-row"];
  const chosen = synthesis.threads.filter((t) => chosenIds.includes(t.id));
  log("Resuming " + chosen.length + " threads in order: " + chosenIds.join(", "));
  log("Deferred, with reasons: b31c-window (rides thread 1's RPC cycle — recorded as dependency), p1-08-control-layer / e2e-role-fixture-harness / salon-persona-rls-tests (large new feature/test-infra slices, need their own run), packages-shared-typed-rpc (already covered by repo), reminder-scheduler (MJ-blocked on B-61), gemini-port (REJECT verdict — never revive).");

  const protocol = `You are resuming one dropped thread of work in the Kiran DMS repo (workspace C:\\Users\\moizjmj\\K). Follow the repo's mandatory build protocol exactly:
  1. BEFORE planning or editing: read docs/ACTIVITY.md (hard rules H-01..H-27, status board, blockers) and the 5 newest docs/log/ entries for your task's area.
  2. Run pnpm agent:preflight in your worktree before implementation. A failed preflight is a STOP condition: return done:false with the failure in blockers. Do not bypass it.
  3. Never touch production, secrets, real supplier data or real personal data. Never weaken a security control (RLS, MFA, approvals, audit, append-only). Phase 1 scope only (H-22) — record dependencies for anything else, do not build it.
  4. Do NOT work on main. NEVER merge any pull request (MJ-only per ACTIVITY section 10), never force-push, never rebase or reset other people's branches. Push only to your assigned branch.
  5. Preserve all pre-existing changes; stage files explicitly, never the whole tree; one coherent commit per slice.
  6. Write exactly one docs/log/ entry for your task with real evidence (exact commands, results, commit SHA) and a **Self-verification:** line stating what you verified yourself; then run pnpm activity:check.
  7. Use the status words exactly (NOT STARTED / PARTIALLY IMPLEMENTED / IMPLEMENTED — NOT VERIFIED / VERIFIED / BLOCKED / DEFERRED — FUTURE PHASE); say plainly what you did NOT run.
  The primary checkout C:\\Users\\moizjmj\\K is READ-ONLY for you (its uncommitted changes belong to the user). Work only inside your assigned worktree.
  Return ExecResult: threadId (as given), done (true ONLY if the thread's resume goal is met end to end with its checks actually green), summary (what you did, evidence, commit SHA(s), branch/worktree), changedFiles, blockers (empty string if none).

  THREAD TO RESUME (synthesis record, includes evidence and known risks):
  `;

  const extra: Record<string, string> = {
    "outbox-remaining-writes": `SCOPE & ENVIRONMENT:
  - Create a FRESH worktree off origin/main (6ddf119 or newer), e.g. git worktree add K-worktrees/p1-09-remaining origin/main -b fix/p1-09-outbox-remaining-writes. Do NOT merge origin/main into the primary checkout's branch.
  - The primary checkout has an UNCOMMITTED edit to apps/web/lib/outbox/types.ts (allowlist change: drops retired rep_submit_delivery/rep_attach_signature, adds rep_park_salon/rep_reorder_route/rep_add_stop). Read that file in C:\\Users\\moizjmj\\K (read-only) and reproduce the same allowlist change in your worktree as your first commit.
  - Implement: builders in apps/web/lib/outbox/actions.ts for the three new functions; switch the callers (rep-day.tsx check-in/out, route/page.tsx, rep-day.tsx route handlers, salons/[id]/page.tsx park, cards/page.tsx cancel) from direct rpc() to outbox submit. Decide and DOCUMENT the client-id strategy for the three functions whose RPC signature takes no client id (must stay replay-safe — check the migration signatures first). If rep_record_payment/rep_record_count allowlist entries are truly dead per the P1-47 ruling, prune them in the same edit.
  - Scope guard: WIRING ONLY. Do NOT implement the B-31c 1-hour validity window in this slice — record it as a dependency/follow-up in your log entry instead.
  - Checks: pnpm lint, pnpm typecheck, targeted outbox unit specs. Push your branch. No PR, no merge.`,
    "minscope-ci-repair": `SCOPE & ENVIRONMENT:
  - Use the EXISTING worktrees: K-worktrees/minscope (PR #164), minscope-m5 (PR #165), minscope-m6 (PR #166).
  - Repair CI ONLY — do not redesign M1-M3 business semantics. The MJ open questions (issuance action vs click, reversal > Rs 10,000, cash below zero, N days, source warehouse, commission stamping move) stay OPEN; they are recorded in scratch/minscope-*.md and docs/decisions/2026-11-27-mj-decision-sheet.md — do not answer them in code.
  - Failing gates: #164 'migrations + RLS matrix' and 'lint + format'; #165 'migrations + RLS matrix', 'typecheck + service-role scan', 'lint + format', 'office browser tests' (known suspect: a Journey-4 page-wide .last() locator picking the older pending device row — fix the locator, never the behavior); #166 'activity-log-check' (likely a docs/log entry format issue).
  - For each PR: fix the named gate(s), run pnpm activity:check + targeted pnpm db:test -- -t <name> + pnpm lint + pnpm typecheck IN THAT WORKTREE, commit, and push to the SAME PR branch.
  - The untracked docs/reports/2026-11-27-*-map.md duplicates live in the PRIMARY checkout — do NOT touch them; note the duplication in your log entry as a cleanup follow-up.`,
    "api-route-aal2-hardening": `SCOPE & ENVIRONMENT:
  - Create a FRESH worktree off origin/main, new branch fix/api-route-aal2-hardening.
  - Fix: /api/cron/reminders and /api/import/parse must require AAL2 via the already-exported assurance() from apps/web/lib/supabase/server.ts; the reminders route must also refuse a suspended owner; failures return 403 (not 500). Pure hardening — additive only, weaken nothing (H-15/H-16).
  - Tests: supabase tests for owner-at-AAL1 -> 42501 on app.owner_due_reminders / app.owner_record_due_reminders; add the named e2e-stack specs CR-04/CR-07/IM-04 but do NOT claim them as run — e2e-stack is CI-only (no Docker on this host); say so plainly in the log entry.
  - Checks: pnpm typecheck, pnpm lint, targeted vitest. Commit, push the branch. Log entry + pnpm activity:check.`,
    "storefront-decisions-docs": `SCOPE & ENVIRONMENT:
  - DOCS-ONLY. The plan exists as an UNTRACKED file in the primary checkout: docs/plans/will-be-implemented/2026-11-27-khsalon-storefront-plan-a.md. Read it there (read-only) and copy its content verbatim.
  - Carrier decision (pick exactly ONE, never both): (a) if branch claude/storefront-decisions exists locally or on origin (git branch -a, git ls-remote), restore the plan file on that branch in a worktree, commit, push, and report it as the carrier; (b) otherwise commit the plan file into the current preserve branch fix/outbox-tried-assertion (PR #167) from a WORKTREE of that branch (create the worktree from the primary checkout's HEAD; never run git add inside the primary checkout itself).
  - Then: pnpm activity:check + pnpm agent:preflight (the plan file's own done-criteria), and the log entry. No code, no schema, no shop pages (P1-35/36/37 wait on MJ's B-56-B-59).`,
    "b64-baseline-blocker-row": `SCOPE & ENVIRONMENT:
  - Docs/log only, trivial. B-64 (logged in commit 8cf4782 on fix/roles-coverage-salon-refusal) claimed a red baseline, but .zwork/baseline/* logs record lint 0 / typecheck 0 / db:test 0 / 20/20 green, and PR #167 (this branch) has all CI checks green.
  - Verify quickly (gh pr view 167 --json statusCheckRollup, or pnpm lint in a scratch worktree off origin/main if needed). Deliverable: ONE docs/log/ entry recording B-64 as assessed stale/environmental, with the evidence. Do NOT add an ACTIVITY blocker row unless you reproduce a real red baseline. Run pnpm activity:check. No code changes; do not resurrect the old branch.`,
  };

  const results: ExecResult[] = [];
  for (const t of chosen) {
    const brief = protocol + JSON.stringify(t, null, 2) + "\n\n" + (extra[t.id] ?? "");
    let exec: ExecResult;
    try {
      exec = await agent("exec-" + t.id).ask<ExecResult>(brief);
    } catch (err) {
      exec = { threadId: t.id, done: false, summary: "", changedFiles: [], blockers: "executor ask failed: " + String(err) };
    }
    let verdict: string;
    try {
      const rev = await agent("rev-" + t.id).ask<ReviewResult>(`You are an INDEPENDENT reviewer for one resumed thread in the Kiran DMS repo (workspace C:\\Users\\moizjmj\\K). Do not trust the executor's claims — reproduce what you can.

  Thread: ${t.title}
  Executor claims: done=${exec.done}; summary=${exec.summary}; changedFiles=${JSON.stringify(exec.changedFiles)}; blockers=${exec.blockers}

  Verify independently (run read-only commands — git status/log/diff in the relevant worktree, pnpm typecheck, pnpm lint, pnpm activity:check, targeted tests — but edit NOTHING anywhere):
  1. The claimed changes exist and actually serve the thread's resume goal (inspect the real diff against the stated base branch).
  2. Checks pass where claimed — re-run the cheap ones yourself (typecheck / lint / activity:check; targeted tests if runtime allows).
  3. Protocol compliance: a docs/log/ entry exists for the task with real evidence and a **Self-verification:** line; no production/secrets/real data touched; no security control weakened (inspect the diff for RLS/policy/approval/audit changes); scope not exceeded (Phase 1 only, no redesign beyond the thread); no PR was merged; main untouched.
  4. The primary checkout C:\\Users\\moizjmj\\K working tree was not modified (compare against its known dirty state: modified apps/web/lib/outbox/types.ts + untracked 2026-11-27 plan/map docs — nothing more).
  Return ReviewResult: threadId (as given), verified (true ONLY if you independently confirmed), problems (concrete, each with evidence; empty array if none).`);
      verdict = "REVIEW: " + (rev.verified ? "VERIFIED" : "NOT VERIFIED") + (rev.problems.length ? " — problems: " + rev.problems.join(" | ") : " — no problems found.");
    } catch (err) {
      verdict = "REVIEW: reviewer ask failed: " + String(err);
    }
    results.push({ threadId: t.id, done: exec.done, summary: exec.summary + "\n" + verdict, changedFiles: exec.changedFiles, blockers: exec.blockers });
    log("Thread " + t.id + ": done=" + exec.done + "; " + verdict);
  }
  return results;
});