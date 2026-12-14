# Ordering & approval chain - implementation-plan claims vs origin/main

- Reviewed ref: **origin/main = 0a5246e64a67** (2026-11-25 23:51 +0500, "chore(deps-dev): bump cross-env ... (pull request 154)"). The working tree (branch fix/roles-coverage-salon-refusal, 154 behind / 6 ahead) was ignored per brief.
- Method: read-only `git grep -n` and numbered `git show` against origin/main only. No builds, no tests, no database or hosted-service contact. All file:line citations below are from origin/main.
- Standards used: the 8 plan claims as acceptance criteria, cross-checked against the repo's own records: docs/ACTIVITY.md (H-12 at :151, B-45 at :493), docs/decisions/2026-11-19-mj-answers.md, docs/decisions/2026-11-20-mj-writeoff-and-cleanup.md, docs/log entries through 2026-11-25.

## Verdict summary

| # | Claim | Verdict |
|---|-------|---------|
| 1 | Order placing: salon request -> office review -> official order; rep Order Note at approved AND pending salons | VERIFIED-IN-CODE (one naming nuance) |
| 2 | Credit limits enforced as a gate, data-driven | VERIFIED-IN-CODE |
| 3 | Pricing hierarchy list vs salon-specific price | VERIFIED-IN-CODE |
| 4 | Discount maker-checker with DATABASE constraint checker_id <> maker_id (H-12) | VERIFIED-IN-CODE |
| 5 | office_attach_signature + office_approve_delivery + rep_submit_delivery | VERIFIED-IN-CODE |
| 6 | office_close_order in migration 20261122020000 | VERIFIED-IN-CODE |
| 7 | Fully delivered order never transitions to closed (expected: no rule, B-45) | PARTIAL - see below |
| 8 | rep_deliver / rep_record_payment still exist and are still callable via RPC per MJ 2026-11-20 | WRONG - both halves mischaracterized |

## Evidence per claim

### Claim 1 - order placing chain: VERIFIED (naming nuance)

- Salon request: `app.salon_submit_request` - supabase/migrations/20261105150000_requests_portal.sql:546-573. Salon-member session only (`app.assert_salon_member` :550), approved salon only (`app.assert_salon_approved` :565), inserts a `submitter_kind='salon'` row into `public.order_intake_card` (:568) with append-only versioned lines.
- Office review: `app.office_open_cards` - same file :437-453 (open cards = no close row yet). The office converts with `app.office_create_order` - same file :465-540 (converts card into `sales_order`, writes `order_intake_card_close` outcome 'converted' :536-537, channel salon_portal :516) or dismisses with `app.office_dismiss_card` - supabase/migrations/20261104090000_office_orders_cards.sql:576.
- `order_intake_card` is the request TABLE, not an order maker: "Append-only ... it is not an order" (20261104090000:150-151; requests_portal.sql:45-46). Append-only + audit triggers :174-179, force RLS :182-185. The official order is created only by the office; `app.create_order` refuses every caller (redefined 20261104090000:940; docs/06-security-plan.md:80).
- Rep Order Note: `app.rep_create_card` - supabase/migrations/20261120070000_rep_order_notes_pending_salon.sql:19-71. Rep-only (:31), open day required (:43-44), own territory (:45-47). Comment :48-49 (MJ 2026-11-20): "a note may be left at a potential (pending) salon as well as an approved one. A rejected salon cannot be noted"; code refuses only `approval_status='rejected'` (:52-55). So approved AND pending prospect salons: VERIFIED.
- UI wiring: salon request apps/web/app/salon/page.tsx:438 (submit), :597 (edit), :539 (cancel); office review queue apps/web/app/office/(shell)/orders/page.tsx:106 (office_open_cards), :161 (office_create_order), :294 (office_dismiss_card); rep notes apps/web/app/app/order-notes/page.tsx:172 and apps/web/app/app/salons/[id]/page.tsx:376.

### Claim 2 - credit limit gate: VERIFIED (hold-based, data-driven)

