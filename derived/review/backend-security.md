# Backend security architecture & test suite vs plan claims — Kiran DMS

Reviewed tree: **origin/main 0a5246e** ("chore(deps-dev): bump cross-env …"), checked 2026-11-26.
Method: read-only git against origin/main only (`git ls-tree`, `git show`, `git grep -n`); the stale local working tree (154 behind) was ignored. No builds, no test runs, no hosted service touched. Every citation is an origin/main path with line numbers from `git grep -n` or numbered `git show` output.

## 1. Verdict

The security architecture stands: every structural control the plan cites exists in code **and** is enforced by catalog-sweeping tests (schema-hygiene, append-only-sweep, function-gates, rls-matrix, verifier-attacks). No must-fix code defect was found in the sampled surface. What is wrong is the plan's description of the tests: **6 plan claims are wrong or misattributed**, and the plan's counts are badly stale — CI runs **9 + 1 checks** (not 7) and the db suite holds **~1,250 tests** (not 67).

## 2. Claim-by-claim verification

### 2.1 Plan test claims

**(a) supabase/tests/s4-orders-office-prove.test.ts — ABSENT (as the plan expects).** Not in `git ls-tree -r origin/main -- supabase/tests`; the string `s4-orders-office-prove` has zero hits anywhere on origin/main. VERIFIED-ABSENT.

**(b) supabase/tests/operational-completion.test.ts — EXISTS** (168 lines, 7 `it`s). Header (:1-13) and body:
- bulk catalogue import idempotent replay — same client_id returns the same batch_id (:67-111, replay assert :102-110) → the "bulk upload replay invariance" claim is VERIFIED here;
- bank deposits reduce office cash + pool ceiling, rep refused (:113-126);
- audit viewer owner-only — rep/manager/anon 42501, owner reads (:128-137);
- stock batch lot expiry alerts (:139-162);
- order closure — **guards only**: the B-45 happy path is explicitly not exercised ("needs an invoiced order fixture", :164-171); B-31c 60-min check-in also deferred (:63-65);
- receivable write-off owner-only guard (:173-177); offboarding readiness (:179-187).
It does **not** cover credit gates, discount approvals or invoice snapshots. Those live elsewhere: credit — orders.test.ts (42 "credit" hits), office-orders.test.ts, crm-attacks.test.ts, rls-matrix.test.ts; discount approvals — office-approvals.test.ts (27 hits), office-orders.test.ts (41), requests-portal.test.ts (12); invoice_snapshot — invoice-composer-signature.test.ts (5 hits). Plan attribution → **WRONG-PLACE**; the features are tested, just not in this file.

**(c) apps/web/lib/import-parser.test.ts — ABSENT, zero references.** The real client parser test is **apps/web/lib/sheet-import.test.ts** (214 lines, 24 `it`s). It covers **BOM stripping** ("drops the byte-order mark", :34-41) VERIFIED, CSV quoting/LF/CR/CR-LF (:26-49), unclosed-quote and text-after-quote refusals (:43-49), row rules — empty name/unknown unit/bad size (:87-111), duplicate SKU (:113-117), SKU pattern (:119-122), 500-row cap (:129-133), header under a title line (:135-139), replay-stable row keys H-08 (:189-200), batch-id hash→uuid v8 (:225-242).
It does **not** cover zip-bomb caps, VBA macro rejection or formula filtering — and neither does anything else:
- **zip-bomb caps: ABSENT.** The only size bound is on the uploaded file (5 MiB, route level); MAX_ROWS=2000 is checked *after* ExcelJS has loaded the whole workbook into memory (route.ts:93-114). Nearest existing test is corrupt-file refusal (packages/import/tests/dry-run.test.ts:406 "not-a-zip.xlsx"), not a bomb cap.
- **VBA macro rejection: ABSENT.** No vba/macro handling anywhere in apps/web or packages/import; the only barrier is the extension allowlist (route.ts:87-106; packages/import/src/read.ts:24-25 rejects .xls).
- **formula filtering: not implemented as such.** In the API route a formula cell stringifies to "[object Object]" (route.ts:12-17) and then fails zod validation — fail-closed, not filtered. Genuine formula-cell handling exists only in the packages/import dry-run (src/xlsx-raw.ts `emptyStringFormulaCells`; tests reverify9-import.test.ts:90-92, reverify11-import.test.ts:245-272).
Server-side claims that ARE true: `/api/import/parse` enforces **5 MB** (route.ts:9 `MAX_BYTES = 5*1024*1024`, check :83-85) and **multipart** (`request.formData()` :78, file-field check :79-82), plus auth + active owner/manager gate (:64-75) and a 2000-row cap (:10, :112-114).
Verdict: **PARTIAL** — BOM verified; zip-bomb/VBA absent; formula handling fail-closed-only and tested only in packages/import.

