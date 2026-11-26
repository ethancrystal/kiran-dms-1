# Visits & territory — gap map vs minimal descope (2026-11-27)

Scope authority: MJ's minimal vertical. Visit-log line: "rep checks in at a salon, notes
who they spoke to, sets a next follow-up date." Also: "Reps see their own visits and
orders; managers and owners see all."

## Exists (verified, file:line)

### Rep day (check-in / check-out) — complete
- `supabase/migrations/20261028070000_visits.sql:20-43` — `public.rep_day`: `check_in_at`
  (server, default now()), `check_in_at_client`, `check_in_lat/lng`, `check_out_at`,
  `check_out_at_client`, `closed_by`, `close_reason`; unique (rep_id, day); close-shape
  check open/closed/force_closed.
- `app.rep_check_in` (visits.sql:122-162), `app.rep_check_out` (164-205),
  `app.office_force_close_rep_day` (PIP-09 override, 188-205).
- Guards: `control.rep_day_guard` (71-91) — a closed day is final; append-only via
  `control.forbid_mutation` (92-93); audit triggers (95-96).

### Visit table — today's fields
- `visits.sql:48-63` — `public.visit`: `client_id` (idempotency), `rep_day_id`, `rep_id`,
  `salon_id`, `outcome` (enum, 15-16), `arrived_at` + `arrived_at_client`, `lat/lng`
  (NOT NULL), `distance_from_pin_m`, `mock_location`, `notes` (≤500 chars).
- **No contact-person field. No follow-up / next-visit date column — anywhere**
  (grep `follow_up|next_visit|due` across migrations: only installment `due_date`,
  cycle `next_due_on`).
- `app.log_visit` (visits.sql:211-256): rep + approved device only, needs open day
  (`app.my_open_day_id`), refuses out-of-territory salons, computes distance, moves
  stage via `app.move_stage` (prospect→visited; sample/quote→trial). Replay returns the
  same row only when rep/salon/outcome match (232-236).
- Reads: `app.my_day` (262-271), `app.salon_visits(p_salon_id)` (274-284, cap 50, newest
  first) — reachable rep or office.

### Territory scoping — reps already see only their own salons
- `app.my_salons` (`20261028060000_salons.sql:501-515`): masked phone
  (`app.mask_phone`), keyset paging, `limit least(...,50)` hard cap.
- **Changed by invitation slice**: `app.rep_can_reach_salon` is no longer territory-only —
  `20261105100000_invitations_salon_approval.sql:314-316` = `self_ok() AND user_role()='rep'
  AND app.rep_holds_salon(auth.uid(), p_salon_id)` (direct salon assignment, R4). All
  visit gating goes through this.
- RLS (`visits.sql:288-297`): `rep_day_select` = office or own day;
  `visit_select` = **office-only at the table** — reps read visits only via
  `app.salon_visits` (H-14 read-functions pattern, doc 06 §154).

### Office visibility today
- `/office/salons/[id]/page.tsx:81` — `salon_visits` list per salon (page.tsx:206 section).
- `/office/reps/[id]/page.tsx:42-348` — per-rep day table + visits list (reads rep_day +
  visit via office RLS / aggregated reads).
- `/office/routes/page.tsx:153` — `due_list` per territory; "Due for a visit" heading (:374).
- Office dashboard (`/office/(shell)/page.tsx:51`) counts stale open rep_days.
- Rep screens: `apps/web/app/app/rep-day.tsx` (check-in/out, due_list), `route/page.tsx`,
  `salons/[id]/page.tsx:240-283` VisitForm → `log_visit` (browser GPS required).

### P1-16 due-list (no follow-up date there)
- `app.due_list` (`20261028080000_routes.sql:160-190`): computed **on read** from
  `cycle_estimate.last_order_on` + product-group default cycle; statuses due/overdue/
  at_risk; `limit 50`, no paging. No stored date, no per-salon follow-up override.
- `cycle_estimate` (routes.sql:23-35) columns: salon, group, `last_order_on`, `cycle_days`,
  basis, set_by/at — nothing a rep-set follow-up could live in (office-only RLS,
  routes.sql:331).

