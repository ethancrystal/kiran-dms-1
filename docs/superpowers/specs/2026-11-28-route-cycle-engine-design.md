# Phase 2: Automated Route Generation and Salon Reorder Cycle Engine (P2-01 / P2-02)

**Author:** Antigravity (gemini-2.5-pro)
**Date:** 2026-11-28
**Requirements:** `PIP-04`, `PIP-05`, `PIP-06`, `PIP-08`, `MAP-04..08`
**Target Tables:** `public.cycle_estimate`, `public.route`, `public.route_stop`, `public.area_route_day`
**Authority & Precedence:** `docs/16-project-completion-goal.md`, `docs/ACTIVITY.md`, `docs/02-growth-pipeline.md`, `docs/03-requirements.md`

---

## 1. Executive Summary

Phase 2 transitions Kiran DMS from manual route and cycle management into an automated growth engine. This specification details:
1. **Dynamic Reorder Cycle Engine (`PIP-05`, `PIP-06`):**
   - Automatically computes actual reorder cycles (in days) per salon × product group from delivery history (when $\ge 2$ delivery dates exist).
   - Generates due dates (`last_order_on + cycle_days`), due thresholds (`due_date - 3 days`), overdue flags (`due_date`), and at-risk escalation (`due_date + 50% of cycle`).
2. **Area Route Schedules (`PIP-04`):**
   - Enables the office to assign territory areas to specific weekdays (Monday=1 through Saturday=6, Karachi 6-day work week).
3. **Automated Daily Route Generation (`MAP-08`, `PIP-04`, `PIP-08`):**
   - Generates an optimized, prioritized stop list for any rep and day combining:
     - Urgent at-risk salons (retention priority 100).
     - Salons with overdue payment installments (collection priority 85).
     - Salons due for product group reorders (reorder priority 75).
     - Active salons scheduled for today's weekday in their area (schedule priority 50).
     - Unvisited prospects in mapped blocks (acquisition priority 35).
   - Sequences stops by geographic proximity (TSP / Nearest-Neighbor heuristic) to minimize travel time on motorbike.
   - Accessible via 1-click preview and auto-generation for Office (Owner/Manager) and Field Reps.
4. **Simple, Human-Friendly Plain Language UI:**
   - Designed for local salon owners and field reps with straightforward phrasing in Urdu-English ("Today's Visit List", "Auto-Build Route", "Due for Reorder", "Urgent Care").

---

## 2. Architecture & Data Model

### 2.1 Table: `public.area_route_day`

```sql
create table public.area_route_day (
  area_id    uuid not null references public.area (id) on delete cascade,
  weekday    integer not null check (weekday between 1 and 6), -- 1=Monday .. 6=Saturday
  set_by     uuid not null references public.user_profile (id),
  set_at     timestamptz not null default now(),
  primary key (area_id, weekday)
);
```

- Append/replace guarded with RLS and audit triggers.
- Office (Owner/Manager at AAL2) sets weekdays for areas via `app.office_set_area_route_days`.

### 2.2 Repeat Cycle Engine Enhancements

`public.cycle_estimate` holds:
- `salon_id`, `product_group_id`, `last_order_on`, `cycle_days`, `basis`, `basis_orders`, `set_by`, `set_at`.
- When orders are delivered via `app.finalise_delivery`, `cycle_estimate` updates:
  - If $\ge 2$ distinct delivery dates exist for `(salon_id, product_group_id)`:
    $$\text{cycle\_days} = \text{round}\left(\frac{\max(\text{delivery\_date}) - \min(\text{delivery\_date})}{\text{count}(\text{delivery\_date}) - 1}\right)$$
    Bounded between 1 and 365 days.
  - If 1 delivery exists: `basis_orders = 1`, `cycle_days = null` (falls back to `product_group.default_cycle_days`).
- RPC `app.recalculate_cycle_estimates(p_salon_id uuid default null)`: Allows office to recalculate cycles across historical deliveries.

### 2.3 Automated Route Generator RPCs

1. `app.preview_daily_route(p_rep_id uuid, p_day date, p_max_stops integer default 20)`
   - Computes ranked candidates for `p_rep_id` on `p_day`.
   - Returns table:
     `(seq integer, salon_id uuid, salon_name text, area_name text, stage public.salon_stage, reason public.route_stop_reason, priority_score integer, lat numeric, lng numeric, next_due_on date, overdue_amount_paisa bigint)`
2. `app.auto_generate_daily_route(p_rep_id uuid, p_day date, p_max_stops integer default 20)`
   - Takes the ranked and geographically sequenced candidate stops.
   - Creates or updates `public.route` (with `generated_by = 'system'`) and populates `public.route_stop`.
   - Returns the created `public.route`.

---

## 3. Security & Integrity Controls

- **Role & AAL2 Gates:**
  - Office calls require `app.assert_office()` (Manager or Owner at AAL2).
  - Rep auto-generation requires `app.assert_actor_ready()`, `user_role() = 'rep'`, active rep day, and `p_day = app.karachi_today()`.
- **Default Revoke:**
  - `revoke execute on function ... from public, anon, authenticated, service_role;`
  - `grant execute on function ... to authenticated;`
- **Territory Invariant:**
  - Stops are strictly limited to salons in the rep's active assigned territories (`app.rep_holds_salon`).
- **Append-only & Audit:**
  - Triggers on `area_route_day`, `route`, `route_stop`, and `cycle_estimate` maintain SHA-256 hash chains.

---

## 4. UI Specification

- **Field Rep Route (`/app/route`):**
  - "Today's Visit Plan"
  - "Auto-Fill Route" button to populate today's optimal visit stops from due reorders, collections, and area schedules.
  - Clear stop tags: "Reorder Due", "Payment Collection", "Urgent Check", "Area Plan", "New Shop".
- **Office Route & Area Schedule Manager (`/office/routes`):**
  - "Auto-Generate Route" for any active rep on any date.
  - "Area Day Planner" to assign Mon-Sat visiting days to Karachi areas.
  - Reorder Due and Cycle Insights tables.