**(d) apps/web/lib/invoice-pdf.test.ts — EXISTS** (129 lines, 4 `it`s): A4 MediaBox (:79-85); inline-logo embedding with **no remote fetch** (fetch mocked, never called) and **no URL leakage** into the PDF (:87-104, "untrusted.example.test" absent from output); exact document values (:106-123); **pagination** — 60 rows produce >1 page and the last row is present (:125-139). **Watermark: NO test, and no watermark in apps/web/lib/invoice-pdf.ts at all** — the draft watermark exists only in apps/web/components/invoice-sheet.tsx:7 (office print sheet), which is untested. Verdict: **PARTIAL** — pagination ✓, leakage ✓; the watermark claim is WRONG-PLACE.

**(e) apps/web/lib/route-map.test.ts — ABSENT as expected, and there is no route-map lib either.** `git grep "route-map"` hits only the presentational page apps/web/app/app/route/page.tsx:41-71 (inline SVG stop map; CSS globals.css:277) and its port record (docs/log/2026-11-23-gemini-port.md:96). The plan's route-map lib/test pair does not exist. Verdict: ABSENT-CONFIRMED; real thing = page component only.

### 2.2 SECURITY DEFINER discipline

Every `security definer` occurrence in supabase/migrations (~250 functions across 40+ files) is followed by `set search_path = ''` on the same line — the single apparent exception is a multi-line header, app.warehouse_availability (20261117120000_warehouse_availability_office_aal2.sql:16-25; "security definer" :20, "set search_path = ''" :21), which does pin it. Comment-only hits excluded (e.g. foundation.sql:11).
This is also **test-enforced at catalog level**: schema-hygiene.test.ts:167 (proconfig guard), verifier-attacks.test.ts:250, crm-attacks.test.ts:263 (accept only `search_path=""`/`search_path=`).

**client_id idempotency — 10 sampled transactional write functions (orders/inventory/billing/handover/investors/operations), all take p_client_id with replay refusal ("client_id already used", 23505):**
1. app.create_order — orders.sql:384-385; replay :403-406; insert :458-460
2. app.office_propose_stock_issue — inventory.sql:494-495; replay :508-511
3. app.record_count — inventory.sql:622; replay :633-636
4. app.office_post_adjustment — inventory.sql:675; replay :687-690
5. app.rep_log_demand — inventory.sql:752; replay :760-767
6. app.record_payment — payments.sql:284; null refusal :303-305; advisory lock :306-308; replay :311-320
7. app.deliver — payments.sql:468-470 (client_id written to delivery :536-538); replay lookup lives in the wrapper app.rep_deliver (office_orders_cards.sql:207-220) + delivery.client_id unique constraint
8. app.rep_respond_handover — handover.sql:141; null check :152; replay :163-168
9. app.office_create_investor — investor_ledger.sql:313; null check :323; lock :326; replay :327
10. app.office_record_bank_deposit / office_bulk_import_catalogue / office_close_order (operational_completion.sql) — client_id verified through test invocations (operational-completion.test.ts:88, :114-117, :167-170 incl. null refusal at :168)

**Named exceptions without client_id:** credit-set trio app.owner_set_credit (orders.sql:268), app.office_raise_limit (:283), app.office_set_blocked (:309) — absolute set-semantics operations, state-convergent on replay; and master-data upserts app.office_upsert_product_group (inventory.sql:382), office_upsert_product (:397), office_upsert_sku (:415), owner_set_sku_price (:435), office_create_location (:449), owner_set_bag_limit (:477) — p_id-keyed upserts. If the convention's client_id class is read strictly these are the gap; they cannot double-write, so this is rated worth-considering, not must-fix.

### 2.3 RLS: enable + force in the same migration

A first substring grep undercounted because most migrations write `force  row level security` with two spaces. Recounted with regex `force\s+row level security`: **per-file force counts exactly equal enable counts in all 23 migration files (84 = 84)**. Spot-checked with line numbers:
- 20261028050000_inventory.sql 9/9 (:840-857)
- 20261028060000_salons.sql 8/8 (:616-631)
- 20261028070000_visits.sql 2/2 (:275-278)
- 20261028090000_orders.sql 4/4 (:577-584)
- 20261103154528_payments.sql 5/5 (:762-771)
- 20261024223304_foundation.sql 7/7 (:715-728)
Independent enforcement: schema-hygiene.test.ts:56-62 asserts every table in the six schemas has `relrowsecurity AND relforcerowsecurity` — a table missing force fails CI. **No table missing force found. VERIFIED.**

### 2.4 Append-only denial