## Gap vs minimal visit log
1. **Who they spoke to**: no column. Add `contact_person text` (check ≤120) to `visit`,
   plumb `p_contact_person` through `app.log_visit`, return it from `app.salon_visits`.
   (Do NOT FK to salon_contact — the person may not be a recorded contact.)
2. **Next follow-up date**: no column anywhere. Options:
   a. `follow_up_on date` on `visit` (captured at insert — fits append-only), or
   b. separate mutable `salon_follow_up` table (allows clearing/rescheduling after a
   later visit). (b) is the better fit for "due follow-up list" semantics; (a) is the
   smaller diff.
3. **Follow-up reads**: a `app.my_follow_ups()` (rep, own held salons, open follow-ups)
   and an office variant (`app.office_follow_ups(p_on)`), plus follow-up columns in
   `salon_visits`. Nothing today serves a "due follow-ups" list — `due_list` is
   cycle-based only.
4. **Rep visibility of own visits**: `visit_select` RLS is office-only; that is fine as
   long as follow-up reads are new SECURITY DEFINER functions gated on
   `rep_holds_salon` (function-gates.test.ts will demand gates in any new function).
   Office sees all already.
5. **Screens**: VisitForm (salons/[id]) needs contact + follow-up inputs; office salon
   page and a follow-up due section (rep day screen / office routes) need the new reads.

## Will fight the descope
- **Append-only triggers**: `control.forbid_mutation` on `visit` (visits.sql:93) and
  `rep_day_guard` forbid any UPDATE — a follow-up date cannot be "set later" on a visit
  row; it must be captured at insert or live in a new mutable table.
- **Replay comparison** (`visits.sql:232-236`): checks only rep_id/salon_id/outcome —
  new columns must join the comparison or a replayed client_id silently drops the
  contact/follow-up.
- **`rep_can_reach_salon` is now assignment-based** (20261105100000:314), not
  territory-based: a follow-up list scoped "by territory" (like `due_list`) will not
  match visit gating — use the same `rep_holds_salon` gate.
- **`due_list` hard 50-row cap and read-computed model** (routes.sql:160-190) — do not
  bolt follow-ups onto it; separate read.
- **Stage machine**: `log_visit` moves stages (visits.sql:247-253); keep — minimal scope
  does not touch stages, but any new visit path must keep calling it or stage history
  diverges.
- Bag counting in `rep_check_in` (visits.sql:140-155) fights the 2026-11-20 rep-scope
  cleanup (no bag) — already optional when no bag exists; note for the rep-slice owner.

## Migration pattern to follow
Mirror `20261028070000_visits.sql`: one forward migration — `create or replace function
app.log_visit(...)` + `app.salon_visits(...)`, new table/columns with
`enable + force row level security`, deny-by-default, `revoke all ... grant select`,
SECURITY DEFINER fns with `set search_path = ''`, `app.set_purpose`, audit triggers,
`client_id` idempotency, `control.forbid_mutation` guards. Permissions block at the end
(visits.sql:299-316).

## Tests covering this area
- `supabase/tests/visits.test.ts` — PIP-09 gating (81-119), visit recording + stage moves
  (121-169: replay 135, territory refusal 154, office refused 156, capped read 160),
  check-out (172-179), append-only incl. postgres (183-201), audit chain (204).
- `supabase/tests/routes.test.ts` — due-list edges, territory scoping, parked exclusion,
  cycle table RLS (147-202), route stops.
- `supabase/tests/salons.test.ts` — `my_salons` 50-row cap and masked phone
  (SEC-07 evidence, security-nfr-webapp.md:19).
- `supabase/tests/crm-attacks.test.ts` — `salon_visits` cap (:464), `my_salons` cap+mask
  (:482-491), cross-territory invisibility (:527), `office_force_close_rep_day` (:557),
  `rep_check_in` role gates (:616).
- `supabase/tests/function-gates.test.ts` — every new/changed app.* function must carry
  its role/territory gates (:20-113) — will fail a new follow-up function without them.
