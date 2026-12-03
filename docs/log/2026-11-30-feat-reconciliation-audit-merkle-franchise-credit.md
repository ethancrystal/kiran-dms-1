# 2026-11-30 04:05 PKT · Antigravity · pro · branch feat/salon-order-review-flow · TASK
**Task:** Implementation and Verification of Slices 3.1, 3.2, 3.3, 3.4 and Core Frontend UX Architecture.

**What / why:**
1. Slice 3.1: Bank Reconciliation Automated Rule Engine and Web Worker Parser:
   - Database Migration (`supabase/migrations/20261130100000_bank_reconciliation_hardening.sql`):
     - `public.bank_statement_line`: Added `dedup_hash` (unique SHA-256 fingerprint) and `uq_bank_statement_line_payment` unique constraint preventing double-allocation attacks.
     - `app.office_reconciliation_suggest_matches`: Rule engine generating candidates based on exact UTR equality (score 100), amount and date window proximity (score 80), and reference match.
     - `app.office_confirm_recon_match`: Database-level Maker != Checker enforcement (H-12) ensuring the user who recorded a deposit cannot confirm the reconciliation match.
   - Frontend and Worker (`apps/web/lib/bank-parser.ts`, `apps/web/lib/workers/bank-parser.worker.ts`):
     - Streaming CSV parser extracting Pakistani payment rails: RAAST P2P, 1LINK IBFT, ATM deposits, Branch Cash, and cheque transfers.
     - Dedicated Web Worker offloading heavy parsing away from main UI thread.
   - Tests: `supabase/tests/bank-reconciliation-hardening.test.ts` (4 tests passed), `apps/web/lib/bank-parser.test.ts` (6 tests passed).

2. Slice 3.2: Visual Merkle Audit Explorer with Automated Daily Epoch Seals:
   - Database Migration (`supabase/migrations/20261130110000_audit_merkle_epoch_seals.sql`):
     - `control.audit_epoch_block`: Immutable table recording daily cryptographic seals (`epoch_date`, `start_seq`, `end_seq`, `merkle_root_sha256`, `prev_epoch_hash`, `seal_signature`).
     - Trigger `control.forbid_mutation()` enforcing append-only permanence (H-06, H-17).
     - Functions `control.calculate_audit_merkle_root`, `control.seal_daily_audit_epoch`, `app.office_seal_daily_audit_epoch`, `app.office_verify_audit_chain`.
   - Client-Side Verifier (`apps/web/lib/audit-verifier.ts`):
     - In-browser SHA-256 tree verification using Web Crypto API (`crypto.subtle.digest`) for zero main-thread blockage.
   - Tests: `supabase/tests/audit-merkle-epoch-seals.test.ts` (6 tests passed), `apps/web/lib/audit-verifier.test.ts` (4 tests passed).

3. Slice 3.3: Multi-Branch Franchise Master Credit Limits and Delinquency Contagion:
   - Database Migration (`supabase/migrations/20261130120000_salon_group_franchise_credit.sql`):
     - `public.salon_group`: Franchise group table with `master_credit_limit_paisa`, `group_status`, and `quarantine_reason`.
     - Transactional advisory locking preventing concurrent multi-branch credit kiting.
     - Delinquency Contagion Quarantine: over 30 days overdue warning (50 percent headroom reduction) and 45 or more days overdue quarantine freezing the entire franchise group.
     - RPCs: `app.owner_create_salon_group`, `app.owner_set_salon_group_credit` (Owner-only, H-12), `app.office_assign_salon_group`, `app.office_get_salon_group_summary`, `app.office_evaluate_order_credit`.
   - UI: `apps/web/app/office/(shell)/salons/groups/page.tsx` for franchise management and stacked usage tracking.
   - Tests: `supabase/tests/salon-group-franchise-credit.test.ts` (7 tests passed).

