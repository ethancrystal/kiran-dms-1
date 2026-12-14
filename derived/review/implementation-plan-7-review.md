# Review: implementation_plan (7).md — what is what on origin/main and hosted

Date: 2026-11-26 03:16 PKT. Reviewer: AutoClaw (code-review skill: strict maintainability audit).
Reviewed: `origin/main` = 0a5246e (the local branch fix/roles-coverage-salon-refusal is stale: 154 behind, 6 ahead, so the working tree was not used for any verdict). Hosted Supabase project `nwxidylbfeciungrqdkm` inspected READ-ONLY (MJ's chat approval 2026-11-26: "you have supabase tool mcp you can use it"). Nothing was executed: no db:test, no e2e, no builds (B-64 stays open; see §8).

Area evidence files (all claims below carry file:line citations in these):
- [ordering.md](ordering.md) · [inventory.md](inventory.md) · [billing.md](billing.md) · [rep.md](rep.md) · [backend-security.md](backend-security.md) · [frontend-auth-filesize.md](frontend-auth-filesize.md)

## 1. One-paragraph verdict

The plan describes a system that is genuinely ~90% built, and its security-architecture section is accurate — every control it cites exists and is enforced by catalog-sweeping tests. What fails strict review is the plan's own specifics: at least 12 claims are wrong-name, wrong-place or stale, in both directions (it promises capabilities that do not exist — xlsx import, PDF watermark, 60-minute check-in rule, wired offline sync, three named test files — and misses things that do exist — the `invoice_snapshot` table is real, `stock_lot` batch/expiry shipped against blocker B-46, a cron-reminders API route, packages/shared, /office/team). The code on the sampled surface passes the approval bar; the plan document does not and must not be used for closure decisions until corrected.

## 2. What is what, per plan section

### Plan §1.1 Inventory
| Plan says | Reality |
|---|---|
| Stock locations, on-hand as ledger sums | VERIFIED — `app.on_hand` / `app.stock_on_hand` sum `stock_movement`; negative-stock guard trigger; inventory.test.ts asserts exact sums |
| Batch/expiry lots | SHIPPED (plan-adjacent docs said absent per B-46 — stale): `stock_lot` + `office_record_stock_lot` + expiry alerts in migration 20261122020000:1125–1240; no UI caller; self-declared quantities, not linked to stock_movement; the gemini-port's own review said REJECT (H-22) yet it is on main |
| Stock issues/returns | PARTIAL — office issue/return forms live on /office/stock; rep side retired to a redirect stub (app/stock/page.tsx:8–10), so the two-party confirm flow is unreachable from any screen; DB grants and test suites remain |

### Plan §1.2 Stock upload
| Plan says | Reality |
|---|---|
| `BulkCatalogueImport` component | WRONG-NAME — grep = 0. Real path: apps/web/lib/sheet-import.ts + products/upload/page.tsx applying per-row RPCs |
| Excel `.xlsx` AND CSV, formula/macro sanitization, zip-bomb caps | FALSE on the wired path: CSV-only ("Excel .xlsx is deferred", sheet-import.ts:1–3). No zip-bomb cap, no VBA rejection anywhere; formula cells fail-closed via zod, not filtered. xlsx parsing exists only in the ORPHAN /api/import/parse route no production code calls |
| Dry-run previews, row-by-row errors, replay idempotency | VERIFIED — preview before write, per-row Problems column, batch id = sha256 of file bytes, DB replay returns {replay:true}, tested |
| Second bulk path (`office_bulk_import_catalogue`) | ORPHAN on main — and LIVE on hosted (migration applied). See §3 |

### Plan §1.3 Orders & approval
| Plan says | Reality |
|---|---|
| Salon request → office review → official order; rep Order Notes at approved AND pending salons | VERIFIED (salon_submit_request / order_intake_card / office_create_order; rep_create_card refuses only 'rejected') |
| Credit limits, pricing hierarchy, discount maker-checker as DB constraint | VERIFIED — evaluate_order hold-based gate, fully data-driven; build_order resolves line > salon > list with list as hard cap; `approval_maker_ne_checker check (checker_id <> maker_id)` is real DDL (foundation.sql:115) |
| Signed acknowledgements + delivery sign-off | VERIFIED — office_attach_signature / rep_attach_signature / office_approve_delivery → finalise_delivery |
| Close order (20261122020000) | VERIFIED — but implements the sub-question MJ left OPEN (delivered + fully settled closes) and OMITS the decided part-delivered remainder closure (B-45 rework, already flagged in docs/log/2026-11-23-gemini-port.md); no auto-close exists — manual office_close_order only |
| Superseded rep flows callable | WRONG — rep_deliver is a tombstone (raise + revoked grants, attack-tested); rep_record_payment is not superseded at all, it is the live rep-collection RPC |

### Plan §1.4 Billing
| Plan says | Reality |
|---|---|
| Gapless INV-YY-NNNNNN per FY, allocated in the issuing txn | VERIFIED — format string confirmed (`INV-` || FY2 || 6-digit); atomic doc_counter upsert row-lock (no advisory lock needed); rollback test proves no gap |
| Immutable `public.invoice_snapshot` | VERIFIED — real table, append-only trigger + select-only grant, written by AFTER-INSERT trigger on invoice; plan claim correct here |
| A4 PDF export | PARTIAL — server-side pdfkit, A4, pagination, role-scoped RPCs, no-store headers, no vault leakage: all real. NO WATERMARK exists in the PDF renderer (the plan's watermark claim is true only of the draft HTML print sheet, components/invoice-sheet.tsx:7) |
| Payment allocations | VERIFIED — payment_allocation append-only, oldest-due-first guard |
| "office_record_payment" cash-or-bank | PARTIAL — that function is bank-only; cash is a second function office_record_cash; behavior matches MJ's 2026-11-17 cash/bank decision, attribution wrong |
| Refunds / SMS receipts | ABSENT both (verified by grep; the invoice notice text still promises SMS delivery that nothing sends) |
| Write-off maker-checker | PARTIAL — owner_writeoff_receivable is owner-only single-step; the approval machinery supports it but nothing consumes a write_off approval into receivable_writeoff; a manager cannot participate at all |

### Plan §1.5 Sales rep
| Plan says | Reality |
|---|---|
| Territory-scoped pins, route/due list | VERIFIED — my_route/due_list territory-scoped, 50-stop caps; "aspect-locked SVG projection" is PARTIAL: x and y scale independently, no cos(lat) correction (route/page.tsx:57–60) |
| 60-minute check-in validation | ABSENT everywhere — server code says so explicitly (operational_completion.sql:18–21, deferred as B-31c); client sends timestamps unconditionally |
| Offline-resilient IndexedDB outbox | BUILT, NOT WIRED — sealed AES-GCM store, queue, drain, rejection recovery all exist and are unit-covered; but `submit`'s only caller is an orphan module, `enqueue`/`startSync` have ZERO callers, every rep write goes direct via lib/rpc.ts; /app/outbox's "items are sent by themselves" copy is currently false; offline capture does not exist end to end |
| Visit notes, phone masking, device binding, commission, read-only orders | VERIFIED (mask_phone + reveal logged to control.phone_reveal; caps ≤ 50; device gate on every rep page) |
| Superseded bag/delivery/handover pages "still exist and still work" | STALE — all three are 10-line redirect stubs on main |

### Plan §2 Frontend surfaces
- 62 page routes; /office, /app, /salon, /shop all exist with the claimed views, plus /office/team AND /office/people (distinct, both real).
- WRONG: office first factor is email + password + mandatory TOTP AAL2 (no Google/OTP anywhere); salon is 6-digit email OTP (no magic link); "/invite/[token] the only page that creates a login" is false — /salon/signup is the second (stated in code).
- MISSING from reality: dashboard "anomaly digest" (0 hits anywhere); shop enquiry submission (both shop pages have no form).

### Plan §3 Backend security — every claim verified
- ~250 SECURITY DEFINER functions, all pin `search_path = ''` (grep-verified; catalog tests enforce). client_id idempotency sampled on 10 write functions — exceptions are set-semantics ops and master-data upserts (rated worth-considering).
- RLS enable+force counts equal in all 23 migration files (84=84); hosted catalog: 0 tables enabled-not-forced. Append-only forbid_mutation triggers on visit/stock_movement/payment/invoice/receipt/audit_event + sweep test. Hash chain verifies in tests AND on hosted (ok=true, 39 events). supplier_vault not in PostgREST published schemas (config.toml:13). Money: 1,442 `_paisa` columns, no float money.

### Plan §4 Tests — the section with the most errors
| Plan says | Reality |
|---|---|
| s4-orders-office-prove.test.ts | ABSENT, zero references |
| operational-completion.test.ts covers credit gates, discount approvals, invoice snapshots | WRONG-PLACE — it covers bulk-import replay, bank deposits, audit viewer, lot expiry, closure guards; credit/discount/snapshot tests live in orders/office-approvals/requests-portal/invoice-composer-signature suites |
| import-parser.test.ts (zip-bomb, VBA, formula filtering, BOM) | ABSENT. Real: sheet-import.test.ts — BOM yes; zip-bomb/VBA do not exist anywhere; formula handling fail-closed only |
| invoice-pdf.test.ts (watermark, pagination, leakage) | PARTIAL — pagination and leakage tested; no watermark test and no watermark implementation |
| route-map.test.ts | ABSENT, and no route-map lib exists |
| (implied small suite) | ~1,248 `it(` blocks across 69 db test files — the "67 tests" figure in adjacent planning docs is wrong ~19x; CI runs 10 required checks, not 7; the e2e-stack job really runs Playwright against a real local Supabase stack (office suite), while the rep e2e job runs without a stack |

## 3. Hosted state — new facts (read-only MCP, project nwxidylbfeciungrqdkm)

1. The vault foundation migration `20261121150000_vault_suppliers.sql` (merged to main in PR 137) is NOT applied to the hosted project: absent from the applied list and `vault_api` holds 0 functions. The repo's newest migration is 20261122120000, and hosted is applied through exactly that — so the repo↔hosted delta is one migration.
2. `control.verify_audit_chain()` on hosted: ok=true, 39 events, no bad seq.
3. Hosted catalog: 82 tables in the six app schemas, 0 with RLS enabled but not forced; 320 app functions.
4. Supabase security advisor: 11 tables with RLS enabled and no policies (INFO — deny-by-default; mostly intentional system tables read via SECURITY DEFINER, but the four `public.storefront_*` tables deserve a look since /shop must read somehow — presumably through the published `storefront` schema); 205 WARNs for authenticated-executable SECURITY DEFINER functions — that is this repo's deliberate app.* RPC design with internal assert_* checks, not a defect, but the count shows the surface is wide.
5. Consequence: the orphan `office_bulk_import_catalogue` RPC exists AND is granted to authenticated on the hosted project. Internal authorization holds (office-only, tested), but an unadvertised write surface is callable; this upgrades orphan cleanup from tidiness to hygiene.

## 4. Code-quality findings (skill priority order)

1. **Two parallel bulk-import implementations — delete one.** Wired sheet-import (strict parser, tested end-to-end incl. replay) vs orphan Gemini-ported path (office_bulk_import_catalogue + catalogue_import_batch + /api/import/parse + @kiran/shared BulkCatalogue schemas) that no page calls, with a looser parser (invents "General"/"Standard"), clashing caps (2000 rows/5 MB vs 500/2 MB), and duplicate CSV parsing. The code-judo move is deletion, not harmonizing: forward-only drop of the RPC + batch table + route + shared exports. MJ's call under change control.
2. **office/(shell)/stock/page.tsx is ~1,027–1,053 lines with 11 inline components** — the only file over the 1,000-line bar. Split GoodsInForm and RestockSuggestions first (self-contained), then the issue/return pair, shared fetch/types into lib/stock.ts.
3. **Two renderers for one invoice document** (invoice-sheet.tsx HTML + invoice-pdf.ts 626-line renderer) — the PDF is authoritative; the HTML sheet drifts toward dead weight (and it is the only place a watermark exists).
4. **Restatement debt from the forward-only regime**: the invoice INSERT appears 4x across deliver/finalise_delivery redefinitions; the "3rd delivered order → active_regular" rule 6x; app.deliver's ~100-line body verbatim twice; 20261122020000 bundles 9+ unrelated features into 1,426 lines — which is exactly how stock_lot slipped past its own review verdict. Cheapest mitigation: one-line pointer comments at superseded copies.
5. **Duplicated UIs**: route management implemented twice (route/page.tsx + rep-day.tsx over the same RPCs); the 6-digit email-code sign-in triplicated (components/email-code.tsx vs app/login vs salon/login inline — a shouldCreateUser prop would delete two copies); deliveries/page.tsx mixes delivery approval with a second pending-stock approval workflow.
6. **Dead code**: app.my_orders (no UI caller), lib/outbox/submit-feedback.ts (no importer), startSync (no caller), bag leftovers in rep-day.tsx (unused _bag state, a banner that can never trigger). The create_order refuse-all tombstone and rep_deliver tombstone are NOT dead code — they are documented refusal paths with attack tests; leave them.
7. **Boundary/type cleanliness**: DB has a real order_status enum; TS uses status: string in the order pages — a typo'd filter compiles. packages/shared is half-real (rpc-contract entries for functions that mostly do not exist on main). config.toml:18 claims a Range-header cap that no code implements — fix the comment or ship the control (audit doc already flags it).
8. **Unwired offline layer** (rep.md claim 5): the single largest claim-vs-reality gap; either wire it (P1-09 tasks 6–9) or change the copy and log the NFR-01 deviation.
9. **API robustness nit**: /api/import/parse wraps nothing around wb.xlsx.load — a corrupt workbook is an unhandled 500, should be a 400.

## 5. Plan corrections required before the plan is used again

BulkCatalogueImport (wrong name); "Excel .xlsx and CSV" (CSV-only on the wired path); batch/expiry "absent" (shipped, unwired, against B-46); watermark (absent from PDF); 60-minute check-in rule (absent everywhere); offline outbox "offline-resilient" (not wired); Google/OTP office login (email+password+TOTP); magic-link salon login (email OTP); "/invite the only login-creating page" (two); anomaly digest (absent); shop enquiry submission (absent); s4-orders-office-prove / import-parser / route-map test names (absent); operational-completion coverage attribution (wrong place); "67 tests" / "seven CI checks" (≈1,248 / 10); "aspect-locked" map (not locked).

## 6. What the plan got right

SECURITY DEFINER write boundary, pinned search_path, client_id idempotency, append-only ledgers with hash chain, vault isolation, paisa money, gapless numbering, invoice_snapshot, credit gate, maker≠checker DDL, signatures, route/visit/commission/device flows, the four surfaces existing — the architecture section is trustworthy. The failure is in feature-level specifics and the test inventory, not in the architecture.

## 7. Approval bar (skill)

- Code (sampled surface): no structural regression found in the security core; controls are test-enforced at catalog level; the flagged items are decomposition debt, duplication, and dead code — none silently weakens a control.
- Plan document: does NOT pass. It would let a reviewer certify coverage that does not exist (xlsx, watermark, 60-minute rule, wired offline) and mis-attribute tested behavior. Correct it against origin/main before any closure decision cites it.

## 8. Not verified / limits

- Nothing executed: db:test (B-64 baseline gate still open — the "4,595 pass / 12 fail" figure in adjacent plans remains unverified), e2e, typecheck, lint were not run in this review.
- Static reads of origin/main 0a5246e + hosted metadata only; hosted queries returned counts/status, never row data (no supplier or personal data touched).
- Advisor WARN count is generic posture, not a finding against the repo's permission matrix.
- Test tallies are static grep counts (it.each may shift exact numbers).