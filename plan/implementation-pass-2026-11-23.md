# Implementation pass 2026-11-23 — remaining Phase 1 work, sliced

Written by the slicer of the takeover recorded in docs/log/2026-11-23-impl-pass-takeover.md.
Branch: feat/impl-pass-2026-11-23-autoclaw, branchBase b3e59a2 (origin/main, the merge of PR 146), claim commit c7558d5.
Slice interface per workflows/impl-pass-2026-11-23.ts (Slice: id, title, sourceIds, dependsOn, scope <=300 chars, acceptance 2-5, conflict).

**In flight:** the baseline db:test is running detached on this worktree (log dbtest-impl-pass-2026-11-23.log). Slice acceptance evidence that needs database runs is collected only after it completes. No slice may start a second embedded Postgres or vitest run while it is live.

**Id space:** repository ids from docs/ACTIVITY.md section 14 are used throughout. The plan of record (implementation_plan (3).md) labels the C4-versus-PR-137 conflict "B-64" — that collides with the repository's B-64 (the stopped Hermes run's impl-pass baseline blocker). In the repository's id space: B-63 (vault encryption) sits on the vault worktree's docs/ACTIVITY.md section 14 and reaches main with PR 137; B-64 and B-65 are unpushed local records of that stopped run. Nothing below uses the plan's "B-64" label.

**Exclusions honored (takeover entry, not re-sliced):** the parallel Preparing-for-Attachment session owns per-role auth sessions with role-permission routes, multi-user order lifecycle E2E with failure paths, persistence and concurrency tests, the RLS-matrix extension for uncovered roles, and the CI real-backend job extension. The vault stays held on B-63 (PR 137). Wave A surface routing stays parked on the railway deploy record section 4 answer. Real reminder sending stays parked on B-61. Already-merged work (PR 146 tranche, PRs 131-145, PRs 140-143) is not re-sliced. stock_lot is an MJ decision (deferred line 8), not silent rework.

## Slices

### S1 — Verify the merged Gemini tranche (verification only)

```yaml
id: S1
title: Verify the merged Gemini tranche (verification only)
sourceIds: P1-44, P1-33, P1-39, P1-08
dependsOn: []
scope: "Verification only. Exercise the PR 146 tranche implemented but unverified: audit page, operational-completion RPC semantics, low-stock salon catalogue, shop pages, PWA build. db suites run after the baseline lands; four unverified coverage-matrix notes get evidence; defects logged, not fixed."
acceptance:
  - "Targeted db suites (operational-completion 6 tests, catalogue-availability, storefront-catalogue, function-gates, verifier-attacks, rls-matrix) run green on this worktree after the baseline completes; counts recorded in the slice's log entry."
  - "The /office/audit, /shop, /shop/[slug], /offline and salon low-stock surfaces render real database data with correct role gating on the local stack (pnpm -C apps/web build --webpack; browser pass where the environment allows); the four unverified coverage-matrix notes gain evidence citations and node scripts/coverage/check.mjs exits 0."
  - "Any defect found is logged (CORRECTION or BLOCKER), not fixed in this slice; no board row flips to VERIFIED without section 7 attempt-to-break evidence."
conflict: ""
```

Why first: cheapest, and its findings feed S2-S4. Source text — the gemini-port entry (docs/log/2026-11-23-gemini-port.md) records: "the matrix rows gained the four new routes with unverified notes"; Reviewer A adopted the completion set with "tests and RLS-matrix rows missing" later closed, and the tranche merged through PR 146 with CI green (run on 9e3b822) except the pre-existing office-suite device-approval failure.

Exact objects verified as landed before slicing:
- apps/web/app/office/(shell)/audit/page.tsx exists and calls app.office_audit_events (owner-only per test).
- supabase/migrations/20261122020000_operational_completion.sql creates receivable_writeoff (line 70), order_closure (365), bank_deposit (640), catalogue_import_batch (764), stock_lot (1126), each forced-RLS, append-only, audited.
- The payments overlay restated there (line 221) excludes reversed payments and adds written_off_paisa; app.installment_state (line 130) and app.office_receivables_ageing (line 173) carry the same filter.
- Storefront isolation 20261122010000 with the paired renames; PWA set apps/web/app/sw.ts, apps/web/app/manifest.ts, apps/web/app/offline/page.tsx; low-stock migration 20261122030000; import parse route apps/web/app/api/import/parse/route.ts and the products upload page.

