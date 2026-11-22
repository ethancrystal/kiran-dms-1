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
