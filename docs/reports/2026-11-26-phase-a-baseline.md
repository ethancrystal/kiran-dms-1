# Phase A baseline and readiness report — 2026-11-26

**Base commit:** `75ec0f1` (= `origin/main` at the time of the run), branch `audit/baseline-2026-11-26`.
**Since the run:** `origin/main` advanced to `805ba2a` (merge of PR #159, the 2026-11-26 blocker review, docs only). `75ec0f1` is its ancestor, so the code and test baseline below is unchanged; only documentation moved.
**Worktrees used:** `K-worktrees/audit-2026-11-26` (Windows; static gates, unit tests, build, browser suite) and `K-worktrees/audit-2026-11-26-wsl` plus a native Linux clone at `/home/kiran/kiran-audit` (database suite).
**Preserved:** `K` still holds its untracked `docs/reports/` and `skills/`; no other worktree was modified; `ci-visual` untouched; nothing committed, pushed, merged or deployed.

---

## 1. Verdict

| Question | Answer |
|---|---|
| Is there a trustworthy local baseline? | **Yes, for the code at `75ec0f1`.** Every mandatory checker, the unit tests, the production build, the browser suite and the full database/RLS suite are green. |
| Is the real-stack (office/owner) suite proven locally? | **No — BLOCKED** by host Docker permissions and by a runner defect. |
| Is the hosted project deployable from `main`? | **No — BLOCKED.** Its migration ledger does not match the repository and the vault surface is absent. |
| Is P1-08 implemented? | **Partially.** Adjustment approvals exist; receivable write-off approval, offboarding enforcement, balance confirmations and the owner digest do not. |
| Is P1-09 implemented? | **Partially.** The outbox is complete and tested but wired to no page; no rep write works offline. |

A green baseline proves the code is consistent with its tests. It does not make the system production-ready.

---

## 2. Results, gate by gate

| Gate | Command | Exit | Result |
|---|---|---|---|
| Preflight | `pnpm agent:preflight` | 0 | `PREFLIGHT OK: governance files and references are in place.` Worktree clean. |
| Activity log | `pnpm activity:check` | 0 | `49 new log entries, 285 changed files`; owner terms checked 0 (`KIRAN_SENSITIVE_TERMS` empty) |
| Lint/format | `pnpm lint` | 0 | 320 files, no fixes; **64 warnings, 3 infos** (pre-existing) |
| Typecheck | `pnpm typecheck` | 0 | supabase tests, `packages/shared`, `packages/import`, `apps/web` all clean |
| Unit tests | `pnpm -r --if-present test` | 0 | `packages/import` 59 passed + 5 expected fail (64); `apps/web` 39 passed |
| Build | `pnpm -C apps/web build` (placeholder public env) | 0 | Production build, all routes emitted |
| Service-role scan | `node scripts/service-role-scan.mjs --bundle apps/web/.next/static` | 0 | `338 files under apps, packages, apps/web/.next/static` |
| Dependency audit | `pnpm audit --json --prod \| node scripts/dependency-audit.mjs` | 0 | Real 4,260-character audit payload; no unexcepted high/critical |
| Browser suite (rep, office, salon) | `pnpm -C apps/web test:e2e` | 0 | **123 passed** in 1.8 min (17 spec files) |
| Database + RLS + invariants | `pnpm db:test` in a native Linux clone | 0 | **67/67 files passed; 4,911 passed, 6 expected fail, 10 todo (4,927); 790 s** |
| Real-stack suite | `pnpm test:e2e:stack` | 1 | **BLOCKED**, two causes (§4) |
| Secret scan (gitleaks) | — | — | **NOT RUN**: binary not installed on this host; CI runs it |
| Docker image build | — | — | **NOT RUN**: needs a Docker daemon |

Notable inside the database suite: `rls-matrix.test.ts` passed **3,363** role×table assertions; `function-gates.test.ts` passed 20 tests in **3.5 s** (it was the single 30 s timeout in the previous baseline, now fixed by `75ec0f1`).

---

## 3. Browser suite detail

`pnpm -C apps/web test:e2e` runs 17 spec files on a low-end Android profile against a production build with placeholder public settings; auth is intercepted, so **no real project is contacted**.

First attempt failed 15 specs with `Executable doesn't exist ... chromium_headless_shell-1255`: the cache held build 1243 while Playwright 1.65.1 expects 1255. Installing the matching browser (`playwright install chromium`, the same step CI runs) resolved it and the suite passed 123/123. That was test-environment setup, not a product change.

**Limit:** this suite proves rendering, routing, login surfaces, outbox client logic and UX basics. It does **not** prove office or owner operations against a real database; those live in the stack suite.

---

## 4. Why the real-stack suite cannot run here

`pnpm test:e2e:stack` fails with `Error: supabase: spawnSync supabase ENOENT` at `scripts/e2e-stack-run.mjs:17`. Two independent causes:

**(a) Runner defect — host detection.** `resolver()` decides the host is capable by running `bash -lc "command -v supabase"`. On this machine `C:\WINDOWS\system32\bash.exe` is the **WSL launcher**, so that check actually runs inside Ubuntu, where `/usr/local/bin/supabase` and `/usr/bin/docker` exist. The resolver therefore chooses the host path. But on Windows `supabase` resolves to `C:\home\moizjmj\.npm-global\supabase.ps1`, a PowerShell script that Node cannot spawn without a shell, hence ENOENT. A correct check would verify by spawning the command (`--version`) or prefer WSL on `win32`.

**(b) Host permission.** Inside WSL, `docker ps` returns `permission denied ... /var/run/docker.sock`; `id` shows the user is only in `kiran`, the `docker` group contains only `root`, and `sudo -n` fails (password required). `supabase start` and `supabase status` therefore cannot run.

A local Supabase stack *is* running in Ubuntu (auth health 200, Mailpit 200), but the runner cannot use it: it insists on `supabase start`/`status`, both of which need the socket. Wiring it by hand would mean injecting keys and bypassing the runner's own local-only guard, which this report does not do.

**To unblock:** either add the WSL user to the `docker` group (owner action), or fix the resolver and run the stack suite through CI, which already does exactly that in the `office browser tests` job.

---

## 5. Why the Windows database run appeared to hang

`supabase/tests/log-check-rulings.test.ts` and `reverify4`–`reverify11` clone the repository per case (harness timeout 900 s). On NTFS that is minutes per file; the Windows run sat 11 minutes without output after 24 files. It was slow, not dead.

**Proof:** the same nine files ran in the native Linux clone and passed — `reverify4` 28 s, `reverify5` 74 s, `reverify6` 33 s, `reverify7` 38 s, `reverify8` 103 s, all green; the whole suite then finished 67/67.

**Caveat that mattered:** running the *Windows-created worktree* under WSL produced 97 failures, all in those nine files, because the worktree's `.git` file contains `gitdir: C:/Users/...` which Linux git cannot resolve (`fatal: not a git repository`). That is why the authoritative run used a native clone at the same commit. A future WSL baseline should clone, not reuse a Windows worktree.

---

## 6. Hosted project — read-only findings (no writes)

Project `nwxidylbfeciungrqdkm` (documented as the live portal database). Read-only MCP inspection:

- **14 recorded migrations**, newest `20261122120000`; `20261121150000_vault_suppliers` is **absent**.
- Schemas present: `app, control, storefront, supplier_vault, vault_api`; `app` has **320 functions**; `vault_api` has **0**.
- `public` tables without RLS: **0**. Advisors: 11 `rls_enabled_no_policy` (the deny-all tables) and 205 `authenticated_security_definer_function_executable` (the intended RPC surface).

**Conclusion:** the live database was not built from `main`'s migration history and does not carry the vault surface. Deploying `main` against it is unsafe; it needs a deliberate baseline-and-migrate decision, not a push.

---

## 7. Security findings

1. **Personal access token pasted in chat** (`sbp_...`). It was never written to a file, log or commit and never used to authenticate. It can administer the whole account; **revoke it.**
2. **Staging service-role key printed into the session transcript** from `K/.env.local` (project `iurvazdyxzlspegygldo`). The masking step matched `KEY` case-sensitively and missed `SUPABASE_SERVICE_ROLE`. The token was issued around 2026-10-24, before the claimed 2026-11-20 rotation, so it may already be dead — only the owner can confirm. Treat as exposed; rotate if live, and consider removing the key from that file.

Both are owner actions; the agent cannot rotate them.

---

## 8. What the four audit children found

All four delegated children completed successfully: 4 settled, 4 usable, 0 failed, 0 stopped, 0 empty receipt. Their reports are preserved verbatim in `docs/reports/audit-2026-11-26/`; the summaries below are the agent's synthesis of them, not a substitute for the files. Each child was a bounded, read-only pass: it read code and docs and ran no tests, so nothing in this section is test evidence.

- **Orders (01):** request → conversion → office delivery → invoice are built and wired (`salon_submit_request`, `office_create_order`, `office_deliver` → `finalise_delivery`, commission stamped). Gaps: rep delivery retired but `rep_submit_delivery`/`rep_attach_signature` remain as dead RPCs; no salon-side signature; doc 16 still describes rep delivery.
- **Controls and offline (02):** adjustment approvals real; receivable write-off is one-step owner-only; offboarding readiness exists but `owner_complete_offboard` enforces only handovers and `owner_set_status` bypasses it; outbox `submit`/`startSync` have no callers, so **no rep write completes offline**.
- **Vault, security, owner setup (03):** vault migration exists with plaintext identity columns (B-63 open); backup work is only a manifest, no dump/restore drill; owner bootstrap steps are dashboard-only and step 1 omits `storefront`.
- **Environment and CI (04):** CI at `75ec0f1` green (10/10 checks); ruleset `prot` requires six contexts; one open PR (#159, green); 60 worktrees at the time, 4 unregistered folders; 16 branches without upstream, 13 older than 24 h.

---

## 9. Not run, and why

- gitleaks secret scan — binary absent locally.
- Docker image build and smoke run — needs Docker.
- Real-stack office/owner suite — §4.
- Any migration against a hosted or shared database — not attempted; §6 shows why.
- Owner/manager operations against a real backend — covered only by the stack suite, which is blocked.

---

## 10. Recommended order from here

1. **Owner actions:** revoke the pasted token; confirm or rotate the staging service-role key; add the WSL user to `docker` (or accept CI as the stack environment).
2. **Decide the hosted baseline** (§6) before any deploy: rebuild from `main`, or reconcile deliberately.
3. **Fix `scripts/e2e-stack-run.mjs` host detection** — small, isolated, testable.
4. **P1-08.B write-off approval** (money integrity first), then **P1-08.C offboarding enforcement**.
5. **P1-09 outbox wiring** plus the offline browser journey.
6. **CTL-11 balance confirmations**, then **CTL-15 owner digest**.
7. Real-stack verification, then Gate 0 checklist items that remain owner-only.

Nothing above was implemented in this session. The plan with evidence and acceptance criteria is in `docs/reports/2026-11-26-cash-only-and-p1-plan.md`.