All six target tables deny UPDATE/DELETE via `before update or delete` triggers executing **control.forbid_mutation()** (foundation.sql:369-376, raises 42501 "table is append-only (doc 04 invariant 1)"):
- visit — visits.sql:93
- stock_movement — inventory.sql:302
- payment — payments.sql:130
- invoice — deliveries.sql:87
- receipt — payments.sql:134
- audit_event — foundation.sql:421-422, plus truncate guard :423-424 and audit_chain_head no-delete :425-428
Test-enforced: append-only-sweep.test.ts sweeps the catalog for the forbid_mutation guard and fails on a missing/disabled/partial guard (:24-70). VERIFIED. (Truncate denial exists only on the audit tables; other append-only tables rely on grants/RLS/triggers — noted, not required by the claim.)

### 2.5 Audit hash chain

- control.audit_event: prev_hash 64-hex check (foundation.sql:145); "hash = sha256(prev_hash || canonical row)" (:149); canonicalizer control.audit_canonical (:274); writer trigger control.audit_row (:288).
- **control.verify_audit_chain() exists** (foundation.sql:339-366, chain check :353) and is tested: foundation.test.ts:16, :47 (ok/first_bad_seq), :62 (owner refused 42501); tamper detection reverify-attacks.test.ts:215, :263, :305; the chain is re-verified after writes in ~30 test files (`git grep verify_audit_chain -- supabase/tests`).
- Not built (documented, out of scope here): nightly mirror/second copy and any scheduler (docs/audit-2026-10-31/security-nfr-webapp.md:24).
VERIFIED for chain + tests.

### 2.6 H-14 — reps read through views, masked phones, caps ≤ 50

- **There are zero SQL views in any migration** (`git grep -E "create (or replace )?view" -- supabase/migrations` = 0 hits). Reps read through app.* SECURITY DEFINER functions.
- Masks and caps are real: app.my_salons (salons.sql:501-515) returns app.mask_phone(...) (:507-508) and caps with `limit least(greatest(coalesce(p_limit,50),1),50)` (:514); salon_notes :524 and salon_stages :534 cap at 50; app.my_salon masks (my_salon.sql:16-19); timelines mask (rep_readonly_timelines.sql:119-123).
- The plan's word "views" is **WRONG-NAME**; the repo tracks the divergence as open blocker B-29 (docs/ACTIVITY.md:479).
- Also false: the config comment "the rep client additionally sends Range headers capped at 50" (supabase/config.toml:18) — no Range-header code exists under apps/web (grep finds only date-range UI); the audit already flags it (docs/audit-2026-10-31/security-nfr-webapp.md:139); the real PostgREST cap is max_rows = 1000 (config.toml:19).

### 2.7 supplier_vault not exposed via PostgREST

supabase/config.toml:13: `schemas = ["public", "graphql_public", "app", "vault_api", "storefront"]` — **supplier_vault (and control) are not published**; vault access goes through grant-checked vault_api functions (20261121150000_vault_suppliers.sql; tested by vault-suppliers.test.ts, 17 `it`s). VERIFIED.

### 2.8 API routes

- **/api/import/parse** — VERIFIED 5 MB + multipart: MAX_BYTES = 5 MiB (:9), size check :83-85, formData + file-field check :78-82, extension allowlist .csv/.xlsx :87-106, header+row presence :109-111, 2000-row cap :112-114, per-row zod validation :127-168, auth + active owner/manager :64-75. Robustness gap: `wb.xlsx.load` (:95) is not wrapped in try/catch, so a corrupt/encrypted workbook surfaces as an unhandled 500 instead of a 400 (fail-closed, but the error path is not clean).
- **/api/invoices/[id]/pdf** — headers VERIFIED: Cache-Control private/no-store/no-cache, Pragma, X-Content-Type-Options on every response (:9-17, :71-76), Content-Type/Content-Disposition/Content-Length (:71-76), filename sanitized (:68); auth (:26-27), uuid guard (:28), office requires AAL2 (:38), role-scoped document RPCs (office :39, rep :51, salon :55-59), signature image only via office_signature_image with purpose (:43-48). Render is wrapped in try/catch → 500 (:64-80).
- **/api/cron/reminders — EXISTS** (route.ts, 112 lines): bearer-token cron path (:45-57) running control.due_approval_reminders()/record_approval_reminders_tx over direct pg (:62-71), plus an owner-only interactive path (:88-97). **The plan omits this route — noted.**

### 2.9 CI — the checks and real-backend Playwright

.github/workflows/ci.yml has **NINE jobs**: activity-log-check, db-tests, typecheck (incl. workspace tests, web build, service-role bundle scan), docker-image, lint, dependency-audit, secret-scan (gitleaks + canary), e2e, e2e-stack. .github/workflows/agent-compliance.yml adds agent-policy-files → **10 required checks, not "six + a seventh"**. The seven-checks claim is OUTDATED.
**Playwright against a real local Supabase stack is REAL, not aspirational** — job e2e-stack starts supabase with db+auth+rest+gateway+mail+storage, exports the stack's public URL/anon key, seeds via scripts/e2e-stack-seed.mjs, and runs `playwright test -c playwright.stack.config.ts`. Caveat: the rep-PWA `e2e` job runs with placeholder public settings and no stack ("No real Supabase project is contacted") — the no-mocks requirement is satisfied for the office suite only. The db-tests job likewise runs a real local stack (supabase/setup-cli, port reservation, KIRAN_TEST_DATABASE_URL=127.0.0.1:54322, `pnpm db:test`).

