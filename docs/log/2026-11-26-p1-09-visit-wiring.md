# 2026-11-26 23:58 PKT · AutoClaw · AutoClaw runtime · feat/p1-09-wire-outbox-1126 · TASK

**Task:** P1-09 (NFR-01, PIP-02, PIP-09; the rep visit form, the rep layout, a new mapper in apps/web/lib/outbox)

**What / why:** The outbox was complete but unused: `startSync` had no caller and no page called `submit`, so every rep write needed a live request and an offline visit was lost with a network error. This slice mounts the sync loop in the rep layout and routes one write, the salon visit, through `submit()`, because it is the one high-volume rep write that already carries a `client_id` and the database is idempotent on it (H-08). The page now says what actually happened: recorded, saved on this phone, or refused with the database's own words. No table, policy, function, migration or audit path changed.

**Evidence:**
- Branch feat/p1-09-wire-outbox-1126 from origin/main 9f1d3e6; worktree C:/Users/moizjmj/K-worktrees/p1-09-wire-1126. `node scripts/agent-preflight.mjs`: exit 0.
- Files: apps/web/lib/outbox/actions.ts (new: the visit to item mapper), apps/web/lib/outbox/actions.test.ts (new: 5 tests), apps/web/app/app/salons/[id]/page.tsx (VisitForm calls submit; sent, queued and refused each get their own message and the refusal text comes from the queued item), apps/web/app/app/layout.tsx (startSync mounted once per tab).
- `pnpm -C apps/web test`: exit 0, 5 files, 44 tests passed (39 before this branch, 5 new).
- `pnpm typecheck`: exit 0; shared, import and web each Done.
- `pnpm lint`: exit 0; 324 files checked, 64 warnings and 3 infos, no errors. This is the fair baseline: the worktree was installed from pnpm-lock.yaml, so Biome is the pinned 2.6.8 rather than the 2.3.15 found in the primary checkout.
- Not run: the Playwright suites (e2e and e2e-stack), pnpm db:test, and any browser journey on this host. The real-stack proof is left to CI and is not claimed here.

**Next / needs:** MJ: review the pull request; no decision is required for the code itself. Known limits, recorded rather than hidden: (1) `app.log_visit` still stamps `rep_day_id` from `my_open_day_id()` at send time, so a visit captured before midnight, or before the day is closed, and sent later can be refused or filed on the open day; plan Task 1 (`app.capture_day`, the captured-time window) is not implemented and is the next server slice. (2) After P1-47 retired rep cash, counts and deliveries, `OutboxFn` still lists `rep_record_payment`, `record_count` and `rep_submit_delivery`; they are dead entries and belong in the cleanup that removes their pages. (3) Every other rep write still calls its RPC directly; check-in and check-out carry no `client_id` on the server, so queueing them needs a server change first, not a page change.

**Follow-up (2026-11-27 PKT), the e2e-stack failure this branch caused:** the office browser job failed one test on this branch and nowhere else: e2e-stack/office.spec.ts:2116, the rep "Waiting to send" page, at `waiting.getByText('Tried 2 times.')` (element not found); 51 passed, 1 failed, 2 did not run. Root cause, not a flake: that spec seeds its own rows straight into the phone's IndexedDB, and until this branch nothing on any page ever sent them. With `startSync` mounted in the rep layout, opening the page kicks a drain, the seeded waiting row is due (`nextAttemptAt: 0`), so the app sends a deliberate fixture to `app.log_visit`, fails, and rewrites the row (attempts, or state refused) between the count assertion and the `Tried 2 times.` assertion. The fixture, not the page, was wrong: it described a state the running app cannot be in.

The fix is in the fixture only, with no product code touched: the seeded waiting row is written the way the queue's own backoff leaves it after two tries, `nextAttemptAt` an hour out (past the 30 s backoff cap), so no pass of the loop during the test treats it as due. The row still shows "Saved on this phone ... Tried 2 times." and still has to be read, retried and discarded by the page, so every assertion keeps its meaning (H-23: nothing loosened or skipped).

Evidence for the follow-up run: `pnpm -C apps/web typecheck` exit 0; `pnpm lint` exit 0 (324 files, 64 warnings and 3 infos, no errors, same baseline as above); `pnpm -C apps/web test` exit 0, 5 files, 44 tests. `pnpm exec playwright test e2e/outbox-drain.spec.ts` exit 0, 14 passed, including "an item still waiting out its backoff holds the items behind it, so the order is kept", which is the drain behaviour the fixture now relies on. NOT run here: the e2e-stack suite itself (office.spec.ts) nor `pnpm db:test`; the local host has no Docker, and the WSL Ubuntu distro carries docker and supabase CLI but its docker socket needs root that this session does not have. The fix's own test is therefore left to CI, and is not claimed as passed here.

**Next / needs (follow-up):** re-run the office-desktop stack job on this branch; if it is green, the PR's remaining review is MJ's.

Security checklist (tick honestly):
[ ] RLS enabled+forced; policies + role x table tests added/updated (H-13) (n/a: no table or policy changed; the visit still goes through app.log_visit as the signed-in rep on the approved device)
[ ] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07) (n/a: nothing append-only touched)
[ ] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08) (unchanged: the queue sends the same app.log_visit call with the same p_client_id, and the existing idempotent path answers a replay)
[ ] Audit trigger present; hash chain verifies (H-17) (unchanged: the same function writes the same audit event when the item lands)
[ ] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05) (n/a: no vault, supplier or cost data; the queued arguments hold the rep's own coordinates and note, and args and error are sealed at rest by store-idb)
[ ] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20) (none)
[ ] Governance powers still owner-only + AAL2 (H-15) (n/a: no permission described or changed)
[ ] No control weakened, skipped or temporarily disabled (H-16) (none: a refused item is shown with the database's words and never dropped, and the client queue cannot bypass app.log_visit)
[ ] Docs match code; deviations logged (H-25) (the P1-09 board row is updated in this commit; the plan's Task 8 stays recorded as partial)
[ ] Tests actually run; real results recorded (H-23, H-24) (unit, typecheck and lint above are this session's runs; e2e and db:test were not run and are not claimed)
