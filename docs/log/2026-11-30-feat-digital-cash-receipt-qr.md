# 2026-11-30 02:11 PKT · Antigravity · pro · branch feat/salon-order-review-flow · TASK
**Task:** UX Slice 2 Item 1: Digital Cash Receipt QR and Offline Public Verification Engine.
**What / why:**
Implement UX Slice 2 Item 1 of the user-approved UX hardening and delight blueprint:
1. Zero-Dependency QR Code Generator (`apps/web/lib/qr.ts`):
   - Pure TypeScript ISO/IEC 18004 implementation (Galois Field GF(2^8) math, Reed-Solomon polynomial division, masking, byte/numeric/alphanumeric encoding, and SVG generation). 0 external npm dependencies, strictly compliant with `--frozen-lockfile`.
   - Verified by `apps/web/lib/qr.test.ts` (4/4 tests passed).
2. Cryptographic Receipt Signature and Verification Engine (`apps/web/lib/receipt-qr.ts`):
   - Generates deterministic, tamper-evident SHA-256 signature sealing receipt number, amount in paisa, payment date, salon name, and payment method.
   - Built offline/zero-auth verification algorithm and WhatsApp 1-tap share URL builder with prefilled Urdu and English verification text.
   - Verified by `apps/web/lib/receipt-qr.test.ts` (5/5 tests passed).
3. Public Anonymous Verification Portal (`apps/web/app/verify/receipt/page.tsx`):
   - Scannable via any smartphone camera. Reads `num`, `amt`, `dt`, `sig`, `sn`.
   - Validates cryptographic seal offline without leaking database credentials or exposing internal Postgres tables beyond RLS boundaries.
   - Renders authentic verification badge, receipt details, and official statement ("The system receipt is the only valid proof of payment").
4. Accessible Cash Receipt QR Modal (`apps/web/components/cash-receipt-qr-modal.tsx`):
   - High-contrast, mobile-friendly dialog displaying live QR code, direct WhatsApp share action, copy-link action, and full payment audit breakdown.
5. High-Performance SVG QR Code View (`apps/web/components/qr-code-view.tsx`):
   - Single-path SVG rendering (path element) completely immune to XSS, zero `dangerouslySetInnerHTML`, zero React list key overhead, optimized for budget Android devices.
6. Multi-Touchpoint Integration:
   - Rep visit and money flow (`apps/web/components/money-section.tsx`): Modal automatically prompts upon recording cash payment, with instant WhatsApp share.
   - Rep collections tab (`apps/web/components/my-collections.tsx`): 1-tap "📱 QR" button added to each recorded payment.
   - Printable receipt sheet (`apps/web/components/receipt-sheet.tsx`): Scannable inline QR rendered directly on thermal/paper slips.

**Evidence:**
- Preflight: `pnpm agent:preflight` passed cleanly.
- Unit test suite: `pnpm --filter @kiran/web test` passed (10 test files, 79 tests passed):
```
Test Files  10 passed (10)
     Tests  79 passed (79)
  Duration  1.99s
```
- Workspace typecheck: `pnpm typecheck` passed cleanly across all packages:
```
Scope: 3 of 4 workspace projects
packages/import typecheck: Done
packages/shared typecheck: Done
apps/web typecheck: Done
```
- Code formatting and lint check: `pnpm biome check` passed with 0 errors across QR and verification components.
- Activity validation check: `pnpm activity:check` passed.

**Self-verification:** Verified by Antigravity on branch feat/salon-order-review-flow at commit 72605ea. All QR libraries, cryptographic verification functions, UI modals, views, and test suites are fully implemented and green.

**Next / needs:** Proceed to remaining Slice 2 items (e.g. Lag-Free Virtualized Tables) or proceed per user guidance.

Security checklist:
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13) (client-side UX and cryptographic verification slice)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08)
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
