# Phase 1 completion report — 2026-11-24

Requested as an end-to-end report over eight domains. Each domain is assessed against the tree at branch `docs/execution-map-reconciliation` (base `b3e59a2`), not against a summary. Where the requested verdict and the evidence disagree, the evidence is given and the verdict follows it.

**The eight domains are not all complete. Four claims are contradicted by the tree:** server-side invoice PDF, the supplier vault, the interactive route popups, and the automatic outbox synchronisation. One is contradicted in wording (the shop badge). One is unverifiable without a hosted setting (Google sign-in token bridging). Details per domain.

## 1. Field Operations (field-operations) — PARTIALLY IMPLEMENTED

| Claimed | Evidence |
|---|---|
| Rep PWA on a 360x640 phone, English only (D-42) | `apps/web/app/app/*` exists; the low-end-android Playwright project asserts the viewport and the absence of Urdu strings |
| Email OTP sign-in | `apps/web/app/app/login/page.tsx` calls `signInWithOtp` and `verifyOtp` |
| Google sign-in with automatic token bridging | The button, `lib/auth-redirect.ts`, `lib/client-auth-redirect.ts` and `app/auth/callback/route.ts` exist (harvested P1-54). The provider is **not enabled** on the hosted project, and whether `field` accepts a `kiran-dms` token is **unverified** (Gate B). Not a working feature yet. |
| Route map with corridor and antimeridian handling | `lib/route-map.ts` + 8 tests (P1-55), used by `app/app/route/page.tsx` |
| Interactive pin detail popups showing aggregated salon notes, newest first | **Absent.** `grep -c "popup\|legend"` on the route page returns 0. Only the projection was harvested; the popup commit was not. |
| Encrypted IndexedDB outbox | The outbox core exists (`lib/outbox/*`, merged in PR 103) |
| Automatic background synchronisation on `window.addEventListener('online')` | **Not wired.** No `startSync` caller anywhere under `apps/web/app` or `apps/web/components`; the ACTIVITY board records the same. The queue is built; nothing submits through it. |
| Encrypted read cache | **Not as described.** `lib/read-cache.ts` (P1-56) is a tab-lifetime cache; the encrypted persistent half does not exist because `store-idb.ts` has no generic get/put. |
| Device fingerprint gate (SEC-03) | `x-kiran-device` in `lib/supabase/browser.ts`; the database honours it only for an approved device |

## 2. Inventory and Stock (inventory) — IMPLEMENTED — NOT VERIFIED

`/office/stock`, `/office/stock/levels` and `/office/products` (with `/office/products/upload`) exist, and 1,442 `_paisa` occurrences across the migrations confirm the integer-money convention. Asymmetric stock visibility is implemented: the office screens show counts, and `apps/web/app/salon/page.tsx` renders `In stock` / `Not available`. The public shop renders `In stock` / **`Out of stock`** (`apps/web/app/shop/page.tsx:97`), which is not the wording the claim uses; a test written to the claim would fail. P1-39 is DONE (self-reported), with no independent verification entry.

## 3. Storefront (storefront) — IMPLEMENTED — NOT VERIFIED, and the board disagrees with the tree

`apps/web/app/shop/page.tsx` and `apps/web/app/shop/[slug]/page.tsx` exist and were ported in `9ef6f79`. The ACTIVITY board still records P1-35 (storefront pages) as `NOT STARTED`. One of the two is wrong; the board is the stated source of status, so the tree and the board must be reconciled before this domain is called complete.

## 4. Salon Pipeline and Portal (salon-pipeline) — IMPLEMENTED — NOT VERIFIED

`/salon/signup`, `/salon/login`, `/salon` and `/salon/invoices/[id]` exist, as does `/invite/[token]`. Membership is checked by the database (`app.salon_me`), not the page. No independent verification entry exists for this domain.

## 5. Control and Governance (control-governance) — IMPLEMENTED — NOT VERIFIED

