# Implementation Plan: Gate 2 Growth Engine Metrics Validation & Telemetry Engine

**Date:** 2026-11-29  
**Specification:** `docs/superpowers/specs/2026-11-29-gate-2-metrics-validation-design.md`  
**Branch:** `feat/p2-rep-onboarding-gate2-readiness`

---

## 1. Plan Overview & Work Breakdown

This implementation delivers the end-to-end telemetry, live SQL evaluation engine, immutable audit logs, and executive UI for validating the **Gate 2 Growth Engine exit criteria**.

### Phase Breakdown

- **Phase 1: Database Migration & Schema Engine (`supabase/migrations/`)**
  - Create forward-only migration `20261129040000_gate2_metric_validation_engine.sql`.
  - Tables: `control.digest_review_log` and `control.gate_signoff_log`.
  - Security: Deny-by-default RLS, `control.forbid_mutation()` append-only triggers, SHA-256 hash chains.
  - RPCs:
    - `app.owner_acknowledge_digest(p_review_date date, p_findings_count int, p_summary jsonb)` (AAL2 Owner).
    - `app.office_evaluate_gate2_metrics(p_as_of_date date default current_date)` (Office/Owner).
    - `app.owner_signoff_gate2(p_notes text)` (AAL2 Owner).

- **Phase 2: Shared Types & Typed RPC Contracts (`packages/shared/`)**
  - Update `packages/shared/src/types.ts` with `Gate2CriteriaResult`, `Gate2EvaluationResult`, `GateSignoffRow`, `DigestReviewRow`.
  - Register RPCs in `packages/shared/src/rpc-contract.ts` (`AppRpcMap`).

- **Phase 3: Executive Office Dashboard (`apps/web/`)**
  - Implement `/office/audit/gate-2` (`apps/web/app/office/(shell)/audit/gate-2/page.tsx`).
  - Add navigation item under Office Shell Administration (`apps/web/lib/office-nav.ts`).
  - Features: Real-time criteria KPI cards, aging curve slope visualizer, reorder follow-through gauge, 20-day digest streak tracker, and Owner AAL2 Sign-off modal.

- **Phase 4: Automated Verification & Invariant Suite (`supabase/tests/`)**
  - Create `supabase/tests/gate2-metrics-evaluation.test.ts`.
  - Invariant tests:
    - TC-01: Append-only mutation guards on `control.digest_review_log` and `control.gate_signoff_log`.
    - TC-02: AAL2 Owner barriers on acknowledgment and sign-off RPCs.
    - TC-03: Formula accuracy for reorder follow-through ($N_{\text{ordered}} / N_{\text{due}}$) and overdue aging curve.
    - TC-04: Working-day streak calculation logic.
    - TC-05: Live evaluation RPC pass/fail logic.
    - TC-06: End-to-end Gate 2 sign-off execution and audit trail logging.

- **Phase 5: Repository Validation & Activity Logging**
  - Run `pnpm typecheck`, `pnpm lint`, `pnpm db:test`, `pnpm activity:check`, and `pnpm agent:preflight`.
  - Update `docs/ACTIVITY.md` and log entry in `docs/log/`.

---

## 2. Invariant & Security Guardrails
1. Money strictly in integer paisa (`*_paisa`, `bigint`).
2. Server time authoritative (`now()`, `clock_timestamp()`).
3. Append-only tables protected by `control.forbid_mutation()` trigger.
4. All RPCs have `set search_path = ''` with explicit caller role and AAL2 MFA verification.
5. No client-side math in security or governance logic.