Coordination: do not touch e2e-stack/roles-coverage.spec.ts — the pre-existing device-approval failure (run 45105302223) is owned by the separate red-fix claim (fix/office-baseline-device-notice, worktree red-fix).

### S2 — B-45 rework: close the undelivered remainder of a part-delivered order

```yaml
id: S2
title: B-45 rework - close the undelivered remainder of a part-delivered order
sourceIds: B-45, P1-06, P1-30
dependsOn: []
scope: "Restate app.office_close_order per decided B-45: office closes the undelivered remainder of a part-delivered order, mandatory reason, order_closure row, audit. Delivered-and-settled path untouched; fully-delivered timing open (MJ). Tests: remainder closes once, replay idempotent, refusals tested."
acceptance:
  - "A part-delivered order (whatever the sales_order guard's own state name is - read the enum and guard before writing) can be closed by owner or manager at AAL2 with a mandatory reason; status becomes closed, an order_closure row and an audit event land, and replaying the same client_id returns the same row and changes nothing."
  - "Closing refuses a missing or out-of-range reason and refuses draft, confirmed and cancelled orders (app.cancel_order path unchanged); rep and anonymous callers are refused with the standard denial."
  - "After closure the salon's credit exposure no longer counts the undelivered value (the A-10 rule sums open installment orders only) - proved by a test, reported as the documented default derivation, not a new rule."
  - "The merged delivered-and-settled behaviour is unchanged; the fully-delivered open question is recorded as still open for MJ in the slice's log entry, not decided."
conflict: ""
```

Source text — docs/ACTIVITY.md section 14, B-45, status DECIDED in part (docs/decisions/2026-11-19-mj-answers): "owner or manager may close the remainder of a part-delivered order, with a mandatory reason; when a fully delivered order becomes closed is still open". The gemini-port review verdict: "B-45 closure REWORK (implements the still-open question, not the decided part-delivered remainder)".

Verified gap in the tree: app.office_close_order (20261122020000, line 390) refuses any order whose status is not 'delivered' ("only a delivered order can be closed") and refuses while any invoice outstanding remains — the decided remainder path does not exist, and no apps/web caller exists (grep over apps/web: no match). Expected tables/RPCs/tests: one forward migration (next free number after 20261122120000, implementer picks per numbering convention) restating app.office_close_order; order_closure and its matrix rows reused; new tests in a closure test file beside operational-completion.test.ts; the office orders screen gains the close action calling the RPC (the Orders page's Closed filter is currently always empty).

### S3 — Receivables completion: write-off permission, money screens, B-52 test

```yaml
id: S3
title: Receivables completion - write-off permission, money screens, B-52 test
sourceIds: B-39, B-52, P1-07, P1-08, CTL-04
dependsOn: []
scope: "Forward migration relaxes app.owner_writeoff_receivable to owner or manager at AAL2 per the 2026-11-20 decision; owner-only test updated. Office receivables gains write-off and bank-deposit panels over the existing RPCs. db test: a reversed payment does not lower an invoice outstanding (B-52)."
acceptance:
  - "A manager at AAL2 records a receivable write-off against an installment with remaining balance; a rep and an anonymous caller are refused; replaying the same client_id returns the same row and changes nothing."
  - "The updated db test replaces the owner-only pin in operational-completion.test.ts (line 164): owner and manager succeed, rep and unauthenticated refused, AAL2 enforced."
  - "The receivables page lists write-offs (app.office_writeoffs) and a salon's open installments (app.office_salon_open_installments) and records a write-off with a mandatory reason; the database's refusal wording shows verbatim."
  - "The same page records a bank deposit (app.office_record_bank_deposit) that reduces office cash and appears in app.office_bank_deposits; the exceeds-office-cash refusal shows verbatim; no hard-coded figures."
  - "New db test: after app.office_reverse_payment the invoice's outstanding_paisa counts the reversed payment as unpaid again (a reversal never lowers what the salon owes) - the B-52 test that no test currently covers."
conflict: ""
```

Source text — docs/decisions/2026-11-20-mj-writeoff-and-cleanup.md: MJ: "1 Owner and Manager both"; "An owner or a manager may decide every write-off — receivable (salon debt) and stock — at any amount, with no threshold." Controls that stay: AAL2, maker != checker where an approval exists, idempotency key, reps cannot request, audited. Also ACTIVITY section 14 B-39 records the same override ("Overridden by MJ on 2026-11-20").

Verified gaps in the tree: app.owner_writeoff_receivable (20261122020000, line 255) begins with `perform app.assert_owner();` — owner-only, contradicting the recorded decision; the test at supabase/tests/operational-completion.test.ts line 164 pins that owner-only behaviour ("requires owner role and rejects unknown/manager calls"). apps/web has no caller of office_writeoffs, office_salon_open_installments, office_record_bank_deposit or office_bank_deposits (grep over apps/web: no match) — both screens are missing. The merged bank_deposit table (line 640) has no slip-photo column, while the plan of record describes deposits with slip photos: record that deviation for MJ in the slice's log entry rather than inventing a storage design. B-52 evidence: the reversal filter is landed (overlay restated in 20261122020000 line 221 with the payment_reversal exclusions and written_off_paisa; installment_state line 130; office_receivables_ageing line 173), but no test reverses a payment against an invoice's outstanding (grep of supabase/tests for outstanding finds only investor and composer assertions, none over reversals) — B-52's own row requires exactly that test.

Expected files: one forward migration; supabase/tests/operational-completion.test.ts updated; one new db test file for the reversal-vs-outstanding behaviour; apps/web/app/office/(shell)/receivables/page.tsx extended with the two panels following the page's existing patterns (five states, provenance, the database's refusal wording); rls-matrix rows unchanged unless the migration adds objects.