- Data: `app.credit_of` - supabase/migrations/20261028090000_orders.sql:192-199 - reads the per-salon `public.salon_credit` row: plan_eligibility (default CASH), credit_limit_paisa (default 0), blocked; salon stage 'blocked' also blocks (:196). Exposure: `app.salon_exposure` :202-207 (non-CASH confirmed/partially_delivered/delivered totals).
- Gate: `app.evaluate_order` - supabase/migrations/20261104090000_office_orders_cards.sql:436-482. hold_credit = 'blocked' | 'plan_not_allowed' | 'over_limit' (:454-457); 'over_limit' exactly when exposure + order total > credit_limit_paisa (:457). The order is confirmed only when hold_credit and hold_discount are clear (:471-472); a credit snapshot is persisted (:468-469).
- Refusal path: not a RAISE at placement - the order stays draft and cannot be confirmed, and `app.finalise_delivery` refuses any order not confirmed/partially_delivered ("only a confirmed order is delivered (ORD-03)", supabase/migrations/20261105140000_commission.sql:238-240). So an over-limit order cannot be delivered until the hold clears.
- Overrides (all data-driven): `app.office_release_credit_hold` (orders.sql:490), `app.office_raise_limit` (:283), `app.office_set_blocked` (:309), manager-override monthly cap `app.assert_manager_override_allowed` :225-235 which fails closed when the config key is missing (:229-231).
- Verdict: yes, a real gate; the limit is fully data-driven (salon_credit row per salon; config thresholds; no hardcoded rupee figure in the order path).

### Claim 3 - pricing hierarchy: VERIFIED

- `app.office_set_salon_price` - supabase/migrations/20261105110000_catalogue_prices.sql:246-292 - office-only, approved salon only (:272-274), salon price may not exceed list price (:280-282), clearing (null) allowed, mandatory reason (:269), idempotent on client_id (:257-267).
- `app.salon_price` - same file :110-116 - latest salon_sku_price row by seq; null when none.
- Resolution in `app.build_order` (latest definition) - supabase/migrations/20261105230000_audit_fixes.sql:494-586: unit price = coalesce(line-supplied unit_price, `app.salon_price(salon,sku)`, sku.list_price_paisa) (:538, :551, :582) -> line-supplied price > salon-specific price > list price; the list price is a hard cap (:552) and a stale salon price above list is refused before pricing (:523-534). Any unit price below list becomes discount_paisa (:542), which feeds the H-12 approval flow (:560-571).

### Claim 4 - discount maker-checker (H-12): VERIFIED at database level

- Constraint DDL: control.approval_request - supabase/migrations/20261024223304_foundation.sql:108 (checker_id column) and :115: `constraint approval_maker_ne_checker check (checker_id is null or checker_id <> maker_id)`; status/checker coherence check :117-120. This is database DDL, not UI.
- Discount flow: `app.build_order` requests an approval of kind 'discount' with required checker role owner or manager (20261105230000:560-571, threshold from app_config 'approval.discount.owner_above' :561-564); `app.request_approval` records the maker (foundation.sql:639); `app.decide_approval` sets checker_id = auth.uid() (:693), so self-approval is impossible. `app.evaluate_order` holds the order while pending and requires the approval to match the order row (20261104090000:458-465).
- Exception is by recorded decision, not a hole: the owner's own discount takes effect at once (D-45 / MJ 2026-11-04) - v_by_owner at 20261105230000:513 and :560; order stores discount_by_owner (:577).
- Note for completeness: the *delivery* approver-is-not-submitter rule is an inline raise, not a constraint (20261105130100:674-675); H-12's database constraint lives on control.approval_request.

### Claim 5 - customer acknowledgement and delivery sign-off: VERIFIED

