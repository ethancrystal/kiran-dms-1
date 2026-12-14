# Design Specification: Gate 2 Growth Engine Metrics Validation & Telemetry Engine

**Date:** 2026-11-29  
**Status:** Approved by Owner (Option 3: Hybrid Live Evaluation RPC + Append-Only Gate Sign-off Log)  
**Authors:** Antigravity AI & MJ (Moiz Jamil)  
**Scope:** Phase 2 Gate Exit Telemetry & Verification (P2-01..P2-10, FLD-01..FLD-05, CTL-10, CTL-14, Gate 2)

---

## 1. Executive Summary & Business Goals

The **Gate 2 Growth Engine** represents the operational milestone where Kiran DMS transitions from pilot field operations into an automated, multi-rep growth machine in Karachi. To ensure institutional rigor and prevent premature scaling, the exit criteria must be evaluated by a tamper-evident, server-authoritative telemetry engine rather than manual assertions.

### The 5 Authoritative Gate 2 Exit Criteria
1. **$\ge 3$ Active Field Reps:** Verified active profiles assigned to distinct, non-overlapping territories with live daily route execution and GPS/visit tracking.
2. **System-Generated Route Cycles:** Active automated daily route generation with priority scoring and order replenishment cycle triggers.
3. **Reorder Follow-Through Rate $\ge 85\%$:** Window-based conversion ($N_{\text{ordered}} / N_{\text{due}} \ge 0.85$) measured within a 7-day grace window across all category replenishment triggers.
4. **Improving Receivables Aging Curve:** Rolling 4-week overdue ratio ($\text{Debt}_{>30\text{d}} / \text{Total Outstanding} \le 15\%$) exhibiting a non-increasing slope across active salons.
5. **Consecutive Daily Anomaly Digest Reviews:** $\ge 20$ consecutive working days of logged Owner anomaly digest reviews acknowledged with AAL2 multi-factor authentication.

---

## 2. Architecture & Data Model

```mermaid
flowchart TD
    subgraph Client ["Frontend Surfaces (apps/web)"]
        UI["/office/audit/gate-2<br/>(Live Telemetry & Sign-off)"]
        DigestUI["/office/statements<br/>(Daily Anomaly Digest)"]
    end

    subgraph RPC ["Application API Layer (app schema)"]
        EvalRPC["app.office_evaluate_gate2_metrics()<br/>(Live SQL Aggregation)"]
        AckRPC["app.owner_acknowledge_digest()<br/>(AAL2 Owner Gated)"]
        SignoffRPC["app.owner_signoff_gate2()<br/>(AAL2 Owner Gated)"]
    end

    subgraph Data ["Database Layer (PostgreSQL)"]
        DigestLog["control.digest_review_log<br/>(Append-Only, Hash-Chained)"]
        GateLog["control.gate_signoff_log<br/>(Append-Only, Hash-Chained)"]
        BusinessData["public.order, invoice, salon_statement,<br/>rep_route_day, user_profile"]
    end

    UI --> EvalRPC
    UI --> SignoffRPC
    DigestUI --> AckRPC
    EvalRPC --> BusinessData
    EvalRPC --> DigestLog
    AckRPC --> DigestLog
    SignoffRPC --> EvalRPC
    SignoffRPC --> GateLog
```

### 2.1 Database Tables (`control` Schema)

#### `control.digest_review_log`
Records immutable, AAL2-verified Owner daily anomaly digest reviews.
- `id` (`uuid`, Primary Key, default `gen_random_uuid()`)
- `review_date` (`date`, Unique, NOT NULL) — Date of the operational day reviewed.
- `reviewer_id` (`uuid`, NOT NULL, FK to `auth.users`) — Owner user ID.
- `findings_count` (`integer`, NOT NULL, `>= 0`) — Total anomalies flagged on this date.
- `anomaly_summary` (`jsonb`, NOT NULL) — Categorized summary of anomalies (disputes, overdue credit, cash variances).
- `acknowledged_at` (`timestamptz`, NOT NULL, default `clock_timestamp()`)
- `prev_hash` (`text`) — SHA-256 of the prior log entry.
- `hash` (`text`, NOT NULL) — SHA-256 hash chaining `id || review_date || findings_count || acknowledged_at || prev_hash`.

**Security & Invariants:**
- `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`.
- Append-only mutation trigger: `control.forbid_mutation()` on `UPDATE` or `DELETE`.
- Hash chain trigger: `control.audit_row()` on `INSERT`.

#### `control.gate_signoff_log`
Records formal Gate transition evaluations and Owner sign-off decisions.
- `id` (`uuid`, Primary Key, default `gen_random_uuid()`)
- `gate_code` (`text`, NOT NULL, `CHECK (gate_code IN ('GATE_1', 'GATE_2', 'GATE_3'))`)
- `evaluated_at` (`timestamptz`, NOT NULL, default `clock_timestamp()`)
- `signed_by` (`uuid`, NOT NULL, FK to `auth.users`) — Owner user ID.
- `criteria_results` (`jsonb`, NOT NULL) — Complete snapshot of the 5 criteria metrics at sign-off time.
- `passed` (`boolean`, NOT NULL) — True if all 5 exit criteria met required thresholds.
- `notes` (`text`, NOT NULL) — Owner commentary and audit remarks.
- `prev_hash` (`text`)
- `hash` (`text`, NOT NULL)

**Security & Invariants:**
- `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`.
- Append-only mutation trigger: `control.forbid_mutation()` on `UPDATE` or `DELETE`.

---

## 3. Telemetry Aggregation & Evaluation Formulas

### 3.1 Active Field Reps ($\ge 3$)
- **Query:** Count distinct `user_profile` rows where `role = 'rep'`, `is_active = true`, and assigned to at least one active salon in `salon.assigned_rep_id`.
- **Target:** $\ge 3$.

