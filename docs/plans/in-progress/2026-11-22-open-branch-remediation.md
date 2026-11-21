---
goal: Remediate the open branch set: make PR 136 green (C0a), land the docs carriers, deduplicate the alignment-plan copies, sequence the Railway change last, and hold the vault slice on B-63
version: 1.1
date_created: 2026-11-22
last_updated: 2026-11-22
owner: AutoClaw (project K) for MJ
status: 'In progress'
tags: [process, chore, bug, release-coordination]
---

# Introduction

![Status: In progress](https://img.shields.io/badge/status-In_progress-yellow)

This plan turns the 2026-11-22 branch review and the preservation record `docs/log/2026-11-22-role-isolation-preservation.md` (PR 138 branch) into an executable work order for the eight open agent pull requests against `main` at `0dad9f7`. It has one gating fix (PR 136's remaining red office-browser job), two docs carriers to land (#134, #138), one duplicate carrier to dispose of (#132), one deploy change to sequence last (#131), one test gap to close (#133), and one slice that stays on hold until MJ answers B-63 (#137). Every task names its exact file, branch, worktree, command and completion evidence. Nothing here merges without MJ's per-PR approval in chat.

## 1. Requirements & Constraints

- **REQ-001**: A pull request merges only after MJ says so in chat for that exact pull request, with every required check green on the exact head commit, using a merge commit pinned to that head; never squash, rebase or force (ACTIVITY section 10).
- **REQ-002**: All work happens in the registered worktrees on their existing branches; the primary worktree `C:/Users/moizjmj/K` stays on `fix/roles-coverage-salon-refusal` and receives no commits from this plan.
- **REQ-003**: Every task records real evidence (exact command, real result, commit SHA, run id) in its TASK log entry (H-23, H-24); anything not run is named with its reason.
- **SEC-001**: No secrets or real personal/supplier data in any diff (H-02, H-03, H-20); no production or hosted-database action without MJ's approval recorded in a DECISION entry (H-19).
- **CON-001**: No Docker on this host; the e2e-stack and docker-image jobs run in CI only. Never claim a local stack result.
- **CON-002**: One coherent commit series per slice; conflicts resolve through merge commits of `origin/main`, never by rewriting pushed history.
- **GUD-001**: Plan placement follows `docs/plans/README.md`. The committed copy travels on the docs carrier (PR 138) at `docs/plans/in-progress/2026-11-22-open-branch-remediation.md`, because the Phase 1 slice (PR 136) is limited by its C0a work order to the spec file, its entry and its board row. Log format per ACTIVITY section 4.
- **PAT-001**: Journeys assert only state that exists; every `order_status` literal in a spec must be one of the six enum values defined at `supabase/migrations/20261028090000_orders.sql:20` (`draft`, `confirmed`, `partially_delivered`, `delivered`, `closed`, `cancelled`).

## 2. Implementation Steps

### Implementation Phase 1 — C0a completion on PR 136

- GOAL-001: Make the office-browser job green on the head of `fix/e2e-stack-discount-journey` (PR 136, worktree `.worktrees/c0a`), so the required checks of every main-based PR can pass once they take `origin/main`.

**Completion criteria:** the check run "office browser tests" reports `success` on the pushed head with 53/53 tests, and the run id is recorded in the entry's continuation.

| Task     | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Completed | Date       |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-001 | In `.worktrees/c0a`, read `apps/web/e2e-stack/roles-coverage.spec.ts` journey 3 (from line 415) and confirm the invalid query, the imagined `sales_invoice` persistence, and the imagined salon refusal regex                                                                                                                                                                                                                                                                            | ✅        | 2026-11-22 |
| TASK-002 | Repair journey 3 against the real behaviour: the query becomes `status in ('confirmed','partially_delivered')` — the save guard's own statuses, because `office_save_invoice_draft` refuses a draft order (`20261105220000_invoice_composer_signature.sql:627-629`); the persistence evidence moves to the order's latest `public.invoice_draft_version` row (the save appends that table, not `sales_invoice`); the salon leg asserts the page's real refusal wording, "This invoice does not exist, or it is not yours.", on a real other-salon invoice id | ✅        | 2026-11-22 |
| TASK-003 | Sweep the three e2e-stack specs for further invalid status literals (`rg -n "status (in \|=) \(?" -g "*.spec.ts" .worktrees/c0a/apps/web/e2e-stack`); the sweep found none — the other hits read `auth.factor.status` and `user_profile.status`                                                                                                                                                                                                                                          | ✅        | 2026-11-22 |
| TASK-004 | `pnpm exec biome check --write apps/web/e2e-stack/roles-coverage.spec.ts` inside `.worktrees/c0a` (the root install ignores `.worktrees` paths) and `pnpm -C apps/web typecheck`; both exit 0                                                                                                                                                                                                                                                                                            | ✅        | 2026-11-22 |
| TASK-005 | Append the continuation to `.worktrees/c0a/docs/log/2026-11-21-office-browser-discount-journey.md` quoting run 44936959815 (job 136945583468), the enum evidence, the replacement, and what was not run (`pnpm db:test` — no migration changed)                                                                                                                                                                                                                                          | ✅        | 2026-11-22 |
| TASK-006 | Commit the spec + log as one coherent commit (`a0532c6`, pushed), wait for the CI run on the head, record the run id and the 53/53 result in the log; the P1-42 board row already reads IN PROGRESS (pull request 136) and stays untouched until the run is green                                                                                                                                                                                                                                                                                                                                                                                                                 |           |            |

### Implementation Phase 2 — Docs carriers and plan deduplication (PRs 138, 134, 132)

- GOAL-002: Land the canonical docs set and leave exactly one alignment plan on `main` — the approved third revision under `docs/plans/in-progress/` — with no v1/v2 copy under `will-be-implemented/`.

**Completion criteria:** PR 134 and PR 138 are merged with MJ's approval; `git grep -n "DRAFT FOR MJ REVIEW" -- docs/plans` on `origin/main` returns nothing; PR 132 is closed or stripped per MJ's word.

| Task     | Description                                                                                                                                                                                                                                                                                              | Completed | Date |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---- |
| TASK-007 | After Phase 1 merges: in `.worktrees/preserve-role-isolation` (PR 138) run `git merge origin/main` (merge commit, no rebase), `git push`; confirm the office-browser job now runs the fixed spec and goes green; then request MJ's approval in chat and merge only on MJ's word                            |           |      |
| TASK-008 | The same sequence for PR 134 in `.worktrees/fe-mandate`: merge `origin/main`, CI green on the head, MJ's approval, merge commit pinned to the head                                                                                                                                                        |           |      |
| TASK-009 | Present PR 132's disposition to MJ with the recovery map: the six evidence files and the approved plan are canonical on PR 134; `.internal/gitleaks-report.json`, `.internal/cmp-audit-row.cjs`, `backend-inventory.md`, the v2 plan and the handoff are all recoverable from snapshot commit `86f3d83` on `fix/roles-coverage-salon-refusal` (per `docs/log/2026-11-22-role-isolation-preservation.md`). On MJ's word: close (preferred) or strip the branch to its unique files |           |      |
| TASK-010 | Post-merge verification on `origin/main`: `git grep -n "DRAFT FOR MJ REVIEW" -- docs/plans` returns nothing, and `git ls-tree origin/main docs/plans/will-be-implemented/` shows no `2026-11-21-frontend-backend-alignment.md`                                                                            |           |      |

### Implementation Phase 3 — Feature branches take main (PRs 135, 133)

- GOAL-003: Bring the feature branches onto the fixed main and close the env-validator test gap on PR 133.

**Completion criteria:** PR 135 and PR 133 show all required checks green on their heads; `apps/web/lib/env.test.ts` exists on PR 133 with the cases of TASK-012 passing.

| Task     | Description                                                                                                                                                                                                                                                                                               | Completed | Date |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---- |
| TASK-011 | In `.worktrees/sheet` (PR 135): `git merge origin/main` (merge commit), `git push`; confirm all required checks green (the office-browser job now runs the fixed spec); report to MJ for merge approval                                                                                                    |           |      |
| TASK-012 | After TASK-011's PR merges (it carries the `apps/web/vitest.config.ts` and the vitest devDependency that PR 133's branch lacks): in `.worktrees/ai-studio-updates` (PR 133) merge `origin/main`, then create `apps/web/lib/env.test.ts` covering — `isConfiguredUrl`: accepts `https://x.supabase.co` and `http://localhost:3000`; rejects `""`, `https://<project-ref>.supabase.co` (angle brackets), and `not a url`; `isConfiguredKey`: accepts a non-empty string without brackets; rejects `""` and `<anon-key>`; `supabaseConfigured` is false when either input is invalid |           |      |
| TASK-013 | Run `pnpm -C apps/web exec vitest run` and `pnpm exec biome check --write .worktrees/ai-studio-updates/apps/web/lib/env.test.ts` from the repo root; commit on the PR 133 branch, push, CI green, MJ approval, merge                                                                                       |           |      |

### Implementation Phase 4 — Railway single deploy source (PR 131, last deploy change)

- GOAL-004: Prove the Dockerfile in CI before the deliberate `railway.toml` deletion lands, so Railway never loses its only configuration with a broken image.

**Completion criteria:** the `docker-image` job is green on PR 131's merged head; after merge, the first Railway build is green and its deployment id is recorded.

| Task     | Description                                                                                                                                                                                                                                                                                               | Completed | Date |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---- |
| TASK-014 | In `.worktrees/railway-deploy-record-pr` (PR 131): `git merge origin/main`; on the modify/delete conflict for `railway.toml` keep the deletion (the branch's documented intent: the Dockerfile becomes the single deploy source; its entry says "removed again, since main carried it back"); record the resolution in the entry |           |      |
| TASK-015 | Confirm the `docker-image` job (build with the two public build args, smoke-run `/` and `/office/login`) is green on the merged head; request MJ's approval; merge; then watch the first Railway build (`railway logs --build`) and record the deployment id in a continuation; on failure, fix forward on the same branch — never revert `main` |           |      |

### Implementation Phase 5 — Vault slice (PR 137) — ON HOLD pending MJ

- GOAL-005: Take no vault implementation step until B-63 is decided; the encryption approach is a fixed decision MJ owns (H-26).

**Completion criteria:** MJ's choice (plain text + logged DEVIATION, pgcrypto parity, or full pgsodium parity) is recorded as a DECISION entry on the branch; the implementation wave is then planned separately and is out of scope here.

| Task     | Description                                                                                                                                                                                                                                                                                               | Completed | Date |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---- |
| TASK-016 | Present the three options already written in the PR 137 body and `docs/log/2026-11-21-vault-encryption-options-blocker.md` (on the branch) to MJ; on MJ's answer, record the DECISION entry on `feat/p1-05-vault-foundation` and stop this plan's involvement                                                                 |           |      |

## 3. Alternatives

- **ALT-001**: The invoice journey creates its own order through the office form (the C0a self-created-state pattern). Rejected for this fix: a confirmed order already exists in the seeded stack (the P1-25 journey approves a discount, which confirms the order), so the query repair plus the persistence correction is deterministic and minimal; revisit if a later journey needs state nothing else leaves behind.
- **ALT-002**: Strip PR 132 to its unique files instead of closing it. Kept as the fallback; closure is preferred because every file is recoverable (canonical on PR 134 or in snapshot `86f3d83`), and a stripped branch would still duplicate evidence paths.
- **ALT-003**: Land PR 131 before the feature PRs. Rejected: it deletes the `railway.toml` that PR 130 restored to main; it must be the last deploy-surface change and only after the image job proves the Dockerfile.
- **ALT-004**: Implement vault column encryption now. Rejected: B-63 is a fixed decision owned by MJ; implementing without the DECISION entry would break the protocol.

## 4. Dependencies

- **DEP-001**: PR 136's office-browser green gates the required checks of every main-based PR (134, 138, 135, 133, 131, 137) until each takes `origin/main`.
- **DEP-002**: MJ's decisions: per-PR merge approvals, the PR 132 disposition, and the B-63 choice for Phase 5.
- **DEP-003**: GitHub Actions runners for the Supabase-stack Playwright jobs and the docker-image job.
- **DEP-004**: Snapshot commit `86f3d83` on `fix/roles-coverage-salon-refusal` as the recovery source for PR 132's content.
- **DEP-005**: The vitest wiring for `apps/web` arrives with PR 135 (`apps/web/vitest.config.ts` + `package.json` devDependency); TASK-012 depends on TASK-011's merge.

## 5. Files

- **FILE-001**: `.worktrees/c0a/apps/web/e2e-stack/roles-coverage.spec.ts` — journey 3 repaired (query, persistence evidence, salon refusal).
- **FILE-002**: `.worktrees/c0a/docs/log/2026-11-21-office-browser-discount-journey.md` — continuation with run evidence.
- **FILE-003**: `apps/web/lib/env.ts` (branch `feat/staging-env-readiness`) — unchanged by this plan; its exported validators are the test target.
- **FILE-004**: `apps/web/lib/env.test.ts` (new, branch `feat/staging-env-readiness`) — created by TASK-012.
- **FILE-005**: `docs/ACTIVITY.md` — the P1-42 board row moves forward only on the green run, on the PR 136 branch.
- **FILE-006**: `railway.toml` — deleted on PR 131; TASK-014 keeps that deletion in the conflict resolution.
- **FILE-007**: `supabase/migrations/20261121150000_vault_suppliers.sql` — no change in this plan (Phase 5 hold).

## 6. Testing

- **TEST-001**: CI job "office browser tests" reports success with 53/53 tests on the PR 136 head; run id recorded in the log entry.
- **TEST-002**: `pnpm exec biome check` and `pnpm -C apps/web typecheck` exit 0 on the changed spec.
- **TEST-003**: `pnpm -C apps/web exec vitest run` passes the new `env.test.ts` cases locally on PR 133's branch.
- **TEST-004**: CI job "docker-image" reports success on PR 131's head before merge.
- **TEST-005**: After PR 131 merges, the first Railway build is green; its deployment id is recorded; a failure is fixed forward on the branch.
- **TEST-006**: `node scripts/agent-preflight.mjs` and `node scripts/activity-log-check.mjs origin/main` exit 0 in each touched worktree before every push.

## 7. Risks & Assumptions

- **RISK-001**: Repairing the line-425 query may unmask further latent failures in journeys the suite has never reached; handle them one at a time on the same branch with the same evidence discipline.
- **RISK-002**: Railway's build environment may pass different variables than the CI docker-image job; the first post-merge build can still fail — fix forward, never revert `main`.
- **RISK-003**: PR 138's and PR 134's office-browser jobs stay red until they take `origin/main` after Phase 1; this is the documented "Expected red job" — do not chase it in those branches before then.
- **ASSUMPTION-001**: MJ responds in chat with per-PR merge approvals, the PR 132 disposition, and the B-63 choice; tasks needing those words stop at "presented" until they arrive.
- **ASSUMPTION-002**: `office_save_invoice_draft` accepts only `confirmed` and `partially_delivered` orders (`20261105220000_invoice_composer_signature.sql:627-629`) and appends `public.invoice_draft_version`; the composer page renders for any existing order, so the journey queries the two save-guard statuses and cites the draft table.

## 8. Related Specifications / Further Reading

- [Frontend-alignment execution handoff (C0a work order, Expected red job)](../../../docs/plans/in-progress/2026-11-21-execution-handoff.md)
- [docs/ACTIVITY.md (protocol: sections 4, 10, 12)](../../../docs/ACTIVITY.md)
- [Preservation record for PR 138](../../../.worktrees/preserve-role-isolation/docs/log/2026-11-22-role-isolation-preservation.md)
- [Master execution prompt (standing rules)](../../../docs/audit-2026-10-31/master-prompt-2026-11-01.md)
- PR 137 body and `docs/log/2026-11-21-vault-encryption-options-blocker.md` (on branch `feat/p1-05-vault-foundation`) — the B-63 options