### 2.10 db test count

Static count on origin/main: **1,248 `it(` occurrences across the 69 supabase/tests/*.test.ts files** (+1 in a helper, +25 `test(`), counted with `git grep -c -P "\bit\("`. The plan's **"67 tests" is wrong by ~19x**. Log evidence agrees the suite is far larger: docs/log/archive.md:148 ("Tests 291 passed"), :238 (363), :352 (380+1), :496 (388). Not run by me (read-only mandate); exact vitest tally may differ slightly (it.each).

## 3. Must fix

**No must-fix code defect found.** What must be corrected before the plan's claims are used for closure decisions (they would produce a wrong completion verdict) — all plan-document fixes:
1. operational-completion coverage claim — WRONG-PLACE for credit gates / discount approvals / invoice snapshots (they are tested in orders/office-orders/office-approvals/requests-portal/invoice-composer-signature tests; this file covers bulk-import replay, bank deposits, audit viewer, lot expiry, closure guards, write-off guard, offboarding) (§2.1b).
2. sheet-import coverage claim — zip-bomb caps and VBA rejection do not exist anywhere; formula handling is fail-closed-only and lives in packages/import, not apps/web (§2.1c).
3. invoice-pdf watermark claim — the renderer has no watermark; the draft watermark lives in components/invoice-sheet.tsx:7 and is untested (§2.1d).
4. Test names — import-parser.test.ts and route-map.test.ts/route-map lib do not exist (§2.1c, §2.1e).
5. Counts — "67 db tests" and "seven CI checks" are wrong (~1,250; 10) (§2.9-2.10).
Fix direction: rewrite the plan's test-inventory section against `git ls-tree origin/main` + grep counts, or annotate each claim with the file that actually holds it.

## 4. Worth considering

1. apps/web/app/api/import/parse/route.ts:93-104 — wrap `wb.xlsx.load` in try/catch and return 400 "unreadable workbook" instead of an unhandled 500.
2. Three parallel CSV parsers with divergent strictness: route.ts:27-61 (parseCsvLines — accepts text after a closing quote, does not strip the BOM itself), apps/web/lib/sheet-import.ts (strict parseCsv, strips BOM), packages/import/src/core/csv.ts. Consolidate or document the differences.
3. app.deliver's ~100-line body is restated verbatim in two migrations (payments.sql:468-568 and office_orders_cards.sql:716-805; both contain the per-salon advisory lock — payments.sql:534, office_orders_cards.sql:782; the later file, applied 20261104090000, wins). The restatement convention is deliberate, but a one-line pointer at the superseded copy would prevent drift.
4. app.deliver has no in-function replay lookup — replay safety rests on the wrapper (office_orders_cards.sql:220) + delivery.client_id unique constraint; a comment saying so would help the next reader.
5. config.toml:18 Range-header comment overstates a control that does not exist; fix the comment or ship the cap (audit doc already flags it).

## 5. Notes only

- verify_audit_chain has no scheduler; the nightly mirror is not built (docs/audit-2026-10-31/security-nfr-webapp.md:24).
- Truncate denial only on audit_event/audit_chain_head (foundation.sql:423-428).
- /api/cron/reminders bearer path reads DATABASE_URL for direct pg (route.ts:52-57) — deliberate headless design; keep that secret out of test envs (repo already mandates KIRAN_TEST_DATABASE_URL for tests).
- operational-completion.test.ts itself documents B-31c and the B-45 happy path as not exercised (:63-65, :165-166).
- config.toml max_rows=1000 is the PostgREST-wide cap; the ≤50 H-14 caps live in the functions (§2.6).

## 6. Scope & not verified

- Everything verified against origin/main 0a5246e only; the stale local working tree (branch fix/roles-coverage-salon-refusal) was ignored.
- **Not run** (read-only mandate): pnpm db:test, typecheck, lint, Playwright, supabase start. If the parent wants a live tally, re-run `pnpm db:test` in CI, not locally.
- SECURITY DEFINER: 12 functions read in full/near-full + all ~250 grep matches for the search_path pairing; not an exhaustive body-by-body audit — the catalog-level sweeps (schema-hygiene/function-gates/verifier-attacks) are cited as the systematic enforcement.
- Plan source: the claims came from the task brief; docs/plans/in-progress/*.md on the local tree are untracked and not on origin/main, so no plan file on origin/main was consulted.