### 3.2 System-Generated Route Cycles
- **Query:** Verify existence of `rep_route_day` records generated via `app.auto_generate_daily_route` within the last 7 calendar days with priority scores calculated.
- **Target:** Active routes generated for all active reps across rolling 7 days.

### 3.3 Reorder Follow-Through Rate ($\ge 85\%$)
- **Formula:**
  $$\text{Follow-Through Rate} = \frac{N_{\text{ordered}}}{N_{\text{due}}}$$
  Where:
  - $N_{\text{due}}$ is the count of salons whose estimated consumption cycle for a stocked SKU category elapsed $\ge 14$ days ago.
  - $N_{\text{ordered}}$ is the count of those salons that placed a confirmed order within the 7-day grace window following the due trigger.
- **Target:** $\ge 85.0\%$.

### 3.4 Receivables Aging Curve ($\le 15\%$ Overdue with Non-Increasing Slope)
- **Formula:**
  For each week $w \in \{w_{-3}, w_{-2}, w_{-1}, w_0\}$:
  $$\text{Overdue Ratio}_w = \frac{\sum \text{Overdue Balance}_{>30\text{d Paisa}}}{\sum \text{Total Outstanding Paisa}}$$
  $$\text{Slope} = \text{Overdue Ratio}_{w_0} - \text{Overdue Ratio}_{w_{-3}}$$
- **Target:** $\text{Overdue Ratio}_{w_0} \le 15.0\%$ and $\text{Slope} \le 0.0$ (improving/stable overdue curve).

### 3.5 Daily Anomaly Digest Review Streak ($\ge 20$ Days)
- **Query:** Calculate the longest consecutive sequence of working days (excluding Sundays) in `control.digest_review_log` leading up to the evaluation date.
- **Target:** $\ge 20$ consecutive working days.

---

## 4. API & RPC Contracts

### 4.1 `app.owner_acknowledge_digest(p_review_date date, p_findings_count int, p_summary jsonb)`
- **Caller Barrier:** Owner role only + `app.require_aal2()`.
- **Action:** Inserts into `control.digest_review_log`, calculates hash chain, records audit event.
- **Returns:** `{ success: boolean, review_id: uuid, acknowledged_at: timestamptz }`.

### 4.2 `app.office_evaluate_gate2_metrics(p_as_of_date date default current_date)`
- **Caller Barrier:** Office/Owner roles (`app.is_office_or_owner()`).
- **Action:** Computes live aggregations across all 5 criteria against the database state as of `p_as_of_date`.
- **Returns:**
  ```json
  {
    "passed": false,
    "as_of_date": "2026-11-29",
    "summary": "4 of 5 criteria met",
    "criteria": {
      "active_reps": { "count": 3, "target": 3, "passed": true, "details": "3 active reps with territory assignments" },
      "route_cycles": { "active": true, "routes_7d_count": 18, "passed": true, "details": "System routes active for all reps" },
      "reorder_followthrough": { "rate": 0.882, "target": 0.850, "salons_due": 34, "salons_ordered": 30, "passed": true, "details": "88.2% conversion within 7-day window" },
      "receivables_aging": { "rolling_weeks": [0.18, 0.16, 0.14, 0.12], "current_ratio": 0.12, "target_ratio": 0.15, "slope": -0.06, "passed": true, "details": "12.0% overdue ratio, slope improving" },
      "daily_digest": { "consecutive_reviewed_days": 21, "target_days": 20, "passed": true, "details": "21 consecutive working days acknowledged" }
    }
  }
  ```

### 4.3 `app.owner_signoff_gate2(p_notes text)`
- **Caller Barrier:** Owner role only + `app.require_aal2()`.
- **Action:** Calls `app.office_evaluate_gate2_metrics()`, checks `passed`, records snapshot into `control.gate_signoff_log`, generates audit log entry.
- **Returns:** `{ success: boolean, signoff_id: uuid, passed: boolean, evaluated_at: timestamptz }`.

---

## 5. Frontend Management Surface

- **Location:** `apps/web/app/office/(shell)/audit/gate-2/page.tsx`
- **Navigation:** Under Office Shell -> Administration -> "Gate 2 Telemetry & Sign-off".
- **Components:**
  1. **Executive Gate Status Banner:** Highlights Overall Readiness (Passed / Blocked) with countdown/streak counters.
  2. **5 Criteria KPI Cards:** Interactive cards showing real-time values, target benchmarks, and dynamic pass/fail badges.
  3. **Aging Trend Chart & Table:** Rolling 4-week overdue curve breakdown in integer paisa / PKR.
  4. **Digest Review Calendar / Streak Widget:** Visual calendar marking acknowledged daily digests and active streak length.
  5. **Owner AAL2 Sign-off Modal:** Interactive modal allowing the Owner to input governance notes, verify MFA assurance level, and execute immutable sign-off.

---

## 6. Verification & Automated Test Strategy

- **Test Suite:** `supabase/tests/gate2-metrics-evaluation.test.ts`
- **Coverage:**
  - **TC-01:** Immutability & Hash Chain integrity of `control.digest_review_log` and `control.gate_signoff_log`.
  - **TC-02:** AAL2 MFA Owner barriers on acknowledgment and sign-off RPCs.
  - **TC-03:** Accurate calculation of Reorder Follow-Through ($N_{\text{ordered}} / N_{\text{due}}$) and Receivables Aging Slope.
  - **TC-04:** Daily digest streak calculation (respecting working days and gaps).
  - **TC-05:** Gate 2 Evaluation RPC returning exact schema and pass/fail states.
  - **TC-06:** End-to-end Gate 2 Sign-off execution, audit event generation, and log verification.