### S4 — Offboarding: enforce the readiness warnings, build the single screen

```yaml
id: S4
title: Offboarding - enforce the readiness warnings, build the single screen
sourceIds: P1-08, CTL-06, CTL-15, CTL-16, SEC-08
dependsOn: []
scope: "owner_complete_offboard refuses while readiness reports rep cash or bag holdings (restrictive default; assumption goes to ACTIVITY section 15). Offboarding panel on the owner-only team page using the two RPCs; warnings and refusal wording shown verbatim; db and matrix tests updated."
acceptance:
  - "Offboarding a rep whose readiness reports nonzero rep cash or bag units is refused (55000) with wording naming the holding; after the cash is handed over and the bag emptied the same offboarding succeeds."
  - "Pending or disputed handovers still block (existing guard unchanged); the last-active-owner guard and the no-self-offboarding guard are unchanged and retested."
  - "The team page (owner-only) shows the readiness panel (warnings, rep cash, bag units, pending handovers, devices, open days) and the completion control; the manager sees no control; the database's refusal wording shows verbatim."
  - "db tests: clean offboarding revokes devices, ends territories, closes open days, clears the vault grant and writes the audit event; a repeat call is refused cleanly by state with no second effect."
  - "The restrictive-default assumption is recorded in ACTIVITY section 15 and in the slice's log entry."
conflict: ""
```

Source text — plan of record Wave C: "single-screen offboarding (P1-08)"; board row P1-08 (control layer, CTL-06, 11, 15, 16; SEC-06, 08). The gemini-port review: write-offs, bank deposits, audit viewer, offboarding ADOPT-WITH-CHANGES — "offboarding ignores its own cash/bag warnings".

Verified gaps in the tree: app.owner_offboard_readiness (20261122020000, line 991) computes rep cash (app.rep_cash_balance), bag units, pending handovers, territories, open days, devices and can_offboard_cleanly; app.owner_complete_offboard (line 1067) blocks only on pending handovers and never reads the cash or bag figures — the warnings are computed and then ignored. apps/web has no caller of either RPC (grep over apps/web: no match) — there is no offboarding screen at all, so the plan's single-screen offboarding is unbuilt. The restrictive default (refuse while holdings remain) follows ACTIVITY section 1's more-restrictive rule; MJ can relax it later.

Expected files: one forward migration restating owner_complete_offboard (or a guard helper); supabase/tests/operational-completion.test.ts offboarding tests extended; apps/web/app/office/(shell)/team/page.tsx gains the owner-only panel; ACTIVITY section 15 assumption row and the slice's log entry in the implementer's own commit.

