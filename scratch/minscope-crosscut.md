# Minscope cross-cutting map — owner digest, RLS, reveal cap, deferral footprint

Task: minimal-vertical descope, cross-cutting areas. Date 2026-11-27. Read-only survey.
Sources read: docs/ACTIVITY.md, docs/decisions/2026-11-27-mj-decision-sheet.md, docs/07-supplier-confidentiality.md,
docs/log/2026-11-26-blocker-review.md, docs/log/2026-11-22-rep-area-cleanup-verified.md, migrations, web routes.
Marks: [V] verified in a file; [I] inferred from verified facts; [U] not known / not run.

## 1. Owner digest (CTL-14, CTL-15, P1-08)

### Exists
- P1-08 (control layer incl. the daily owner digest) is NOT STARTED on the status board (docs/ACTIVITY.md §12). [V]
- No digest table, function or page: grep of supabase/migrations for "digest" hits only comments
  (20261028050000_inventory.sql:182, 20261028060000_salons.sql:568, 20261103200000_handover.sql:23).
  Doc 04 line 142 plans a `digest` table; nothing implements it. [V]
- The only scheduled-job surface is apps/web/app/api/cron/reminders/route.ts: it sends approval-reminder
  emails via Resend when MAIL_PROVIDER_TOKEN and REMINDER_FROM_EMAIL are set. Two modes: Bearer
  CRON_BEARER_TOKEN (headless, DATABASE_URL + control.due_approval_reminders() /
  control.record_approval_reminders_tx()) and an interactive owner-only AAL2 session trigger
  (app.owner_due_reminders / app.owner_record_due_reminders). Real sending is blocked on B-61 (provider
  unnamed); unconfigured, the adapter records skipped results. [V]
- No scheduler runs that route (P1-38 board row says so); the office audit page has a manual POST button
  (apps/web/app/office/(shell)/audit/page.tsx:60). [V]
- No overview page aggregates anomalies; the office home lists reps at/over the cash cap only (B-50 10c). [V]

### Gap — what a minimal digest needs (descope: phone-reveal spikes, large reversals, unpaid orders)
- Inputs already exist [V]:
  - Spikes: control.phone_reveal (actor_id, created_at; index phone_reveal_actor_idx on (actor_id, created_at),
    salons.sql:143-150) — per-rep-per-day count is one GROUP BY.
  - Large reversals: public.payment_reversal rows written by app.office_reverse_payment
    (20261105230000_audit_fixes.sql:952); the owner threshold key
    approval.payment_reversal.owner_above_paisa is already seeded (foundation.sql:789) though nothing reads it.
  - Unpaid orders: public.sales_order status + installment/payment sums (orders.sql:59, payments tables).
- Cheapest surface: a new /office digest page built like the P1-26 plain-language overview pages
  ("calculate on their own"), reading an owner-only SECURITY DEFINER function (e.g. app.owner_digest(date))
  that returns the three sections. No cron, no email: the reminders route proves the owner-trigger pattern,
  but email waits on B-61. [I: design; routes and precedents V]
- Threshold keys go in public.app_config with the existing key style (foundation.sql:783-798), owner-settable
  via app.owner_set_config, never manager (H-15). [I: naming; pattern V]
- A nightly pg_cron job (doc 05 §112, CTL-14) stays deferred: a computed-on-open digest satisfies the
  minimal scope; the schedule is Gate-2 territory. [I]

## 2. RLS posture for the no-delivery flow

### Exists (all policies verified in the migrations)
- Visits: public.visit SELECT is office-only (visit_select, 20261028070000_visits.sql:283); a rep sees only
  its own rep_day rows (rep_day_select, :281-282). Reps have no base-table salon access (H-14). [V]
- Orders: sales_order / sales_order_line SELECT = app.is_office() or own rep rows
  (20261028090000_orders.sql:590-594); salon_credit and credit_event are office-only (:588-589). [V]
- Invoice: invoice_select = is_office() or rep_id = auth.uid() (20261028100000_deliveries.sql:296-297). [V]
- Payments: payment, receipt, cash_ledger_entry = is_office() or own-rows-for-reps only
  (20261103154528_payments.sql:776-787); an office user at AAL1 sees nothing, not even rows it recorded
  (comment at :762). payment_allocation and installment are office-only (:776-779). [V]
- Every table: enable + force RLS in the same migration, deny by default, writes only via app.* SECURITY
  DEFINER functions with pinned search_path. [V]

### Gap / what moves
- No leak expected from removing delivery states: every policy keys on rep_id / is_office(), not on status,
  so Draft → Confirmed → Invoiced → Paid / Partially paid needs no policy rewrite. [V on policy text; I on the new statuses]
- The order_status enum (draft, confirmed, partially_delivered, delivered, closed, cancelled,
  orders.sql:20) gains 'invoiced' additively; the office-sees-all branch covers rep-less office orders,
  and invoice_select already keys on invoice.rep_id for rep-issued invoices (office_orders_cards.sql:636 note). [V]
- Over-block: none found. Salons read their own orders/invoices only through SECURITY DEFINER RPCs
  (my_salon family, 20261102000000_my_salon.sql), so no new table policy is needed for the salon side. [I]
- The real fight in this flow is the signature gate, not RLS — §4 below.

## 3. Phone reveal cap (20 per rep per day)

### Exists
- app.reveal_phone(p_salon_id) (20261028060000_salons.sql:547-566): assert_actor_ready; rep-territory check
  via app.rep_can_reach_salon; office actions need AAL2; returns the primary contact's phone; for reps it
  inserts one control.phone_reveal row. No cap of any kind anywhere — the decision sheet (item 1, B-31b)
  verified the same and found nothing in any migration. [V]
