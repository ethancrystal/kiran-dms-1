# Goal: Kiran DMS holistic completion (cash-only)

**Objective:** bring Kiran DMS from its actual state to a working, secure, cash-only distribution system: owner oversight, manager operations, rep fieldwork (including offline), salon portal. Bills, receipts, cash, stock, approvals and commissions must reconcile. Enforced in the database, proven by tests.

**Base:** `origin/main` = `75ec0f1`. Worktrees: `K-worktrees/audit-2026-11-26` (Windows), `K-worktrees/audit-2026-11-26-wsl` (Ubuntu). `K` (stale main) and all other worktrees preserved.

## Non-goals
- Bank accounts, bank re-authentication, bank notifications, payment gateways, cards, online payments.
- Storefront/Shopify/agent features.
- Editing fixed requirements, coverage definitions or security rules without an MJ decision.

## Success criteria

| id | scenario | expected evidence | how verified | risk | cleanup |
|---|---|---|---|---|---|
| C1 | Baseline at 75ec0f1 is known and green | exact commands, exit codes, pass counts | preflight, activity, lint, typecheck, unit, build, key scan, audit, Playwright, DB suite | a partial suite reported as green | stop servers, delete temp DB |
| C2 | Cash-only decision reconciled against specs | traceable table, proposed decisions, no silent edits | report reviewed against docs 03/06/16 and code | retiring a requirement without a decision | none |
| C3 | Receivable write-off needs maker-checker | pending leaves balance unchanged; maker cannot approve; AAL2 at request and post; replay posts once; reject/cancel never posts | new DB tests both directions | a self-approved write-off | rollback per test |
| C4 | Offboarding blocked until custody resolved | DB refuses while cash, bag stock, open day, open territory or handover remains; owner_set_status cannot offboard | new DB tests | bypass through owner_set_status | rollback per test |
| C5 | Rep writes survive offline and sync once | offline capture → outbox → reload persists → reconnect syncs once → refusal visible | real browser journey on the rep UI | duplicate cash payment, fake receipt | clear IndexedDB, stop server |
| C6 | Balance confirmations (CTL-11) | weekly sample, DMS figure snapshot, salon figure, caller, case on mismatch | DB + browser tests | staff-copied figure called confirmation | rollback |
| C7 | Owner digest (CTL-15) | counts from audit/approval/handover/sync sources, empty stays empty | DB + browser tests | fabricated or partial counts | rollback |
| C8 | Real-stack verification | office/owner journeys on a real stack | blocked: Docker socket | claiming local mocks as full-stack | stop stack |

## Ledger

```text
time: 2026-11-26 14:00 PKT
criterion: C1
status: pass
automated evidence: preflight OK; activity:check OK; lint exit 0 (64 warnings); typecheck exit 0; unit 59+5ef and 39 passed; build exit 0; service-role scan 338 files OK; audit exit 0; Playwright 123 passed in 1.8m; DB suite in a native Linux clone at the same commit: 67 of 67 files passed, 4,911 passed, 6 expected fail, 10 todo of 4,927, 790 s (an earlier run inside a Windows-created worktree showed 97 failures, all in 9 repo-cloning files, caused by the Windows gitdir path)
manual channel: terminal transcripts in .zwork/background
artifact: docs/reports/2026-11-26-phase-a-baseline.md
cleanup: Windows vitest stopped; temp Postgres removed by global setup
notes: failures were a Windows gitdir path read by Linux git, not a product defect
```

```text
time: 2026-11-26 14:20 PKT
criterion: C2
status: pass
automated evidence: n/a (documentation), every row cites a migration or component
manual channel: report reviewed line by line against docs 03/06/16
artifact: docs/reports/2026-11-26-cash-only-and-p1-plan.md
cleanup: none
notes: three decisions left for MJ, not answered by the agent
```

## Blockers
- **B-DOCKER:** WSL user not in the `docker` group and sudo needs a password; `supabase start` and the office stack suite cannot run. Owner action.
- **B-SEED:** `scripts/e2e-stack-seed.mjs` refuses any non-local host by design; seeding the live project needs that guard changed plus a hosted credential.
- **B-HOSTED:** the live project records 14 migrations against 70+ in the repo and has no `vault_api` functions, so it is not reproducible from main. Release blocker.
- **B-TOKEN:** a personal access token and a staging service-role key were pasted into chat during this session; both need revocation by the owner.

## Final audit
Not started. C3 to C7 are unbuilt.
