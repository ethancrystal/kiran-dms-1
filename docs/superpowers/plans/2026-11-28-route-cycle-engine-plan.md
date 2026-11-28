# Implementation Plan: Phase 2 Route Generation and Reorder Cycle Engine

**Date:** 2026-11-28
**Branch:** `feat/p2-route-cycle-engine`
**Task ID:** `P2-01 / P2-02`

---

## Proposed Execution Steps

### Step 1: Database Migration (`supabase/migrations/20261128140000_route_cycle_engine.sql`)
1. Create `public.area_route_day` table with RLS, audit trigger, and no-mutation guard.
2. Implement `app.office_set_area_route_days(p_area_id uuid, p_weekdays integer[])` and `app.get_area_route_days(p_area_id uuid)`.
3. Implement `app.recalculate_cycle_estimates(p_salon_id uuid default null)`.
4. Update `app.finalise_delivery` to dynamically recalculate `cycle_days` from order delivery intervals.
5. Implement `app.preview_daily_route(p_rep_id uuid, p_day date, p_max_stops integer default 20)`.
6. Implement `app.auto_generate_daily_route(p_rep_id uuid, p_day date, p_max_stops integer default 20)`.
7. Enforce default revoke on all new functions, granting to `authenticated`.

### Step 2: Database Invariant & RLS Test Suite (`supabase/tests/route-cycle-engine.test.ts`)
1. Verify `area_route_day` CRUD, RLS, and office AAL2 gating.
2. Verify cycle calculation math (average intervals across 2 and 3 orders).
3. Verify due, overdue, and at-risk transition triggers.
4. Verify `app.preview_daily_route` and `app.auto_generate_daily_route` scoring, proximity ordering, territory boundaries, and role permissions.
5. Verify negative tests (anon, wrong territory, past date, non-rep/non-office caller).

### Step 3: Web App UI Integration
1. Enhance `/app/route/page.tsx` with "Auto-Fill Route" button, clear plain Urdu-English reason badges, and cycle due indicators.
2. Enhance `/office/(shell)/routes/page.tsx` with "Auto-Generate Route" workflow and Area Weekday Route schedule manager.

### Step 4: Full Verification & Logging
1. Run `pnpm db:test` for all tests.
2. Run `pnpm typecheck` and `pnpm lint`.
3. Run `pnpm activity:check`.
4. Create activity log entry `docs/log/2026-11-28-feat-p2-route-cycle-engine.md` and update `docs/ACTIVITY.md`.
