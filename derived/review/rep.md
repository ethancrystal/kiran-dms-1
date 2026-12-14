# Sales rep PWA — verification against origin/main (0a5246e)

Read-only review, 2026-11-26. Every verdict cites origin/main paths and line numbers taken from `git grep -n` / numbered `git show`. Working-tree content ignored (stale, 154 behind). Plan rows quoted from untracked working-tree docs (`docs/plans/…`) only to state the claim wording; they are not committed state. Nothing was executed (no build/test/DB) — see "Not verified".

Verdicts: VERIFIED / PARTIAL (missing part named) / ABSENT / WRONG-NAME / plan row STALE.

## Claim 1 — Route & due list: VERIFIED, except "aspect-locked" = PARTIAL
- `app.my_route` — supabase/migrations/20261028080000_routes.sql:297-319: rep-scoped `r.rep_id = auth.uid()` (:315) plus territory filter `a.territory_id in (select app.my_territory_ids())` (:317); returns `s.lat, s.lng` for pins (:302). No LIMIT of its own, but stops are capped at 50 by `office_set_route` (:206-208) and `rep_add_stop` (:255-257). Later rewrites: 20261105100000_invitations_salon_approval.sql:380 (same territory predicate), 20261106050000_reorder_visible_stops.sql (hides stops whose salon left the rep's territories).
- `app.due_list` — routes.sql:160-185: rep sees own territories only (:174), cap 50 (:184).
- `app.rep_add_stop` — routes.sql:234-262: territory check (:244), today only (`app.karachi_today()`, :249), max 50 stops (:255).
- Page `apps/web/app/app/route/page.tsx`: calls `my_route`/`due_list`/`rep_add_stop`/`rep_reorder_route` (:142-144, :182, :185); refuses unapproved phones (:137-140).
- Map: `RouteMap` :37-106, SVG `viewBox="0 0 600 300"` (:71), pins only for stops with lat/lng (:38), dashed sequence polyline (:62-63, :72-74).
- Projection :57-60: `x = 40 + ((lng-minLng)/lngSpan)*520`, `y = 260 - ((lat-minLat)/latSpan)*220` — x and y scale **independently** (520px per lngSpan vs 220px per latSpan, spans floored at 0.005°). No shared scale, no cos(lat) correction → geographic aspect is NOT preserved. The phrase "aspect-locked" appears in no plan document (grep over docs/plans). Verdict: SVG projection exists; aspect-lock absent → PARTIAL on that sub-claim.

## Claim 2 — Check-in / check-out / force close: VERIFIED
- `app.rep_check_in` current body: 20261122020000_operational_completion.sql:22-67 (restated "unchanged", H-09); replay-safe (:39-41); an earlier open day blocks (:43-45); stores `p_at_client`, lat/lng unconditionally (:63-64). Optional bag count: 20261118120000_rep_day_no_bag_count.sql:6-50.
- `app.rep_check_out`: 20261118120000:53-70 — today's day, must be open, no daily-close requirement; stores `check_out_at_client` (:67).
- `app.office_force_close_rep_day`: 20261028070000_visits.sql:190-205 (assert_office, reason, `force_closed`); granted to authenticated (visits.sql:297-302). UI: apps/web/components/open-rep-days.tsx:81.
- `/app/day` → `apps/web/app/app/day/page.tsx` renders `RepDay` (rep-day.tsx): check-in :170-175 (GPS optional, :41-51), check-out :330, stuck-earlier-day UI :148-158 reading `rep_day` via RLS (:77-79), route+due list when open (:86-92).

## Claim 3 — "60-minute check-in validation": ABSENT (enforced nowhere) — matches expectation
- Greps over origin/main supabase/migrations for `interval '1 hour'`, `hour`, `grace`: zero matches related to check-in (only reminder-hours config, 20261111020000:356-361).
- `rep_check_in` stores the client timestamp unconditionally (operational_completion.sql:63-64); no age comparison anywhere.
- Explicit in-code record: operational_completion.sql:18-21 — "Gemini's copy added a 60-minute rejection for backdated client times; that is B-31c's open question, deferred to the P1-09 offline layer … so it is not here."
- The repo's own audit agrees: docs/coverage/evidence/mj-integration-plan-audit-2026-11-22-1-db-rpc-schema.md:17 ("PARTIAL — the 60-minute rule is not implemented … B-31(c) is decided-only").
- Client side: rep-day.tsx:174 sends `p_at_client: new Date().toISOString()`; no grace/age logic exists in apps/web.
- Still open as planned work: docs/plans/in-progress/2026-11-24-phase-1-closure-plan.md:92-95 (one-hour window; replace the 48-hour wording).

## Claim 4 — Visit notes & phone reveal: VERIFIED
- `app.log_visit` visits.sql:211-250: requires today's open day (:229-230), territory check (:231-233), GPS distance from pin (:235-237), client_id idempotency (:224-227), stage moves (:244-248).
- `app.add_salon_note` 20261028060000_salons.sql:422-445: idempotent on client_id (:429-433), territory check (:434-436).
- `app.salon_visits` visits.sql:264-272: `rep_can_reach_salon or is_office` (:269), cap 50 (:271).
- `app.reveal_phone` salons.sql:547-566: territory check (:554), rep reveals logged into `control.phone_reveal` (:562-564), returns the raw number (:565).
- Masking: `app.mask_phone` salons.sql:264-268 (first 4 + `*`s + last 2), applied in `app.my_salons` (:506-508, cap ≤50 :514). Page shows `phone_masked` until reveal (apps/web/app/app/salons/[id]/page.tsx:130-147, reveal call :137).
- Page calls: salon_visits :53, reveal_phone :137, log_visit :258 (client makes GPS mandatory :257, sends `p_mock_location: false` hardcoded :266), add_salon_note :314.

## Claim 5 — Offline outbox: BUILT, NOT WIRED — confirmed
Built and unit-covered (e2e/outbox-*.spec.ts):
- Sealed store: apps/web/lib/outbox/crypto.ts:1-42 (AES-GCM 256, non-exportable key :13-14, `sealJson`/`openJson` :26-42); store-idb.ts:1-32 (DB `kiran-outbox` v2, items/keys/history :10-14, upgrade :59-72; args/error/label sealed, ids/state plain :5-8, :29-32; key-mark check :17-21).
- Queue/drain: queue.ts:88-97 (dedupe by id, dependency must be waiting); drain.ts:4-7 (strict capture order, one at a time), backoff :26-30, auth hold :113, server rejection → `state:"rejected"` + reason :119, history :71-86.
- `/app/outbox` (apps/web/app/app/outbox/page.tsx): waiting/refused counts :96/:117, refusal text :125, Retry :143 / Discard :133 (confirmed), history :159-168, manual "Send now" → `sync` :110. Opens without signal via gate (layout.tsx:21, gate.ts).
- Wired consumers: layout.tsx:8-9 gate (`heldSession`), OfflineIndicator.tsx:4 (list/subscribe), rep-sign-out.tsx:3-4 → `signOutRep` wipe (index.ts:283-321).
NOT wired:
- `submit` (index.ts:197): only caller is lib/outbox/submit-feedback.ts:9 — and `submit-feedback` has **zero** importers anywhere in apps/web (orphan module).
- `enqueue` (queue.ts:88): only index.ts:200 (+ e2e specs).
- `startSync` (index.ts:255-273: online + visibilitychange + 30 s interval + `storage.persist`): **zero callers** on origin/main.
- Every rep write goes through lib/rpc.ts:20-24 (direct `schema("app").rpc`, throws on error, never enqueues): rep_check_in rep-day.tsx:170, rep_check_out :330, log_visit salons/[id]:258, add_salon_note :314, rep_create_card :376, rep_park_salon :232, rep_add_stop route/page.tsx:185, create_salon salons/new:59.
- Consequences: in real use the queue is always empty and /app/outbox always shows "Nothing is waiting"; page copy outbox/page.tsx:16 ("Waiting items are sent by themselves when the signal is back") is currently false — nothing sends automatically; P1-09 offline capture does not exist end to end.
- Plan rows agree with this and are now independently confirmed: docs/plans/in-progress/2026-11-25-scope-ordering-inventory-billing-rep.md:109 ("BUILT, NOT WIRED: no page calls submit and startSync is not mounted"); 2026-11-21-frontend-backend-alignment.md:16, :64 (C5 wiring slice still open); closure plan :93.

## Claim 6 — Commission: VERIFIED
- `office_set_commission_rate` 20261105140000_commission.sql:329; `office_record_commission_payment` :362; `my_commission` :443 (inner chains capped at 50, :469); grants :500-509.
- `/app/commission` (apps/web/app/app/commission/page.tsx): `my_commission` :24, read-only, invoice list with truncation note :95-97; also RepMonth on home (components/rep-month.tsx:29).
- Office UI /office/commission: rate :102, payment :121.

## Claim 7 — Read-only orders: VERIFIED (one dead function)
- `my_territory_orders`: 20261104090000_office_orders_cards.sql:895, rewritten in 20261105230000_audit_fixes.sql:1695-1712, cap 50 (:1712). `/app/orders` calls it (:43), read-only, cap note :80, no deliver links (comment :32-33).
- `app.my_orders` exists (20261028090000_orders.sql:564, rewritten office_orders_cards.sql:687, cap 50 :696) but grep `'"my_orders"'` over apps/web = **zero callers** → granted function with no UI caller (rep page uses my_territory_orders; salon portal uses salon_my_orders).

## Claim 8 — Superseded pages: VERIFIED as retired redirects; the plan row is STALE
- `/app/stock` = 10 lines, `redirect("/app")` (apps/web/app/app/stock/page.tsx:8-10); `/app/deliveries` :8-10; `/app/handovers` :7-9. All cite MJ 2026-11-20 ruling 1 + P1-47 slice C3; office counterparts unchanged.
- They do NOT work end to end — nothing runs behind them. Dashboard link grid (app/app/page.tsx:100-138) has no link to any of the three.
- Plan row docs/plans/in-progress/2026-11-25-scope-ordering-inventory-billing-rep.md:111 says "/app/stock redirects; delivery and handover pages still exist and still work" — **wrong vs origin/main**: deliveries and handovers are also redirects. Row needs updating.
- Residual bag-era code in the live day flow: rep-day.tsx still calls `my_bag` (:75; function still exists, 20261028050000_inventory.sql:783), keeps an unused `_bag` state (:59) and a bag-variance banner (:198-201) that can never trigger (check-in always sends `p_counted: []`, :171; bag counting retired per 20261118120000 and stock/page.tsx:3-5 comment).

## Claim 9 — Device binding: VERIFIED
- `app.approve_device` 20261024223304_foundation.sql:577 (revoked final per 20261025001514/20261025123056). `/office/devices` lists `device` under RLS (:39-46) and approves/rejects via rpc :60-61, :113-124; "nobody approves their own device" is DB-enforced (comment :23-25).
- `office_invite` 20261105100000_invitations_salon_approval.sql:615; `office_set_member_status` :832; UI /office/people: :77 and :300.
- Rep-side gate: unapproved phone stops every rep page (lib/outbox/gate.ts:64-72; route page :137-140); home registers the phone (app/app/page.tsx:48-53).

## Quality flags
1. **Outbox unwired** (claim 5) — the load-bearing gap; P1-09 tasks 6-9 remain open (closure plan :93).
2. **Stale plan row** for deliveries/handovers (scope doc :111) contradicts origin/main.
3. **Bag leftovers in rep-day.tsx** :59 (unused `_bag`), :75, :198-201 (dead banner) — duplicates retired flow concepts in a live page.
4. **Route management implemented twice**: reorder arrows + add-from-due-list in both route/page.tsx:179-195/:251-270 and rep-day.tsx:211-292 — parallel UIs over the same RPCs.
5. **Dead code**: `app.my_orders` (no UI caller), lib/outbox/submit-feedback.ts (no importer), `startSync` (no caller).
6. **H-14 wording vs reality**: zero `create view` statements exist in supabase/migrations (grep = 0 hits); reps read through `app.*` SECURITY DEFINER functions with ≤50 caps (routes.sql:184, visits.sql:271, salons.sql:514/524/534, audit_fixes.sql:1712). Mismatch already logged as B-29 (docs/ACTIVITY.md:479, PENDING). Reps do read one base table directly (`rep_day`, rep-day.tsx:77-79; policy visits.sql:281-282). The 500-row caps (rep_readonly_timelines.sql:247,290; timeline_coverage.sql:113,164) are office timelines (`assert_office`) — not H-14 breaches.
7. `my_route` has no LIMIT of its own; bounded only transitively by the 50-stop route cap (office_set_route :206, rep_add_stop :255) — note only.
8. No file over 1000 lines in the rep area (largest: salons/[id]/page.tsx 417, rep-day.tsx 348, route/page.tsx 344, outbox/index.ts 321).

## Not verified
- Nothing executed: no build, tests, DB, or hosted service (read-only review). Test suites exist (e2e/outbox-*.spec.ts, supabase/tests) but were not run.
- Salon portal and storefront pages outside the nine claims; office pages only where a claim names them (commission, devices, people).
- e2e/DB-suite coverage claims taken from file names and headers, not from a run.
- Plan documents are untracked working-tree files; quoted for claim wording only.