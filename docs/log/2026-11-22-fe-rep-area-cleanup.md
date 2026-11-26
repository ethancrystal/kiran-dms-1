# 2026-11-22 07:55 PKT · AutoClaw (MJ's session agent) · AutoClaw runtime · feat/rep-area-cleanup · TASK

**Task:** P1-47 (alignment slice C3, section 5 of the frontend-backend alignment plan docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md; areas: retiring the bag, rep delivery and cash handover surfaces in apps/web/app/app with redirects, removing the money-handling section from the rep salon page, the affected rep PWA e2e journeys, docs/ACTIVITY.md section 12 row P1-47, this entry; no database change)

**What / why:** MJ's sequential cluster build continues after Phase B (P1-44), slice C1 (P1-45), slice C2 (P1-46) and the integration-plan adoption (PR 139). Slice C3 finishes the 2026-11-20 ruling in the rep area: the dashboard links are already hidden on main (docs/log/2026-11-20-hermes-rep-order-notes.md) but the bag, rep delivery and cash handover pages remain URL-reachable, and the rep salon page still carries money handling. The slice retires those surfaces behind redirects, keeps the rep's read-only and Order Notes surfaces untouched, keeps every database control intact (no migration, no function change), and leaves lib/outbox untouched - the offline wiring is P1-09 and slice C5's claim, not this one. Scope guard: /app/commission stays (the ruling removes money handling, not the rep's own commission view); check-in and out, route, notes, Order Notes, salons and the outbox page are untouched.

**Evidence:**
- git worktree add -b feat/rep-area-cleanup C:/Users/moizjmj/K/.worktrees/rep-cleanup origin/main: exit 0; origin/main tip 0dad9f714e6f6c91c8c3ffa711ef932b3e59ef7f.
- node scripts/activity-log-check.mjs origin/main and node scripts/agent-preflight.mjs after this commit: results in the continuation.
- Not run: lint, typecheck, tests, build - no code exists yet; the executor records its real results in the continuation, and CI runs the full set on the opened pull request. Nothing pushed.

**Next / needs:** the executor reads the ruling and the affected pages first, retires the routes with redirects, updates the affected rep PWA journeys to assert the new behaviour (never deleting or skipping a test - the behaviour changed, the tests follow), runs install, typecheck, lint and build, and records everything; the reviewer verifies; the matrix rows are re-pointed after the P1-44 matrix pull request merges; MJ's merge approvals in order (PR 136, then 134, then 139, then the feature PRs).

Security checklist:
[x] RLS enabled and forced; policies and role x table tests (H-13) - n/a, no database object touched
[x] Append-only respected (H-06, H-07) - n/a, no write path changed
[x] Mutations via SECURITY DEFINER functions (H-08) - n/a, no rpc surface added or removed
[x] Audit trigger and hash chain (H-17) - n/a
[x] No vault, supplier or cost data outside vault (H-01, H-05) - n/a
[x] No secrets or real personal or supplier data in the diff (H-02, H-03, H-20) - checked at the executor's and reviewer's passes
[x] Governance powers owner-only and AAL2 (H-15) - the database keeps every control; only rep-facing UI is retired
[x] No control weakened, skipped or temporarily disabled (H-16) - the retired pages call no function after this change; nothing is bypassed
[x] Docs match code; deviations logged (H-25) - the ruling is already recorded; this entry records the UI completion of it
[x] Tests actually run; real results recorded (H-23, H-24) - the executor's continuation records exactly what ran and what did not

Continuation 2026-11-22 08:13 PKT - executor pass (AutoClaw, branch feat/rep-area-cleanup)

What / why: alignment slice C3 completed per MJ's 2026-11-20 ruling (ruling 1 in docs/log/2026-11-20-mj-rep-scope-stock-investors.md: no bag, no rep delivery, no rep money handling) and section 5 row C3 of docs/plans/will-be-implemented/2026-11-21-frontend-backend-alignment.md. Four rep pages were replaced by the smallest server-side redirect to /app (the Next redirect() call in a server component; the dashboard links had been hidden since docs/log/2026-11-20-hermes-rep-order-notes.md):

