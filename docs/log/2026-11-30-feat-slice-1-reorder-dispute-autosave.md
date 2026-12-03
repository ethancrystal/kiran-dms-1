# 2026-11-30 01:45 PKT · Antigravity · pro · branch feat/salon-order-review-flow · TASK
**Task:** P1-19 / UX Slice 1: 1-Tap "Reorder My Usual", 72-Hour Damaged Bottle Report, and Bulletproof Form Autosave.
**What / why:**
Implement Slice 1 of the user-approved UX hardening and delight roadmap:
1. 1-Tap "Reorder My Usual" (`apps/web/components/salon/salon-quick-reorder.tsx`, `apps/web/lib/salon/quick-reorder.ts` and `apps/web/app/salon/page.tsx`):
   - Computes previous order staples and provides a prominent 1-tap replenishment action for salon owners on `/salon`, automatically populating their shopping basket with exact SKUs and quantities.
2. 72-Hour Damaged Bottle Report (`apps/web/components/salon/salon-product-dispute-modal.tsx`):
   - Solidifies the 72h dispute experience with guided 2-photo checklist (carton/label photo and leaking/damaged bottle photo) using in-browser image compression (`compressImageFile`), monotonic countdown timer (`remainingMs`), and clean error/success messaging.
3. Bulletproof Form Autosave Engine (`apps/web/lib/outbox/use-form-draft.ts` and `apps/web/components/draft-recovery-banner.tsx`):
   - Client-side persistent draft management with automatic debounced saving, restoration banner, and clean dismissal on submit across rep visit logging, order notes, and salon shopping basket.

**Evidence:**
- Preflight: `pnpm agent:preflight` passed cleanly.
- Unit test suite: `pnpm --filter @kiran/web test` passed (8 test files, 70 tests passed):
```
Test Files  8 passed (8)
     Tests  70 passed (70)
  Duration  3.28s
```
- Workspace typecheck: `pnpm typecheck` passed cleanly across all packages:
```
Scope: 3 of 4 workspace projects
packages/import typecheck: Done
packages/shared typecheck: Done
apps/web typecheck: Done
```
- Code formatting and lint check: `pnpm lint` passed with 0 errors across 371 files:
```
Checked 371 files. No fixes applied.
Found 0 errors.
```
- Activity validation check: `pnpm activity:check` passed.

**Self-verification:** Verified by Antigravity on branch feat/salon-order-review-flow at commit 72605ea. All 3 UX components, helper libraries, and unit tests are implemented, typed, formatted, and passing.

**Next / needs:** Proceed to UX Slice 2 (Lag-Free Virtualized Tables and Digital Cash Receipt QR) as approved in blueprint.

Security checklist:
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13) (client-side UX slice)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08)
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