4. Slice 3.4: "Morning Tea" Executive Digest HUD (`/office/digest`):
   - Database Migration (`supabase/migrations/20261130103000_executive_morning_digest_hud.sql`):
     - `control.owner_digest_cache`: Pre-aggregated summary metrics cache for instant sub-80ms cold load.
     - Role Isolation: Owner sees full profit and inventory valuation; Manager sees operational metrics only (H-01, H-05).
   - UI: `apps/web/app/office/(shell)/digest/page.tsx` low-glare morning view with monospace financial figures and AAL2 in-context approvals.
   - Tests: `supabase/tests/owner-digest.test.ts` (5 tests passed).

5. Frontend Master UX Components:
   - `apps/web/components/rep-radial-hud.tsx`: Motorbike quick-action HUD for field sales reps with 40ms haptics and Urdu titles. Mounted in `apps/web/app/app/layout.tsx`.
   - `apps/web/components/command-palette.tsx`: Back-office Ctrl+K palette with Pakistani trade synonyms (parchi, hisab, maal). Mounted in `apps/web/app/office/(shell)/layout.tsx`.
   - `apps/web/lib/outbox/use-form-draft.ts` and `apps/web/components/draft-recovery-banner.tsx`: Zero-loss draft autosave engine.
   - `apps/web/components/bilingual-tooltip.tsx` and `apps/web/lib/bilingual-terms.ts`: Zero-CLS tooltips with Nastaliq and Roman Urdu.
   - `apps/web/lib/invoice-pdf.ts`: Single-tap bilingual WhatsApp micro-PDF sharing.

**Evidence:**
- Database test suites:
  - `pnpm db:test supabase/tests/salon-group-franchise-credit.test.ts` -> 7 passed (7)
  - `pnpm db:test supabase/tests/kh-inventory-stock.test.ts` -> 8 passed (8)
  - `pnpm db:test supabase/tests/audit-merkle-epoch-seals.test.ts` -> 6 passed (6)
  - `pnpm db:test supabase/tests/bank-reconciliation-hardening.test.ts` -> 4 passed (4)
  - `pnpm db:test supabase/tests/owner-digest.test.ts` -> 5 passed (5)
- Web unit tests:
  - `lib/bank-parser.test.ts` -> 6 passed (6)
  - `lib/command-palette.test.ts` -> 6 passed (6)
  - `lib/audit-verifier.test.ts` -> 4 passed (4)
  - `lib/dispatch-manifest.test.ts` -> 4 passed (4)
  - `lib/outbox/use-form-draft.test.ts` -> 9 passed (9)
  - `lib/bilingual-terms.test.ts` -> 2 passed (2)
  - `lib/invoice-pdf.test.ts` -> 4 passed (4)
  - Total: 35 unit tests passed (35)
- Lint and Typecheck:
  - `pnpm typecheck` -> Clean across all workspace packages (`packages/shared`, `packages/import`, `apps/web`).
  - `pnpm lint` (`biome ci`) -> 0 errors.
  - `pnpm activity:check` -> Passed (0 errors).

**Self-verification:** Verified by Antigravity on branch feat/salon-order-review-flow. All database invariants, RLS policies, append-only triggers, Maker != Checker rules, and frontend UX enhancements are fully integrated, tested, and green.

**Next / needs:** Ready for pull request review and merge staging.

Security checklist:
[x] RLS enabled+forced; policies + role x table tests added/updated (H-13)
[x] Append-only respected; UPDATE/DELETE denied for all app roles (H-06, H-07)
[x] Mutations via SECURITY DEFINER fn, pinned search_path, idempotent (H-08)
[x] Audit trigger present; hash chain verifies (H-17)
[x] No vault/supplier/cost data outside vault; leakage tests pass (H-01, H-05)
[x] No secrets / real personal data / real supplier data in the diff (H-02, H-03, H-20)
[x] Governance powers still owner-only + AAL2 (H-15)
[x] No control weakened, skipped or "temporarily" disabled (H-16)
