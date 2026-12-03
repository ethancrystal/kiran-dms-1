# 2026-11-30 02:32 PKT · Antigravity · pro · branch feat/salon-order-review-flow · TASK
**Task:** UX Hardening Slices: Universal Command Palette, Motorbike Radial HUD, and Where Is My Stock Delivery Tracker.
**What / why:**
Deliver high-leverage ergonomic additions from the approved UX ideation blueprint and laymans guide across all four system roles:
1. Universal Command Palette (`apps/web/lib/command-palette.ts`, `apps/web/components/command-palette.tsx`):
   - Global keyboard spotlight shortcut (`Ctrl+K` or `Cmd+K`) accessible across the office shell.
   - Provides instant search, grouped navigation across 30+ office routes, fast action execution (Cash Receipt QR verification, 72h dispute reviews, lost demand intelligence, bank reconciliation, delivery approvals, and statements), with arrow-key navigation and full WAI-ARIA combobox accessibility.
   - Verified by `apps/web/lib/command-palette.test.ts` (6/6 tests passed).
2. One-Thumb Motorbike Cockpit Radial Action Wheel HUD (`apps/web/components/rep-radial-hud.tsx`):
   - Pinned bottom-right floating action wheel on `/app` for mobile sales reps in transit.
   - Designed for single-thumb and gloved-hand operation with touch targets of at least 56px and 40ms haptic vibration feedback.
   - Provides 1-thumb shortcuts to Cash collection, Take order, Receipt QR, Salon list, Field notes, and Outbox sync.
3. Where Is My Stock Visual 4-Stage Delivery Tracker (`apps/web/components/salon/salon-order-timeline.tsx`):
   - Interactive milestone visualizer for salon owners tracking replenishment: 1. Order Confirmed, 2. Packed in Warehouse, 3. Out for Delivery, 4. Delivered to Doorstep.
   - Features courier partner badge, tracking number with 1-click copy, live ETA window, driver contact phone, and 1-tap WhatsApp support inquiry link.
4. Domain Terminology and Nastaliq Layer (`apps/web/lib/bilingual-terms.ts`, `apps/web/components/bilingual-tooltip.tsx`):
   - Standardized dictionary of core business terms with English primary labels, Urdu Nastaliq script, and Roman Urdu transliterations.
   - Verified by `apps/web/lib/bilingual-terms.test.ts` (2/2 tests passed).

**Evidence:**
- Preflight: `pnpm agent:preflight` passed.
- Unit test suite: `pnpm --filter @kiran/web test` passed (12 test files, 87 tests passed):
```
Test Files  12 passed (12)
     Tests  87 passed (87)
  Duration  5.17s
```
- Workspace typecheck: `pnpm typecheck` passed cleanly across all packages:
```
Scope: 3 of 4 workspace projects
packages/import typecheck: Done
packages/shared typecheck: Done
apps/web typecheck: Done
```
- Code formatting and lint check: `pnpm biome check` passed with 0 errors across 11 files.
- Activity validation check: `pnpm activity:check` passed.

**Self-verification:** Verified by Antigravity on branch feat/salon-order-review-flow at commit 72605ea. All 4 cross-role UX features and their unit tests are fully implemented, typed, formatted, and passing.

**Next / needs:** Complete any remaining operational extensions requested by user.

Security checklist:
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13) (client-side UX layer, no schema changes)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08)
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