- `app.office_attach_signature` - supabase/migrations/20261105220000_invoice_composer_signature.sql:314+ - office-only (:320), outcome signed/refused/unable (:341-343), only for orders waiting to be delivered, i.e. confirmed/partially_delivered (:346-348), refuses when a rep's delivery submission is pending because the acknowledgement belongs to the rep path (:349-352), name + designation required when signed (:365-368), lines hash-bound (:364). Rep-side twin: `app.rep_attach_signature` :183.
- `app.office_approve_delivery` - supabase/migrations/20261105130100_delivery_approval.sql:645-686 - assert_office (:649), approver cannot be the submitting rep (:674-675), one decision per submission (:676-678), delegates the whole write (delivery rows, sale out of pending, invoice, order status) to the internal `app.finalise_delivery` (:679-680).
- `app.rep_submit_delivery` - same file :489+ - rep-only submission that parks the goods in the rep's pending location until the office decides.
- UI: deliveries/page.tsx:143 (approve), :215 (reject), :246 (resolve pending stock); orders/[id]/page.tsx:434 (office_attach_signature), :390 (office_deliver).

### Claim 6 - office_close_order in 20261122020000: VERIFIED

- Defined at supabase/migrations/20261122020000_operational_completion.sql:390-445; the migration header names B-45 (:8). Companion table `public.order_closure` (:365-374) is append-only with force RLS (:376-381). Privileges: revoke from public/anon/authenticated/service_role (:1392-1409) then grant execute to authenticated (:1411-1415); authorization inside is office-only (`app.assert_office` :399). Idempotent on client_id via advisory lock + order_closure.client_id (:407-415).
- UI caller: apps/web/app/office/(shell)/orders/[id]/page.tsx:291, with CLOSEABLE=["delivered"] at :45.

### Claim 7 - does a fully delivered order ever become closed: PARTIAL

- No automatic rule exists: the ONLY writer of `sales_order.status='closed'` on origin/main is `app.office_close_order` (20261122020000:443); every other 'closed' occurrence is a read or another table's status. `app.finalise_delivery` stops at delivered/partially_delivered; the sales_order_guard merely *permits* the ('delivered','closed') pair (20261104090000:128-132) without performing it.
- But the brief's expectation ("no rule at all, blocker B-45") is outdated: migration 20261122020000 added a MANUAL office closure for delivered AND fully-settled orders - refuses any status other than 'delivered' (:424-427), refuses when invoices still have outstanding amounts (:429-437), default reason 'Delivered and settled' (:394).
- Two divergences from the decision record:
  1. It implements the sub-question MJ left OPEN ("when a fully delivered order becomes closed" - docs/decisions/2026-11-19-mj-answers.md:63; docs/log/2026-11-22-mj-integration-plan-decision.md:11 explicitly calls automated closing of paid-in-full orders one of "the plan's inventions"), and omits the DECIDED part (owner or manager may close the remainder of a PART-delivered order with a mandatory reason - docs/ACTIVITY.md:493, decisions/2026-11-19:55-63). docs/log/2026-11-23-gemini-port.md:12 already flagged this: "B-45 closure REWORK (implements the still-open question, not the decided part-delivered remainder)".
  2. The 3-300 character reason bound (operational_completion.sql:403-405, table check :369) is likewise the plan's invention per the 2026-11-22 record - yet it is now load-bearing DDL and UI.
- No log or decision entry through 2026-11-25 records MJ approving the delivered+paid closure rule.

### Claim 8 - superseded rep flows callable via RPC: WRONG (as stated)

- `app.rep_deliver`: exists only as a tombstone. Final definition raises 42501 for every caller (supabase/migrations/20261105130100_delivery_approval.sql:1064-1072) and its execute privilege is revoked from public, anon, authenticated, service_role (:1074-1075). NOT callable via RPC; covered by tests (delivery-approval.test.ts:1492-1508; verifier-attacks.test.ts:234,366) and docs (06-security-plan.md:80 "refuses everyone and has no grant").
- `app.rep_record_payment`: not superseded at all - it is the current rep-collection RPC (defined 20261103154528_payments.sql:591, restated with the D-47 intraday cash cap in 20261105230000_audit_fixes.sql:1078; granted to authenticated at 20261103154528_payments.sql:825-826; called by apps/web/components/money-section.tsx:49 and listed in apps/web/lib/outbox/types.ts:17). MJ's B-40a answer (2026-11-03) kept rep delivery-then-collection: docs/log/archive.md:3923.
- MJ's actual 2026-11-20 ruling (docs/decisions/2026-11-20-mj-writeoff-and-cleanup.md) is about write-off approval (owner and manager), merged-branch cleanup (94 branches deleted) and secret rotation - it says nothing about rep_deliver/rep_record_payment. The only 2026-11-20 MJ item in this area is rep_create_card at pending salons (20261120070000:48).