- control.phone_reveal is append-only (forbid_mutation trigger, salons.sql:222), RLS forced (:630-631),
  owner-only SELECT (phone_reveal_select, :647). [V]
- Config precedent: public.app_config threshold keys, e.g. approval.payment_reversal.owner_above_paisa
  seeded at Rs 10,000 (foundation.sql:789) — shown on Settings but read by no function (decision sheet
  item 8). [V]

### Gap
- One check inside reveal_phone before the return: count control.phone_reveal for actor_id = auth.uid()
  since the Karachi day start and refuse with app.raise_denied past the cap. The existing index
  (actor_id, created_at) serves the count; app.karachi_today() exists (revoked/granted in visits.sql).
  One forward migration, create or replace function, plus tests. Half a day (decision sheet's own estimate). [I: shape; helpers V]
- Cap number as an app_config key (e.g. reveal.max_per_rep_day = 20), rep_visible false, note
  [default-unconfirmed] like every other threshold; owner changes it via app.owner_set_config. No new
  counter table needed — phone_reveal already is the counter. [I: naming]
- Keep office reveals unlogged (the insert is rep-only today); the cap is rep-only per the descope. [V]
- Digest link: compute the spike from phone_reveal directly in the digest function; no separate anomaly row
  on refusal in the minimal scope. [I]

## 4. Deferral footprint (bags, delivery modes, signatures, partial deliveries, agent roles)

### Precedent to reuse
- P1-47 rep-area cleanup (slice C3): rep-facing pages retired behind a page-level redirect, dashboard links
  hidden, e2e journeys rewritten as redirect assertions, and the database controls untouched —
  "the database keeps every control; only rep-facing UI retired" (2026-11-22-rep-area-cleanup-verified.md).
  The pattern is one file: apps/web/app/app/deliveries/page.tsx is now `redirect("/app")` with a comment
  citing the ruling. Nothing was deleted; history intact. [V]

### Per item
- Bags: bag counts already left the rep day (20261118120000_rep_day_no_bag_count.sql); low_stock counting
  warehouses only is one function change (decision sheet 3f, "one function. an hour."); bag load suggestion
  (P1-17) was never built. Nothing to hide. [V]
- Delivery modes: delivery_mode is stored but ignored by rep_deliver/office_deliver (decision sheet 3e).
  Never surface a mode picker; no page to remove. [V]
- Signatures: control.invoice_signature_gate() is an AFTER INSERT trigger on public.invoice
  (20261105220000_invoice_composer_signature.sql:423-453) that refuses any invoice without an unused signed
  acknowledgement of exactly the goods ("a delivery is final only with the salon's signed acknowledgement...
  (D-49)", errcode 55000). In the no-delivery flow an invoice is issued on order confirm with no delivery
  row, so the gate refuses every invoice. Cheapest compliant path: the trigger reads a config switch
  (e.g. features.delivery_signatures) from public.app_config and returns null early when off — the trigger
  stays, the control is switched by configuration, not dropped. This weakens a rule MJ set (D-49), so it
  rides the descope decision and is logged as a DEVIATION with the docs updated (H-16, H-25, H-26). [V trigger; I: switch]
- Partial deliveries: rep /app/orders/[id]/deliver and the delivery-approval path (P1-21) get the P1-47
  redirect treatment on the rep side; office delivery rows stay where they are — never delete history (H-07). [V routes; I: redirect]
- Agent roles: nothing built — app_role has no agent value, P1-15 NOT STARTED (decision sheet item 4).
  Nothing to hide; just never start it in the minimal vertical. [V]
- B-63 plain-text deviation: doc 07 line 23 is the "Column encryption ... pgsodium ... *_enc" bullet
  (docs/07-supplier-confidentiality.md:23). Option a of the decision sheet item 11 — "a logged plain-text
  DEVIATION, and doc 07 is amended to say so" — costs "an hour plus a doc edit". The deviation wording names
  the compensating controls the snapshot actually carries: schema outside the PostgREST exposed schemas,
  deny-by-default forced RLS, grant + AAL2 vault_api functions, append-only vault_access_log with purpose,
  redacted audit row images (DA-033) — all verified in docs/log/2026-11-21-p1-05-vault-foundation.md:10. [V]

## Tests (what each change must prove)
1. Reveal cap: the 21st reveal refuses for a rep; 20 succeed and are logged; owner/manager unlimited and
   unlogged; other-territory reveal still refused; cap value read from app_config (change it, behaviour follows).
2. Digest function: owner reads three sections on fixtures (a spike, a Rs 15,000 reversal against
   owner_above_paisa = 10,000, an order unpaid past N days); manager, rep and anon refused; no vault/cost
   column reachable.
3. Signature switch: with features.delivery_signatures off, an invoice issues from order confirm with no
   delivery row and the snapshot still writes; with it on, the gate still refuses an unacknowledged
   delivery (the D-49 regression — proof the control was switched, not deleted).
4. RLS matrix: rows for any new function-facing surface; the full existing role × table × operation suite
   must stay green.
5. Everything here is read-only survey: no commands run per the task boundary; pnpm db:test, lint,
   typecheck not run by this task. [U: runtime behaviour — all claims above are file-verified]

## Biggest risk
control.invoice_signature_gate on public.invoice fires on EVERY invoice insert and demands a signed salon
acknowledgement bound to a delivery that will no longer exist. If the minimal flow ships without handling
it, no order can ever be invoiced; if it is silently dropped, D-49 (an MJ rule) is weakened without a
DEVIATION. The config-switched trigger plus a logged DEVIATION is the only path that satisfies both.
