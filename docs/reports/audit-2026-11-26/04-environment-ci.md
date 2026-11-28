# 审阅者 — run 87e15de2 participant 3

**gh:** authenticated as `ethancrystal` (repo scope); all commands read-only.

**1. CI @75ec0f1** — `gh run list --commit 75ec0f1dce3f4ce9cd688d2ff47875d2cb4300db`: 2 runs, both `success` — `ci` (15m38s) and `agent-compliance` (12s), started 02:46:20Z. `gh api .../commits/75ec0f1/check-runs`: 10 runs, 10 × success.

**2. Required checks** — `branches/main/protection` returns HTTP 404 `"Branch not protected"`. Protection lives in ruleset `prot` (id 26299367, active, `~DEFAULT_BRANCH`): 6 required contexts — `activity-log-check (ACTIVITY.md Appendix C)`, `typecheck + service-role scan`, `lint + format (Biome)`, `rep PWA browser tests (Playwright)`, `agent-policy-files`, `migrations + RLS matrix (local Supabase stack)`; plus `deletion`, `non_fast_forward`; `strict=false`. Not required though green: secret scan, dependency advisories, docker build, office browser tests.

**3. Open PRs** — 1: #159 `docs: the 2026-11-26 blocker review…`, head `docs/blocker-review-2026-11-26`, `MERGEABLE`/`CLEAN`, all 10 checks green (CodeRabbit `SKIPPED`).

**4. Worktrees** — 60 registered; 0 flagged `prunable`, 0 `locked`. `_unregistered`: 4 dirs (`next-sec-upgrade`, `single-repo-consolidation`, `tmp-149`, `tmp-152`) — no `.git`, partial trees (apps/packages/node_modules). Dirty: none flagged by git; not enumerated per instruction. Primary `K` @0b4955b is 0 ahead / 163 behind 75ec0f1.

**5. Branches** — 16 have no upstream; 13 older than 24h; none matches an open PR head. First 10: `backup/pr14-before-reauthor` (673h), `backup/wayfinder-setup-pre-renumber`, `claude/gifted-mestorf-be2a40`, `swarm-p108-author-94cd5daf`, `clean`, `feat/inv12-catalogue-availability`, `feat/p134-catalogue-seed`, `feat/p1-09-outbox-wiring`, `docs/railway-deploy-record`, `feat/impl-pass-2026-11-23` (+`feat/office-writeoff`, `fix/log-check-rulings`, `new`).

**6. Baseline** — audit worktree has **no `.zwork` at all**. `K\.zwork\baseline` has 13 files, all keyed to `0a5246e`, not HEAD: [wsl-status log](.zwork/baseline/wsl-status-0a5246e.log) records install 0, lint 0 (155s), activity:check 0 (19s), typecheck 0 (330s), db:test 0 (3045s); `fg-win-fixed.log` 20/20 tests passed.