## Quality flags

1. **State machine: half-centralized.** Transition legality is centralized in one trigger, `control.sales_order_guard` (20261104090000:102-135: immutable parties/amounts :108-117, final states :119-121, allowed status pairs :128-132), over the enum `public.order_status` (20261028090000_orders.sql:20: draft/confirmed/partially_delivered/delivered/closed/cancelled). But the *entry conditions* for each transition are scattered across four writer functions (evaluate_order, finalise_delivery, cancel_order, office_close_order), and close-eligibility ("delivered, fully paid") is re-encoded in the UI (orders/[id]/page.tsx:45) and mirrored again in the step-projection functions (20261111020000:44/222/251, wholesale restated at 20261122020000:447-627). Three places to change if the rule moves.
2. **Typing: DB enum, stringly-typed TS.** The database has `public.order_status` as a real enum; the web side uses `status: string` in both office order pages (orders/page.tsx:19, orders/[id]/page.tsx:17) with no shared union type (packages/shared is planned, not built). A typo'd status filter compiles cleanly.
3. **Sizes (origin/main, lines, via git grep -c "^"):** office orders list 408, order detail 514 (+ invoice subpage 204), deliveries 456, order-form.tsx 472, rep order-notes 216, salon request UI 750. No UI file crosses ~1000 lines. The worst offender is apps/web/app/salon/page.tsx (750 lines): catalogue + basket + requests + orders + account in one client component.
4. **deliveries/page.tsx (456) mixes two domains:** delivery approval (office_pending_deliveries/approve/reject :107-246) AND pending-stock settlement with its own approval chain (office_pending_stock, office_resolve_pending, request_approval, decide_approval :108, :246-424). Two workflows, one page.
5. **Duplicate write-path UIs:** rep_create_card is invoked from two screens (order-notes/page.tsx:172 and salons/[id]/page.tsx:376), both also reading my_cards - parallel implementations of the same flow.
6. **Migration bundling in a forward-only regime:** 20261122020000_operational_completion.sql is 1,426 lines bundling 9+ unrelated features (B-45 closure, bank deposits, receivable write-offs, bulk catalogue import, audit viewer, offboarding, stock lots, reminders, rep_check_in restatement); 20261105230000_audit_fixes.sql is 1,855 lines for the same reason. The "3rd delivered order -> active_regular" salon-promotion rule is re-implemented in every deliver/finalise_delivery restatement (20261028100000:200, 20261103154528:564, 20261104090000:812, 20261105130100:381, 20261105140000:319) and duplicated in read projections (20261105180000:95-96, 20261105230000:1477).
7. **Not dead code - do not clean up:** `app.create_order` (refuse-all, D-30) and the `app.rep_deliver` tombstone are documented refusal paths with tests. Removing them would break the verifier-attacks allowlist contract.

## Scope and what was not covered

- Verified: all 8 claims against origin/main 0a5246e with file:line citations; the five screens' RPC wiring by grep; line counts measured.
- Not run: database tests, typecheck, lint, builds (read-only brief). Function behavior is judged from SQL text plus the existence of the repo's tests, not from execution.
- Not covered: bank-deposit/write-off/offboarding internals of 20261122020000 beyond what claims 6-7 needed; the offline outbox replay path for order notes; whether any hosted environment has migrations applied (a migration file in the repo proves nothing about any database).