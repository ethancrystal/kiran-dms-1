# Review - Frontend surfaces, auth & file-size audit (Kiran DMS)

Reviewed against: origin/main @ 0a5246e (local branch fix/roles-coverage-salon-refusal is stale; working tree not used).
Method: read-only git against origin/main only (`git ls-tree -r [-l]`, `git show`, `git grep -n`). Line counts are full counts incl. blank lines via `@((git show "origin/main:<path>")).Count` (equals wc -l for LF files). Byte sizes from `git ls-tree -l` blob sizes. Nothing was executed: no builds, tests, dev servers, or hosted services.

## 1. Route inventory - 62 page routes: VERIFIED

`git ls-tree -r --name-only origin/main -- apps/web/app` contains exactly 62 `page.tsx` (counted programmatically: 62).

- office (35): 33 under `office/(shell)/` - dashboard, approvals, audit, commission, deliveries, deposits, devices, handovers, investors, investors/[id], invoices, invoices/[id], orders, orders/[id], orders/[id]/invoice, people, products, products/upload, receipts/[id], receivables, reps, reps/[id], routes, salons, salons/approvals, salons/[id], settings, stock, stock/levels, team, territories, vault/suppliers, writeoffs - plus `office/login` and `office/mfa`.
- app / rep PWA (18): home, account, cards, commission, day, deliveries, handovers, login, order-notes, orders, orders/[id]/deliver, outbox, receipts/[id], route, salons, salons/[id], salons/new, stock.
- salon (4): home, login, signup, invoices/[id].
- shop (2): home, [slug].
- invite (1): [token].
- root (1): landing page - links to /app, /salon/login, /office; shows whether Supabase env is configured (apps/web/app/page.tsx).
- offline (1): /offline, links to /app/outbox (apps/web/app/offline/page.tsx).

API: 3 `route.ts` (api/cron/reminders, api/import/parse, api/invoices/[id]/pdf). Non-page: sw.ts, manifest.ts, layouts/loading/error/not-found files.

## 2. Plan-claimed views

