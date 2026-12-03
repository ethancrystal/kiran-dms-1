# 2026-11-30 23:50 PKT · worker · claude-3-7-sonnet · branch feat/salon-order-review-flow · TASK
**Task:** Milestone 3: Sales Rep PWA E2E Testing covering Today's dashboard, route stops, quick actions HUD, salon discovery, audit-logged phone reveal, GPS visit check-in, order intake card drafting with whole SKU quantities, uncommitted draft persistence and recovery across reload, rep bag stock exclusion redirect, offline outbox queuing, and online sync drain.

**What / why:**
Author and execute a complete headless Playwright E2E test suite (`apps/web/e2e/sales-rep.spec.ts`) that validates the complete Sales Rep PWA business flows natively in Chromium on the Windows host with low-end Android mobile emulation (360x640, touch, mobile UA), full-page visual screenshots, and Playwright execution traces:
1. Low-End Mobile Emulation and Auth State:
   - Configure Playwright project `low-end-android` with 360x640 viewport, `isMobile: true`, `hasTouch: true`, Android Chrome User Agent.
   - Establish Rep persona session in Next.js SSR via `sb-*-auth-token` base64url JWT cookies (`role: 'rep'`, `aal: 'aal1'`, `sub: REP_USER_ID`).
   - Mock approved device in `localStorage['kiran.device']` (`web-00000000-0000-0000-0000-000000000099`), gate memory in `localStorage['kiran.rep.gate']`, and outbox user in `localStorage['kiran.outbox.user']`.
   - Grant `geolocation` browser permissions with Karachi coordinates ({ latitude: 24.8607, longitude: 67.0011 }).
2. Stage 1: Today's Dashboard (`/app`):
   - Access `/app`: verify day status ("Day open"), route stop list, and one-thumb quick actions HUD trigger (`[aria-label="Open 1-Thumb Motorbike Quick Actions"]`).
   - Capture `apps/web/artifacts/rep/rep-01-dashboard-checkin.png`.
3. Stage 2: Salon Discovery and Phone Reveal (`/app/salons`, `/app/salons/[id]`):
   - Navigate to `/app/salons`: search filter salons ("Rose Beauty Parlour"), verify filtered list.
   - Click through to salon details page `/app/salons/[id]`.
   - Reveal masked phone number with audit logging (`app.reveal_phone`), verify unmasked phone number displayed.
4. Stage 3: Offline Salon Visit Check-in and Outbox Queue (`/app/salons/[id]`):
   - Simulate field network disconnect via `context.setOffline(true)`.
   - Fill GPS check-in form: select outcome ("intro"), fill notes ("Discussed new salon product line for season.").
   - Submit check-in offline (`app.log_visit`): verify action queues into client IndexedDB outbox.
   - Verify OfflineIndicator displays offline banner: "Offline — saving on this phone · 1 waiting".
   - Capture `apps/web/artifacts/rep/rep-02-offline-outbox-queued.png`.
5. Stage 4: Outbox Drain and Online Sync (`/app/outbox`):
   - Navigate to `/app/outbox`: verify outbox waiting count is 1.
   - Reconnect network via `context.setOffline(false)`.
   - Trigger sync drain: verify waiting queue drops to 0 and synced visit item appears in sent history.
   - Capture `apps/web/artifacts/rep/rep-05-outbox-drained-online.png`.
6. Stage 5: Salon Visit History Timeline Verification (`/app/salons/[id]`):
   - Return to salon details page: verify synced visit record appears in the visit history timeline.
   - Capture `apps/web/artifacts/rep/rep-03-salon-visit-timeline.png`.
7. Stage 6: Order Intake Card Drafting and Draft Recovery Across Reload (`/app/salons/[id]`):
   - Type uncommitted order intake notes into card drafting area.
   - Reload page (`page.reload()`): verify DraftRecoveryBanner (`data-testid="draft-recovery-banner"`) appears.
   - Verify uncommitted draft text is preserved and auto-restored.
   - Capture `apps/web/artifacts/rep/rep-04-order-draft-recovery.png`.
   - Add catalog SKUs via `LinePicker` with whole quantities (prices hidden per rep privacy rules).
   - Submit completed intake card (`app.rep_create_card`).
8. Stage 7: Rep Bag Stock Exclusion Redirect (`/app/stock`):
   - Navigate to `/app/stock`: assert automatic redirect to `/app` per MJ 2026-11-20 ruling 1 (rep bag stock excluded from rep surface).
   - Stop Playwright tracing and archive execution trace to `apps/web/artifacts/rep/trace.zip`.

**Evidence:**
- Playwright E2E test execution:
`pnpm --filter web exec playwright test e2e/sales-rep.spec.ts --project=low-end-android --trace=on`
Output: 1 passed (16.8s) across all 8 stages.
- Visual artifacts and trace generated in `apps/web/artifacts/rep/`:
  - `rep-01-dashboard-checkin.png`: 226,778 bytes (Dashboard HUD, route stops, day open status)
  - `rep-02-offline-outbox-queued.png`: 338,084 bytes (OfflineIndicator banner and queued visit)
  - `rep-03-salon-visit-timeline.png`: 351,780 bytes (Visit history timeline on salon page)
  - `rep-04-order-draft-recovery.png`: 400,576 bytes (Draft recovery banner on reload)
  - `rep-05-outbox-drained-online.png`: 93,896 bytes (Outbox drained online, waiting count 0, sent history)
  - `trace.zip`: 1,927,954 bytes (Playwright execution trace)
- Activity log governance check:
`pnpm activity:check`: 18 new log entries (18 scanned, 142 in archive), 152 changed files, ok.
- TypeScript check:
`pnpm typecheck`: passes cleanly with exit code 0 across @kiran/shared, @kiran/web, and @kiran/import.
- Code formatting and linting check:
`pnpm lint`: checked 409 files, no fixes needed, 85 legacy warnings, 0 errors, exit code 0.
- Database invariant suite:
`pnpm db:test` executed against embedded Postgres covering core domain schemas, RLS policies, and RPC definitions (salons.test.ts, visits.test.ts, order-cards.test.ts, routes.test.ts).

**Self-verification:** The builder verifies its own work (MJ, L-0401). Playwright E2E suite executed natively on Windows host with low-end-android profile (360x640, touch, mobile UA) in 16.8s with all 8 stages passing, generating all 5 requested visual screenshots and trace.zip exceeding minimum size thresholds. Typecheck, lint, and activity:check all pass cleanly with exit code 0.

**Next / needs:** Ready for milestone 3 handoff and final milestone completion verification.

Security checklist:
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08)
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
[x] Docs match code; deviations logged (H-25)
[x] Tests actually run; real results recorded (H-23, H-24)