### S5 — C5: wire the encrypted outbox into the rep area (P1-09)

```yaml
id: S5
title: C5 - wire the encrypted outbox into the rep area (P1-09)
sourceIds: P1-09, NFR-01, NFR-02, ORD-10
dependsOn: []
scope: "Mount startSync on the app shell (online, focus, 30s tick) and route the rep mutations through outbox.submit with dependsOn chaining per c5-research (7 mutations, 8 call sites). Outbox page and offline shell already exist. Check-in grace stays out (B-31c open); db-level idempotency proof only."
acceptance:
  - "startSync is mounted once on the /app shell and fires on online, focus and the 30s tick; concurrent sync attempts are collapsed (unit-testable against lib/outbox)."
  - "The seven rep mutations (per c5-research's call-site list) queue through outbox.submit while offline, drain on reconnect, and a server refusal appears on /app/outbox with the database's wording."
  - "Dependent actions chain on queued parent ids (dependsOn) and do not fire before their parent drains."
  - "Replaying a drained queue item inserts no duplicate rows - client_id idempotency proved by a db-level test; browser journeys stay with the parallel session."
  - "B-31c's check-in grace is not implemented; P1-09 task 1 stays recorded as blocked on MJ."
conflict: ""
```

Source text — plan of record Confirmed Decision 4 workstream 1 and Wave B: "Mount global startSync(), wire active /app mutations through encrypted outbox.submit"; board row P1-09: "no page calls submit and startSync is not mounted, so rep writes are still online only".

Verified gaps in the tree: apps/web/lib/outbox/index.ts defines startSync (line 255) and submit; grep over apps/web finds no caller of startSync and no rep form page importing submit — the rep pages (day, order-notes, salons, route, deliveries) write online-only. The outbox page (apps/web/app/app/outbox/page.tsx) lists, discards, retries and syncs manually; app/layout.tsx opens /app/outbox without signal; sw.ts and manifest.ts are landed. The research at .internal/cluster-research/c5-research.md (preserved per docs/log/2026-11-22-finish-worktrees.md) scoped C5 as GO: seven mutations across eight call sites, no DEVIATION needed; task 1 (captured-time rule) is the separate blocked piece (B-31c, deferred line 5).

Expected files: apps/web/app/app/layout.tsx (mount), the seven call-site pages, no new dependency (the outbox lib and Serwist are landed). Coordination: the parallel Preparing-for-Attachment session owns persistence, concurrency and multi-user E2E — this slice proves wiring and idempotency at the db/unit layer only.

### S6 — Cron reminders route onto the service-role boundary

```yaml
id: S6
title: Cron reminders route onto the service-role boundary
sourceIds: P1-38, H-18, H-21, MSG-03
dependsOn: []
scope: "Rework /api/cron/reminders off raw pg and DATABASE_URL onto the service-role boundary (service role or least-privilege cron role); bearer gate fail-closed; mail adapter-backed with the not_configured dry-run default (B-61). Tests: missing or wrong bearer refused; dry-run marks not_configured."
acceptance:
  - "POST without a bearer and with a wrong bearer are refused fail-closed (401/403), unchanged from today."
  - "The job no longer opens a raw pg client on DATABASE_URL: it runs through the service-role boundary or a least-privilege cron role, and control.due_approval_reminders and control.record_approval_reminders_tx stay revoked from every API role (function-gates stays green)."
  - "With no mail token configured the job records its claims as not_configured (dry-run) and sends nothing."
  - "The owner-session interactive path is unchanged; the existing lib/email node:test suite passes."
conflict: ""
```

Source text — gemini-port Reviewer B: "cron route adopt-with-changes (raw pg with DATABASE_URL, never passes assert_service_role; their control.* pair is callable only as DB owner; bearer gate fail-closed; Resend hard-coded = H-21 needs MJ)"; Reviewer A: "control.* reminder pair RECONCILE with our existing app.approval_reminders_due/record pair". B-61 default: nothing is sent until MJ names the service; the dry-run not_configured guard stays.