| Claim | Verdict | Evidence (origin/main paths + lines) |
|---|---|---|
| /office dashboard: receivables ageing, anomaly digest, approvals queue | PARTIAL | `office/(shell)/page.tsx` (380 lines): approvals summary card fed by `office_pending_approvals` RPC (line 48) with "Decide them" link to /office/approvals (lines 171, 177). Receivables ageing is NOT on the dashboard - dashboard only links it (line 352); ageing lives on `office/(shell)/receivables/page.tsx` (comment line 40: "Receivables ageing (PAY-07, doc 09 SS9)... app.office_receivables_ageing"). Anomaly digest ABSENT: `git grep -i anomaly` over apps/web AND supabase on origin/main returns 0 hits. |
| /office/products | VERIFIED | office/(shell)/products/page.tsx (+ products/upload/page.tsx, products/online-shop.tsx component). |
| /office/stock | VERIFIED | office/(shell)/stock/page.tsx + stock/levels/page.tsx. |
| /office/orders | VERIFIED | orders/page.tsx + orders/[id]/page.tsx + orders/[id]/invoice/page.tsx. |
| /office/team vs /office/people | VERIFIED - both exist, distinct purposes | team/page.tsx lines 28-31: "People and their status. Doc 06 SS2: users are governance, owner-only at AAL2 (H-15)... who adds their profile here (app.owner_create_user)" (rpc call at line 182). people/page.tsx lines 35-39: "People (D-39...): the owner or a manager invites reps and salons, revokes unused links, and suspends or reactivates... Owners and managers are not invited here; the owner adds them on Team". |
| /app/route | VERIFIED | apps/web/app/app/route/page.tsx. |
| /app/salons/[id] | VERIFIED | apps/web/app/app/salons/[id]/page.tsx. |
| /app/stock | VERIFIED | apps/web/app/app/stock/page.tsx. |
| /app/outbox | VERIFIED | apps/web/app/app/outbox/page.tsx (+ lib/outbox/* support modules). |
| /salon | VERIFIED | apps/web/app/salon/page.tsx (750 lines). |
| /salon/invoices/[id] | VERIFIED | apps/web/app/salon/invoices/[id]/page.tsx. |
| /shop | VERIFIED | apps/web/app/shop/page.tsx + shop/[slug]/page.tsx. |

## 3. Auth

| Claim | Verdict | Evidence |
|---|---|---|
| Office access "Google/OTP + mandatory TOTP MFA AAL2" | PARTIAL - TOTP MFA + AAL2 verified; first factor is WRONG (it is email+password, not Google/OTP) | office/login/page.tsx line 19 `signInWithPassword` (email + password, minLength 12); line 6 comment "Owner / manager sign-in: email + password, then mandatory TOTP (SEC-02, doc 06 SS3)". `git grep "signInWith" origin/main -- apps/web` shows no Google OAuth anywhere. TOTP enrol/verify: office/mfa/page.tsx (getAuthenticatorAssuranceLevel lines 28-29, enroll line 60). AAL2 gate: office/(shell)/layout.tsx line 20 `if (current !== "aal2") redirect("/office/mfa")` - covers all 33 shell pages; api/invoices/[id]/pdf/route.ts line 38 also checks `session?.aal !== "aal2"`. e2e corroboration: e2e-stack/office.spec.ts line 157 (owner password+TOTP test). |
| Salon portal "email OTP / magic link" | VERIFIED as email OTP (6-digit code); magic link ABSENT | salon/login/page.tsx lines 37-39 `signInWithOtp` (shouldCreateUser:false), line 69 `verifyOtp { type: "email" }`; typed 6-digit code UI, resend cooldown (AUTH-16 comments). |
| Rep device approval | VERIFIED | Rep login: email OTP, shouldCreateUser:false (app/login/page.tsx line 25; comment lines 7-9: "The device gate still binds the rep to one approved phone (SEC-03)"). Per-install device id sent as `x-kiran-device` on every request (lib/supabase/browser.ts lines 10-13, 39). Writes refused unless `session.device_status === "approved"` (lib/outbox/gate.ts line 64; refusal strings lib/outbox/classify.ts line 13). Office approves devices at /office/devices (lib/office-nav.ts line 56) + dashboard "phones waiting for approval" tile. |
| "/invite/[token] the only page that creates a login" | WRONG - two pages create logins | invite/[token]/page.tsx lines 34-35: "One of the two pages that create a login (D-39, spec section 3; the other is the salon sign-up page, MJ 2026-11-09...)". Creation happens in EmailCode with `shouldCreateUser: true` (components/email-code.tsx lines 11-12, 31-34), used only by /invite/[token] and /salon/signup. All other sign-ins keep shouldCreateUser:false: app/login/page.tsx line 25, salon/login/page.tsx line 39, lib/use-code-resend.ts line 14 (default false). Redeem path: rpc `redeem_invitation` (invite page line 139) and rpc `salon_apply` (salon/signup/page.tsx line 90). |

## 4. File-size audit (largest .ts/.tsx under apps/web, e2e-stack excluded)

Top 20 by blob size (lines = full count incl. blanks):

| Lines | Bytes | File |
|---|---|---|
| 1053 | 41346 | apps/web/app/office/(shell)/stock/page.tsx |
| 850 | 30044 | apps/web/app/office/(shell)/products/page.tsx |
| 750 | 29040 | apps/web/app/salon/page.tsx |
| 687 | 25806 | apps/web/app/office/(shell)/salons/[id]/page.tsx |
| 629 | 22930 | apps/web/app/office/(shell)/investors/[id]/page.tsx |
| 626 | 23029 | apps/web/lib/invoice-pdf.ts |
| 514 | 19169 | apps/web/app/office/(shell)/orders/[id]/page.tsx |
| 484 | 20984 | apps/web/app/office/(shell)/settings/page.tsx |
| 472 | 19075 | apps/web/components/order-form.tsx |
| 456 | 21428 | apps/web/app/office/(shell)/deliveries/page.tsx |
| 452 | 17856 | apps/web/lib/sheet-import.ts |
| 445 | 17019 | apps/web/app/office/(shell)/people/page.tsx |
| 430 | 14549 | apps/web/app/office/(shell)/reps/[id]/page.tsx |
| 413 | 17087 | apps/web/app/office/(shell)/routes/page.tsx |
| 408 | 17031 | apps/web/app/office/(shell)/orders/page.tsx |
| 407 | 15952 | apps/web/app/office/(shell)/stock/levels/page.tsx |
| 400 | 14451 | apps/web/app/office/(shell)/products/online-shop.tsx |
| 396 | 15442 | apps/web/app/office/(shell)/products/upload/page.tsx |
| 380 | 17214 | apps/web/app/office/(shell)/page.tsx |
| 376 | 13760 | apps/web/app/office/(shell)/handovers/page.tsx |

- Over 1000 lines: exactly 1 file - office/(shell)/stock/page.tsx (1053 lines / 41346 bytes).
- 500-1000 borderline: 6 files - products 850, salon 750, salons/[id] 687, investors/[id] 629, invoice-pdf.ts 626, orders/[id] 514.
- Note: apps/web/e2e/outbox-gate.spec.ts (305 lines) also appeared in the raw top-20; excluded as a test spec (the parallel apps/web/e2e dir, not e2e-stack).
- Claimed sizes check out: stock 41346 B (ca. 40.4 KiB, claimed 40KB), salon/page 29040 B (ca. 28.4 KiB, claimed 28KB), products/page 30044 B (ca. 29.3 KiB, claimed 29KB).

## 5. e2e spec counts

- apps/web/e2e-stack: 6 `.spec.ts` (counted programmatically): office, overviews, p130-screens, rep-detail-documents, roles-coverage, sheet-upload.
- Separate directory apps/web/e2e holds 17 more `.spec.ts` (completion, list-cap-note, office-gaps, outbox-access/classify/crypto/drain/gate/history/queue/signout, phase-b-workflows, rep-login, salon-login, salon-signup, time, ux-basics). If a plan claim says "N e2e specs" referring to e2e-stack only, the number is 6.

## 6. packages/shared on main

Exists and is real code (not a placeholder):
- packages/shared/package.json: `@kiran/shared`, private, zod ^4.6.7, typescript ^5.9.3.
- src/index.ts re-exports rpc-contract.ts, schemas.ts, types.ts.
- src/rpc-contract.ts: typed `AppRpcMap` (my_session, rep_check_in/out, log_visit, add_salon_note, record_demand, ...).
- src/types.ts: Role, UserStatus, DeviceStatus, Session, SalonStage, OrderStatus, CardStatus, ... 
- src/schemas.ts: zod schemas (UuidSchema, PositivePaisaSchema, UnitSchema, BulkCatalogueRowSchema, ...).
- Consumed by the shop pages: `import type { StorefrontProduct } from "@kiran/shared"` (shop/page.tsx line 3, shop/[slug]/page.tsx line 4).

The repo-root CLAUDE.md text "packages/shared - Planned, not built yet (first needed by the offline PWA, P1-09; P1-02 parts a and b shipped without it)" is STALE vs origin/main.

## 7. Quality flags

1. Worth considering - apps/web/app/office/(shell)/stock/page.tsx (1053 lines): the stock area plus 11 inline components in one file (useKey:69, Stock:83, FormError:356, AddWarehouse:364, BagLimit:403, AddBag:462, OpeningStock:523, PostAdjustment:629, IssueForm:661, ReturnForm:765, GoodsInForm:869, RestockSuggestions:984). Extract forms into modules; only file above the 1000-line threshold.
2. Worth considering - the 6-digit email-code sign-in form is triplicated: components/email-code.tsx (the shared one), app/login/page.tsx (inline send/verify/resend/"use a different email"), salon/login/page.tsx (same pattern inline, own digitsOnly at line 9 vs email-code.tsx line 8). app/login and salon/login differ from EmailCode only in shouldCreateUser:false; they could take a prop. Today only the resend hook (lib/use-code-resend.ts) is shared.
3. Record only - the root landing page publicly announces backend config state: "Connected to the Supabase backend." or which NEXT_PUBLIC_* vars to set (apps/web/app/page.tsx). Harmless but discloses stack/config status to any visitor; consider a neutral message.
4. Not found in spot checks: hardcoded figures or fake success messages. The office dashboard computes nothing itself, reads DB RPCs/tables, and shows a LOAD_FAILED banner plus console.error on read failures (office/(shell)/page.tsx lines 17, 69-77); salon signup surfaces the RPC refusal verbatim (salon/signup/page.tsx line 115). Spot check only - not an exhaustive sweep.

## 8. Not verified / limits

- Static read of origin/main only; no execution (no dev server, DB, or Playwright run).
- "Anomaly digest" absence is established by name search (`anomaly`, `digest`) over apps/web and supabase on origin/main plus the office nav (lib/office-nav.ts); a differently named surface could exist but nothing matched.
- Shop "enquiry submission": judged ABSENT because grep over apps/web/app/shop for enquir/inquiry/mailto/contact/interest/message found only the "Price on inquiry" strings (shop/page.tsx:95, shop/[slug]/page.tsx:86) and error setters - there is no submission form on either shop page; the detail page instead points approved salons to the Salon Portal (shop/[slug]/page.tsx line ~118).
- Line counts include blank lines (equivalent to wc -l); a different counting convention would shift every number slightly but no threshold verdict would change.