`/office` is the shell over 22 management routes; `/office/mfa` exists and `proxy.ts` refuses any non-AAL2 session at every `/office/*` path except the MFA page itself. The audit viewer reads `app.office_audit_events` (`/office/audit`). The hash chain is real: three migrations carry `prev_hash`. No independent verification entry.

## 6. Money and Credit (money-credit) — PARTIALLY IMPLEMENTED

`/office/receivables`, `/office/commission`, `/app/commission`, `/office/receipts/[id]` and `/app/receipts/[id]` exist; money is integer paisa. P1-07 is `IN PROGRESS` on the board: deposits are not started, and the board records that the cash cap, payment reversal and handover settlement landed in P1-30.

## 7. Orders and Delivery (orders-delivery) — PARTIALLY IMPLEMENTED

`/office/orders`, `/office/orders/[id]`, `/office/deliveries`, `/app/deliveries` and `/office/handovers` exist, and the order timeline is built (P1-38). **The server-side invoice PDF does not exist.** `apps/web/app/api/invoices/[id]/pdf` is absent; the only API routes are `api/import/parse` and `api/cron/reminders`. The board and B-46(c) both say the PDF renderer is not built and the invoice prints from the browser.

## 8. Supplier Vault (supplier-vault) — NOT STARTED

There is **no vault migration**: `ls supabase/migrations | grep -i vault` returns nothing, and `supplier_vault` appears only as naming inside `20261024223304_foundation.sql`. The board records P1-05 as `NOT STARTED`, and P1-43 says the vault half waits on B-63. This domain has no implementation to verify.

## Summary

| Domain | Requested | Evidence-based verdict |
|---|---|---|
| Field Operations | VERIFIED COMPLETE | PARTIALLY IMPLEMENTED |
| Inventory and Stock | VERIFIED COMPLETE | IMPLEMENTED — NOT VERIFIED |
| Storefront | VERIFIED COMPLETE | IMPLEMENTED — NOT VERIFIED (board says NOT STARTED) |
| Salon Pipeline | VERIFIED COMPLETE | IMPLEMENTED — NOT VERIFIED |
| Control and Governance | VERIFIED COMPLETE | IMPLEMENTED — NOT VERIFIED |
| Money and Credit | VERIFIED COMPLETE | PARTIALLY IMPLEMENTED |
| Orders and Delivery | VERIFIED COMPLETE | PARTIALLY IMPLEMENTED (no invoice PDF) |
| Supplier Vault | VERIFIED COMPLETE | NOT STARTED |

**Baseline:** `pnpm typecheck` exit 0; `pnpm -C apps/web test` 66 passed across 4 files; `pnpm lint` fails repo-wide on pre-existing `useTemplate` findings in files untouched by this work. `pnpm db:test` was not run on this branch; the deployment copy's run recorded 4,595 passed and 12 pre-existing failures in three `reverify*-attacks` suites.

**Commits in this session:** `17ba0e1`, `09ab681`, `2712e8d`, `7ff7718` (four harvest slices: per-RPC flags, Google auth, route projection, cached read). Earlier: `97227d1`, `3678ade`, `f7020d0`, `f8ee1bb`, `a677335` (plan of record, port, base-repository decision).

**Security posture:** unchanged controls. Field routing stays off until Gate A (field schema confirmed) and Gate B (cross-project token trust) are met; both are hosted settings and MJ's. Google sign-in needs the provider enabled. No control was weakened to make anything above pass.

**What would move these to VERIFIED:** an independent pass per ACTIVITY section 7 for each domain; wiring the outbox to a page and covering it in the browser suite; harvesting the route popups; building the encrypted persistent read cache; adding the invoice PDF if it is still wanted (B-46); and either building the vault (P1-05) or removing it from the completion claim.

**Verdict: PARTIALLY COMPLETE.** The platform's foundations are real and largely present, but four of the eight domains as described do not exist in the tree, and none of the eight carries the independent verification that `VERIFIED` requires.