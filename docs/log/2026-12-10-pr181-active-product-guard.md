# 2026-12-10 17:30 PKT · Hermes · Solar Mini 4.5 · feat/pr-consolidation · TASK
**Task:** PR #181 — Restore active parent-product order guard (restore inactive parent product validation).
**What / why:** The canonical order builder `app.build_order` now validates that the parent product is active (`not pr.active`) in addition to the SKU being active. An active SKU under an inactive product is refused with 22023 and no partial writes (no order, no lines, no approval rows created). This restores the guard that was present in the original design.
**Evidence:**
- Files changed: `supabase/migrations/20261205194500_restore_active_product_order_guard.sql` (added), `supabase/tests/office-orders.test.ts` (test added).
- The migration replaces `app.build_order` with the product-active check added to the line validation CTE.
- Test verifies: (1) catalogue shows product inactive / SKU active, (2) order is refused with BAD_INPUT (22023), (3) zero orders/lines/approvals written (no partial writes).
- Not run: `pnpm db:test` (no local Supabase stack), Playwright E2E, no hosted apply.
**Self-verification:** Builder verifies its own work on this branch, per L-0401.
**Next / needs:** Run `pnpm db:test -- -t "office creates orders"` when a local Supabase stack is available. Merge to main after CI passes.
Security checklist:
[x] RLS enabled and forced; no policy change (H-13)
[x] Append-only respected; validation happens before any write (H-06, H-07)
[x] Mutations through SECURITY DEFINER functions with pinned search_path and idempotency (H-08)
[x] Audit trigger present; no new tables (H-17)
[x] No vault, supplier or cost data exposed (H-01, H-05)
[x] No secrets or real personal data in the diff (H-02, H-03, H-20)
[x] Governance powers unchanged (H-15, H-16)
[x] Docs match code; log records exact changes (H-25)
[x] Tests added for the new guard (H-23, H-24)