Verified gap in the tree: apps/web/app/api/cron/reminders/route.ts imports pg, opens `new pg.Client({ connectionString: process.env.DATABASE_URL })` under the cron bearer, calls control.due_approval_reminders() and control.record_approval_reminders_tx() directly as the database owner (bypassing the RPC/role boundary the rest of the system enforces), and hard-codes the Resend endpoint inside configuredAdapter. The interactive owner-session path (assert owner, app.owner_due_reminders / app.owner_record_due_reminders) is the correct pattern to follow. Real sending stays parked on B-61 — this slice changes only the boundary and keeps the adapter's not_configured default; the vendor choice itself is MJ's (deferred line 6).

Expected files: apps/web/app/api/cron/reminders/route.ts reworked; apps/web/lib/email/reminder-job.ts unchanged or minimally adjusted; tests beside the existing lib/email suite plus a route-level test; no new dependency.

## Deferred (remaining work, one line each, execution order)

1. Wave A surface-aware env routing (plan Confirmed Decision 2) — parked on the 2026-11-21-railway-deploy-record section 4 answer; excluded by the takeover scope; build nothing that bakes either side of the live conflict.
2. C4 typed RPC client adoption (packages/shared rpc-contract landed unadopted; C4a/C4b research at .internal/cluster-research) — collides with draft PR 137's vaultRpc addition to the same client; PR 137 is held on B-63 (the plan of record's "B-64" label; the repository's B-64 is the stopped Hermes baseline record).
3. B-46 server-side A4 invoice PDF with logo and audited signature — open PR 145 owns the whole area (feat/p1-31-invoice-pdf); slice only after it merges.
4. Excel .xlsx bulk import with content-hash batch idempotency (plan Wave C) — CSV-only today; waits on MJ's Excel-versus-CSV ruling (docs/log/2026-11-22-p1-43-sheet-import-addendum.md).
5. B-31c one-hour offline check-in grace — the port's server-side rejection was removed for contradicting H-09 and NFR-01 (gemini-port entry, continuation 3); MJ decides the design; P1-09 task 1 stays blocked.
6. Reminder repetition schedule and real sending (P1-38) — parked on B-61; the not_configured dry-run default stays until MJ names the e-mail service and sender.
7. B-48 to B-51 wording and amount fixes (alignment C6/C8) — amounts pending MJ; the as-built defaults stand meanwhile.
8. stock_lot removal or ratification (H-22: a Phase 2 section inside Phase 1 migration 20261122020000, merged in error with PR 146) — MJ's decision; the matrix rows and verifier pins cover it today, so removal is a rework, not a quick edit.
9. Remaining P1-08 backend: bank-detail lock, balance-confirmation list, daily owner digest (CTL-11, 15, 16) — board row scope beyond the plan's Wave C enumeration; schedule after S4.
10. P1-10 owner dashboard tiles and in-app notifications; P1-11 admin config and company profile screens — NOT STARTED on the board.
11. P1-03 rep map (MAP-01, 02, 03, 12) — NOT STARTED on the board while the plan of record schedules the map adapter in Phase 2 (row 3); MJ reconciles the two sources before anyone builds.
12. P1-15 independent agents; P1-17 bag load suggestion and automatic lost-demand capture — NOT STARTED; board order 12.1 places them after P1-06 and P1-04.
13. P1-12 backup and restore drill and staging smoke — the Wave D parts outside the parallel session's lane; the environments and the drill itself are MJ-run (section 10).
14. 44px touch-UI audit and the low-end bundle target (Wave B tail) — after S5; dependabot PR 127 (TypeScript 7) stays with MJ, recommend close-and-rebase (docs/log/2026-11-22-finish-worktrees.md).

## h22Note

Waves E and F (Phase 2/3) excluded per H-22; recorded dependencies: real reminder sending waits on B-61, Wave A routing on the railway record section 4 answer, the vault on B-63 and draft PR 137, and the already-merged Phase 2 stock_lot section awaits MJ's removal-or-ratification decision.

## Notes

Coverage: every plan-of-record Waves A to D item is landed and verified (the PR 146 tranche, B-62, the PWA set), scheduled in S1-S6, or deferred above with its named gate; the parallel Preparing-for-Attachment session's lanes are excluded and S5 keeps to wiring plus db-level idempotency. Conflicts: none of S1-S6 touches the areas of open PRs 145, 137 or 127; those areas are deferred with the conflict named. Not verifiable at slicing time: the baseline db:test is still running detached on this worktree, so all database evidence waits for its completion, and PR states were read live only at slicing time.