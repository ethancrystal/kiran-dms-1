# Catalog end-to-end audit — 2026-11-26

**Scope:** the 62 explicit route/API/page paths and 71 component/module paths listed in the attached Kiran DMS catalog, checked against canonical `origin/main` at merge commit `9f1d3e68` (head of PR 161).

**Status:** inventory VERIFIED; full end-to-end behaviour NOT VERIFIED. Ten routes lack page-level automated navigation, so the claim that every catalog surface works end to end cannot be made yet.

## What was checked

| Check | Command | Real result |
|---|---|---|
| Catalog path inventory | Python regex over the catalog file, compared with `git ls-tree -r origin/main` | 62 explicit paths present, 0 missing. 71 module paths present, 0 missing. All 11 `lib/outbox` modules present. |
| Governance preflight | `pnpm agent:preflight` in worktree `K-worktrees/audit-catalog-1126` | `PREFLIGHT OK`, worktree clean |
| Types | `pnpm typecheck` | exit 0 (`packages/import`, `packages/shared`, `apps/web` all Done) |
| Lint/format | `pnpm lint` | exit 0, 322 files checked, 64 warnings and 3 infos (pre-existing baseline) |
| Unit tests | `pnpm -C apps/web test` | 4 files passed, 39 tests passed, exit 0 |
| Production build | `pnpm -C apps/web build` | exit 0; full route table emitted including `/api/cron/reminders`, `/api/import/parse`, `/api/invoices/[id]/pdf`, `/office/products/upload`, `/office/vault/suppliers`, `/office/writeoffs`, `/offline`, `/shop`, `/shop/[slug]` |
| CI on merged main | `gh run list --branch main --limit 5` | `conclusion: success` on `9f1d3e68` |
| Test URL coverage | search of all `*.spec.ts` and `*.test.ts` for each catalog route string | 50 of 62 routes referenced by at least one test |

## Routes without a literal URL reference in tests (12)

| Route | Other coverage found | Page-level E2E |
|---|---|---|
| `/shop/[slug]` | `/shop` is visited at `apps/web/e2e/completion.spec.ts:23` | No — category/product detail not navigated |
| `/app/outbox` | 8 `apps/web/e2e/outbox-*.spec.ts` files and outbox unit tests | No — the page itself is not opened |
| `/office/deposits` | `lib/office-money-forms.test.ts`, `supabase/tests/operational-completion.test.ts`, `rls-matrix`, `verifier-attacks` | No |
| `/office/writeoffs` | same as deposits | No |
| `/office/receivables` | `supabase/tests/receivables-ageing.test.ts`, `audit-fixes`, `rls-matrix` | No |
| `/office/territories` | `office.spec.ts` mentions territory; DB tests cover rules | No |
| `/office/people` | mentioned in stack specs; role rules in DB tests | No |
| `/office/audit` | `append-only-sweep.test.ts`, `audit-fixes.test.ts`, UX tests | No |
| `/office/vault/suppliers` | vault DB tests and `rep-detail-documents.spec.ts` references | No |
| `/app/receipts/[id]` | `invoice-pdf.test.ts`, receipt references in stack specs | No |
| `/office/investors/[id]` | `supabase/tests/investors.test.ts` | No |
| `/app/order-notes` | none found | No |

## What the passing gates do and do not prove

- Proven: every catalog file exists, the whole app typechecks and builds, formatting is clean, 39 web unit tests pass, CI's full required suite is green on the exact merged commit, and the flows that CI's Playwright suites navigate work against a real local Supabase stack.
- Not proven: that each of the 62 routes opens, renders database data, and completes its business operation for the right role. Ten routes have no page-level navigation test; `/app/order-notes` has no identified automated coverage at all.
- Not run locally in this audit: `pnpm db:test` and the Playwright suites were not repeated; their CI results on `9f1d3e68` are cited instead and attributed to CI.

## Next

Adding page-level E2E for the ten uncovered routes is new implementation work. It needs an owner decision on priority and slice before an agent starts it (ACTIVITY section 9 and section 10: no phase or scope change without MJ).