- apps/web/app/app/stock/page.tsx (the bag and incoming stock)
- apps/web/app/app/deliveries/page.tsx (My deliveries; the rep's delivery submissions and signature capture)
- apps/web/app/app/handovers/page.tsx (the cash handover acknowledgement and the rep's cash position)
- apps/web/app/app/orders/[id]/deliver/page.tsx (the Deliver page; app.rep_submit_delivery)

With the retired flow, the read-only orders list apps/web/app/app/orders/page.tsx lost its Deliver this order link, its pending-submission waiting state and its my_submissions read (code that only served the retired Deliver page); the list itself stays. The rep salon page apps/web/app/app/salons/[id]/page.tsx lost the rep-mode MoneySection (Record payment) and keeps the read-only MyCollections list (REP-09). The dashboard comment on apps/web/app/app/page.tsx was updated from "pages still work, reach them by URL" to the retirement. No component file became fully unimported: Acknowledgement and ListCapNote are still used by office pages and reminder-log, MyCollections is still used by the salon page, and the shared MoneySection keeps its office mode, so no component was deleted. Untouched: day (check-in and out), route, order-notes, cards, commission, account, outbox, the salons list and new salon page, receipts, login, the layout gate, lib/outbox, lib/rpc.ts, supabase/ (no migration, no function change), and every office surface (the office keeps its own /office/handovers and /office/deliveries, lib/office-nav.ts lines 28 and 44).

Rep PWA e2e journeys changed: none. apps/web/e2e (the Playwright rep PWA suite; playwright.config.ts testDir ./e2e) has no journey that visits /app/stock, /app/deliveries, /app/handovers, /app/orders, the Deliver subpage or the salon money section; the only /app URL any spec visits is /app/login (rep-login.spec.ts lines 7 to 47), and the money- and delivery-word matches there are outbox RPC names and office reminder paths (office-gaps.spec.ts), not page visits. So no spec was edited, none was deleted and nothing was skipped; the assertion "the redirect lands on /app" is carried by the server check below instead.

Evidence:
- pnpm install: exit 0, done in 46.1 s (276 packages, cache reused).
- pnpm agent:preflight: exit 0, PREFLIGHT OK on feat/rep-area-cleanup, worktree clean, run before the edits.
- pnpm typecheck: exit 0 (apps/web and packages/import). This also proves the removed identifiers (DELIVERABLE, waiting, Submission, paid, the salon page's MoneySection) have no remaining references in app code.
- pnpm lint (biome ci): exit 0, 42 warnings and 38 infos, none of them in the eight touched files (filtered the output for the touched paths: no findings); the warnings are pre-existing fixtures elsewhere and were not touched.
- pnpm -C apps/web build: exit 0. The four retired routes and the kept /app routes are present in apps/web/.next/app-path-routes-manifest.json.
- Redirect behavior on the real production build: next start on 127.0.0.1:3111 (no Supabase env in this shell, so the proxy gate passes requests through; the middleware's own sign-in gate is a separate, pre-existing layer). Every retired URL (stock, deliveries, handovers, orders/[id]/deliver) answered with the Next NEXT_REDIRECT instruction in the streamed body and none of the retired page's content (the string "In my bag" is absent), so a signed-in browser lands on /app and the retired UI never renders. Recorded as observed: the streamed client layout makes Next answer HTTP 200 and carry the redirect in the RSC payload rather than a 307 status line. The kept /app/orders served without the Deliver link.
- First commit: b668fc37eb31bc499d11c59ed62162833bf3d7a8 (8 files, 42 insertions, 850 deletions; docs/ACTIVITY.md row P1-47 inserted immediately after the P1-39 row).

Not run:
- pnpm -C apps/web test:e2e (the rep PWA Playwright suite): no Playwright browsers are installed (no ms-playwright cache under the user profile, no USERPROFILE .cache ms-playwright, no node_modules .local-browsers); browsers were not downloaded per instruction. CI runs this suite.
- The browser-level landing on /app after hydration: no local browser; what ran is the production-server body check above.
- The e2e-stack suite: needs a local Supabase stack; not run here.

Known consequence, outside this slice's boundary: e2e-stack/office.spec.ts drives the retired rep surfaces by URL (the handover read around line 425, the delivery journeys around lines 630 to 661, 688 to 724, 785 and 1410 to 1447, the bag journeys around lines 1655 and 2089, with /app/orders steps at lines 363, 524, 630, 633, 688, 723, 785 and 1410) and its assertions on those steps will fail once these redirects land. Re-pointing them was not attempted: they exercise office and database flows that still exist (delivery approval, stock custody, commission) while the rep UI actor is retired, so rewriting them would change what they test, and the matrix re-pointing is the plan's named follow-up (row C3; the claim entry ties it to the P1-44 matrix pull request). The brief scopes this slice's e2e edits to apps/web/e2e.

Ambiguity left standing (kept, not guessed):
- /app/orders, the read-only territory orders list, stays. It is not named in the ruling's kept list and not in the plan row C3 touch list; it is read-only and still linked from the dashboard, but it mainly served the delivery flow it no longer serves. MJ decides in a follow-up whether it stays, narrows or goes.
- apps/web/app/app/receipts/[id]/page.tsx (kept read-only surface) still links "Back to your payments" to /app/handovers, which now redirects to /app; left untouched because the brief lists receipts among the surfaces to keep untouched. With the Record payment form gone, /app/receipts/[id] has no UI entry point and is reachable by URL only.

Security checklist (tick honestly):
[x] No database object touched: no migration, no supabase/ edit, no function change (H-13, H-08, H-17 not applicable)
[x] No control weakened: the retired pages called app.* reads and writes; they now call nothing, and the database functions and grants are unchanged (H-16)
[x] Append-only respected (H-06, H-07 not applicable; no write path changed)
[x] No vault, supplier, cost or real personal data in the diff (H-01, H-02, H-03, H-05, H-20)
[x] Docs match code: this entry records the retirement and ACTIVITY section 12 carries row P1-47 (H-25)
[x] Tests actually run; real results recorded (H-23, H-24): the six commands above with exit codes; the not-run list says exactly what did not run and why

Continuation 2026-11-22 14:46 PKT - executor fix pass (AutoClaw, branch feat/rep-area-cleanup)

What / why: the independent review passed slice C3 as ruling-faithful but withheld VERIFIED for one owed item: the e2e-stack office browser journeys still drove the retired rep routes and would fail the branch's required office browser check in CI. This pass re-points them, against MJ's 2026-11-20 ruling (ruling 1 in docs/log/2026-11-20-mj-rep-scope-stock-investors.md) and commit b668fc3 (the four rep pages are unconditional redirects to /app).

Journeys rewritten (the office workflow kept, driven against the office surfaces that still exist):

- "the office delivers the confirmed order from its order page and records the payment (D-32, A-18)" (was "the rep submits its assigned order and the manager approves it; the invoice appears for both (D-32)"): the office opens the card order from its Orders row, delivers it through the order page's Deliver from a warehouse form (app.office_deliver: warehouse, quantity, Received by, then the salon signs - the acknowledgement has no Skip control), and asserts the delivered status, the invoice on the order page and the notice; the office then records the payment on the salon page (Amount (Rs), Record payment) and reads the balance reach Rs 0 and survive a reload; the rep's phone keeps one honest read, the territory list's delivered row with no buttons. Coverage removed with the retired flow: the rep's submission and its Waiting-for-approval states, the rep's read of the approval and invoice on My deliveries, and the rep salon page's Record payment section.
- commission journey (P1-22): the rep's hand-over-and-approve step is replaced by the office making its own one-unit direct order for the journey salon (total Rs 1,500, distinct from the card order's Rs 3,000 so the Orders row is unambiguous) and delivering it from the order page; the invoice is issued at once and stamped at the set rate, so the owed figure, the invoice line, the payment and its reversal are asserted as before. The rep's /app/commission read (a kept surface) is unchanged. Title updated to "an office-delivered invoice earns at it".
- J8 end-to-end journey (P1-25): the stock issue step becomes propose-and-cancel: the owner proposes 2 units to Rep One's bag (within CTL-05), the page says nothing moves, and the owner cancels it with a reason - with the rep count retired, cancelling is the only way a pending issue resolves. The rep's blind count, its bag line and the confirmed row are replaced by the /app/stock redirect assertion next to the kept /office/stock gate refusal. Warehouse arithmetic reworked (J8_WAREHOUSE_LEFT 10 - 3 = 7; the issue never moves stock now). Title updated to "a stock issue proposed and cancelled by the office".

Journeys replaced (the subject was retired rep behaviour; each asserts the redirect lands on /app and names what coverage was removed):

- "the retired rep delivery surfaces redirect to Today (MJ 2026-11-20, ruling 1)" (replaces "a rejected submission keeps its history and its goods wait until the office returns them (D-32)"): /app/deliveries and a Deliver-subpage URL (any order id; the page is an unconditional redirect) land on /app. Removed coverage, named: the rep's read of a rejection and its reason, the rep's re-hand-over, and the office's unsettled-goods return to the bag - whose only producer was the retired Deliver page, so no honest journey can drive it.
- "the retired rep bag and handover surfaces redirect to Today (MJ 2026-11-20, ruling 1)" (replaces "delivery-approval boundary: a rep's submission writes no invoice or sale; only the office's approval does, once (D-32, P1-25)"): /app/stock and /app/handovers land on /app. Removed coverage, named: the submission-writes-nothing invariant (no submission can exist; app.office_deliver writes the delivery, the sale and the invoice in one transaction, asserted by the rewritten journey above) and the database-side refusals of app.office_approve_delivery (the rep's own identity 42501, an unsigned submission 55000, a replay 55000) - the database functions are unchanged and unreachable by any UI journey.
- inside the kept slice-1 salon journey, the CTL-03 block (the rep read its Rs 0 cash position and empty handovers list on /app/handovers) becomes the redirect assertion; the office-side counting surface stays covered by the PAY-05 Cash-handover journey below it.
- inside the kept P1-29 journey, the bag-return step becomes propose-and-cancel like J8 (R11 constants re-derived: the warehouse keeps 7 - 3 = 4 units, the count one short is 3, variance 1); the rep's confirm, its bag and warehouse lines are replaced by the /app/stock redirect assertion. Title updated to "a bag return proposed and cancelled by the office".

Seed: no change. scripts/e2e-stack-seed.mjs was read end to end: the bag, its pending-delivery location and the 6 seeded units still feed office journeys (the J8 issue proposal targets the seeded bag; the office stock page lists the bag and its stock), the 12 portal units are INV-12's, and nothing in the seed fed only the retired journeys.

Receipts link fix: apps/web/app/app/receipts/[id]/page.tsx - both "Back to your payments" links now point at /app (they pointed at /app/handovers, retired; the redirect would have caught them, but the label misled). No other source file links a retired route: apps/web app, components and lib were searched for the retired paths, and the rep PWA suite (apps/web/e2e) has none, matching the 08:13 continuation.

Evidence:
- pnpm agent:preflight: exit 0 (PREFLIGHT OK, worktree clean) before the edits.
- pnpm typecheck: exit 0 (supabase tests tsconfig, then apps/web and packages/import), run twice (before and after the final title edit).
- pnpm lint (biome ci): first run exit 1 - one error, a format violation in apps/web/e2e-stack/office.spec.ts introduced by this pass; biome format --write on that one file fixed it; re-run exit 0 with 42 warnings and 38 infos, exactly the pre-existing baseline, none of them in the two touched files.
- pnpm -C apps/web build: exit 0.
- First commit: 480b57422d0eeb199401c6c49731c807a128bb86 (2 files changed, 145 insertions, 269 deletions). The docs commit that carries this continuation follows it; nothing pushed, merged or checked out.

Not run:
- The e2e-stack suite itself: needs a local Supabase stack (Docker); this host has none, as recorded before. CI's office browser job runs the suite on the pushed head and is the proof this pass owes.
- pnpm -C apps/web test:e2e (the rep PWA suite): no Playwright browsers installed locally; unchanged from the 08:13 continuation.
- pnpm db:test: no database change in this pass; not run.

Security checklist (tick honestly):
[x] RLS enabled and forced; policies and role x table tests (H-13) - n/a, no database object touched
[x] Append-only respected (H-06, H-07) - n/a, no write path changed
[x] Mutations via SECURITY DEFINER functions (H-08) - n/a, no rpc surface added or removed
[x] Audit trigger and hash chain (H-17) - n/a
[x] No vault, supplier or cost data outside vault (H-01, H-05) - n/a, synthetic test data only
[x] No secrets or real personal or supplier data in the diff (H-02, H-03, H-20) - checked; the diff holds test code and one link target
[x] Governance powers owner-only and AAL2 (H-15) - n/a, no governance surface touched
[x] No control weakened, skipped or temporarily disabled (H-16) - no test skipped, .only'd or deleted; the journeys removed assert behaviour the ruling retired, and each names what was removed
[x] Docs match code; deviations logged (H-25) - this continuation is the log; no doc claims a flow the code does not have
[x] Tests actually run; real results recorded (H-23, H-24) - the commands above with exit codes; the not-run list says exactly what did not run and why
