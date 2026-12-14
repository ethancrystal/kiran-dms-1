# 2026-12-03 14:14 PKT · Grok · grok-4 · feat/billing-path-cash-credit · TASK
**Task:** P1-48 (ORD-02, ORD-04, ORD-05, SAL-04; office order page, order form, invoice sheet and PDF, salon orders, app.salon_my_orders)
**What / why:** Cash is the default. Only the owner grants credit, by the existing plans CASH, INST2 and INST4. A normal office order stays deliverable: the order page still calls app.office_deliver, and no office screen calls app.office_issue_order_invoice. A handed-over manifest shows In Transit on that salon's order while the order stays confirmed. Status of this entry: IMPLEMENTED - NOT VERIFIED. This is the builder's log, not an independent check.
**Evidence:**
- Worktree C:/Users/moizjmj/K-billing-path, branch feat/billing-path-cash-credit, base 8e7cd45468ca5cedf7aea42543dd9d41cead568e. Not committed.
- pnpm agent:preflight: PREFLIGHT OK, branch feat/billing-path-cash-credit, worktree clean at the start.
- pnpm db:test -- supabase/tests/billing-path-cash-credit.test.ts:
```
Test Files  1 passed (1)
     Tests  2 passed (2)
  Duration  38.62s
```
- pnpm -C apps/web test lib/billing-path.test.ts lib/invoice-pdf.test.ts, repeated after Biome wrapped lines:
```
Test Files  2 passed (2)
     Tests  9 passed (9)
  Duration  24.71s
```
- pnpm typecheck: exit 0. supabase/tests tsc, packages/import, packages/shared and apps/web all finished with no error.
- pnpm activity:check: the first run failed because the P1-48 status cell contained the letters of the word verified inside "not verified". The cell now reads IN PROGRESS with this log stem. The second run printed activity-log-check OK, owner terms checked 0.
- Not run: the full database suite, pnpm lint on the whole repo, and the browser stack. Biome check on the edited files reported 3 existing warnings (img elements and innerText) and fixed formatting. Exit 0.
- docs/16 does not require franchise or group credit. app.evaluate_order was not replaced. delivery_mode and bag_now writes were not changed. app.office_issue_order_invoice remains for its existing tests and is not on the office billing screens.
**Next / needs:** An independent check. No commit and no pull request in this session.

Security checklist:
[x] RLS enabled and forced; no new table. app.salon_my_orders still returns only the caller salon. The other salon test sees no row (H-13)
[x] Append-only respected; no new update or delete grant (H-06, H-07)
[x] The new function is a read, security definer, search_path empty. Money and stock writes stay on the existing app.office_deliver path (H-08)
[x] No new table, so no new audit trigger. Existing chain not edited (H-17)
[x] No vault, supplier or classified field in the salon read (H-01, H-05)
[x] No secrets and no real personal data in the diff (H-02, H-03, H-20)
[x] app.owner_set_credit stays owner-only. A manager raise keeps the plan. A manager cannot pick credit on the order form (H-15)
[x] No control weakened or skipped (H-16)
[x] Board row P1-48 added. docs/16 was not overridden (H-25)
[x] The focused tests above were run and the results are the real output (H-23, H-24)