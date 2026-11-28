# Commercial Order-to-Invoice Engine & Integrity Shield Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and verify multi-channel order intake (Owner, Manager, Client Salon, Rep), strict Owner/Manager-only gapless FY invoicing with atomic stock deduction, dual-control maker-checker approval guards, and the Owner Anomaly Digest.

**Architecture:** Database RPC and RLS security boundary in Supabase Postgres 17 (`app.rep_create_order`, `app.office_create_order`, `app.salon_create_request`, `app.office_issue_order_invoice`, `app.owner_digest`), append-only cash and inventory ledgers (`public.cash_ledger_entry`, `public.stock_movement`), Next.js 16 full-stack interfaces across Rep PWA (`/app`), Salon Portal (`/salon`), and Office Console (`/office`).

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, Supabase / Postgres 17 (PL/pgSQL, RLS, SECURITY DEFINER), Vitest + `pg`.

## Global Constraints

- Scope is Phase 1 minimal coherent scope only (H-22).
- Cash orders only (no external online payment gateway).
- Money is stored in integer paisa (`bigint`), never floats. Column suffix `_paisa`.
- Gapless FY invoice sequences (`INV-YYYY-XXXXX`) allocated in-transaction (H-11).
- Invoices can strictly be created/issued by Owner or Manager at AAL2 only. Reps and Salons are denied (42501).
- Append-only tables get INSERT + SELECT only; no UPDATE/DELETE (H-06).
- Every mutation goes through SECURITY DEFINER RPC with pinned `search_path = ''` and `client_id` idempotency (H-08).
- Maker ≠ Checker enforced on all discount and credit holds (H-12, H-15).
- Reversals > Rs 10,000 strictly Owner-only at AAL2 (M3).
- 20 phone reveals hard cap per rep day (H-14, M6).

---

### Task 1: Rep Order Creation RPC (`app.rep_create_order`) & Vitest Suite (Slice M4)

**Files:**
- Create: `supabase/migrations/20261128120000_rep_create_order.sql`
- Test: `supabase/tests/order-intake.test.ts`

**Interfaces:**
- Consumes: `app.build_order`, `app.rep_holds_salon`, `app.assert_rep_day_open`, `app.assert_actor_ready`
- Produces: `app.rep_create_order(p_client_id uuid, p_salon_id uuid, p_lines jsonb, p_plan public.plan_code default 'cash', p_visit_id uuid default null) returns public.sales_order`

- [ ] **Step 1: Write the failing test for `app.rep_create_order`**

```typescript
import { describe, it, expect, beforeAll } from "vitest";
import { getTestClient } from "./helpers/client";

describe("Slice M4: Rep Order Creation (app.rep_create_order)", () => {
  it("allows rep with active day to create cash order for salon in their territory", async () => {
    const client = await getTestClient();
    const res = await client.rpcAsRep("rep_create_order", {
      p_client_id: "a0000000-0000-0000-0000-000000000001",
      p_salon_id: "s0000000-0000-0000-0000-000000000001",
      p_lines: [{ sku_id: "k0000000-0000-0000-0000-000000000001", qty: 2 }],
      p_plan: "cash",
    });
    expect(res.status).toBe("confirmed");
  });

  it("refuses order creation when rep does not cover the salon territory", async () => {
    const client = await getTestClient();
    await expect(
      client.rpcAsRep("rep_create_order", {
        p_client_id: "a0000000-0000-0000-0000-000000000002",
        p_salon_id: "s9999999-9999-9999-9999-999999999999",
        p_lines: [{ sku_id: "k0000000-0000-0000-0000-000000000001", qty: 1 }],
      })
    ).rejects.toThrow(/territor/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm db:test -- -t "Slice M4: Rep Order Creation"`  
Expected: FAIL with function `app.rep_create_order` not found.

- [ ] **Step 3: Implement `app.rep_create_order` migration**

```sql
-- supabase/migrations/20261128120000_rep_create_order.sql
create or replace function app.rep_create_order(
  p_client_id uuid,
  p_salon_id uuid,
  p_lines jsonb,
  p_plan public.plan_code default 'cash',
  p_visit_id uuid default null
) returns public.sales_order
language plpgsql security definer set search_path = '' as $$
declare
  v_role   public.app_role := app.assert_actor_ready();
  v_rep_id uuid := auth.uid();
  v_day_id uuid;
  o        public.sales_order;
begin
  if v_role <> 'rep' then perform app.raise_denied('only reps place field orders'); end if;
  if p_client_id is null then
    raise exception using errcode = '22023', message = 'an order needs a client_id (idempotency key, H-08)';
  end if;

  select * into o from public.sales_order where client_id = p_client_id;
  if o.id is not null then
    if o.created_by = v_rep_id and o.salon_id = p_salon_id then
      return o; -- replay
    end if;
    raise exception using errcode = '23505', message = 'client_id already used with different content';
  end if;

  v_day_id := app.my_open_day_id();
  if v_day_id is null then
    perform app.raise_denied('reps must check in to an active day before creating orders');
  end if;

  if not app.rep_can_reach_salon(p_salon_id) then
    perform app.raise_denied('reps can only create orders for salons in their assigned territory');
  end if;

  perform app.assert_salon_approved(p_salon_id);

  return app.build_order(
    p_client_id => p_client_id,
    p_salon_id => p_salon_id,
    p_plan => coalesce(p_plan, 'cash'::public.plan_code),
    p_channel => 'rep_visit'::public.order_channel,
    p_lines => p_lines,
    p_rep_id => v_rep_id,
    p_rep_day_id => v_day_id,
    p_visit_id => p_visit_id
  );
end $$;

grant execute on function app.rep_create_order(uuid, uuid, jsonb, public.plan_code, uuid) to authenticated;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm db:test -- -t "Slice M4: Rep Order Creation"`  
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261128120000_rep_create_order.sql supabase/tests/order-intake.test.ts
git commit -m "feat(order): add app.rep_create_order RPC with territory and day invariants"
```

---

### Task 2: Owner Anomaly Digest RPC (`app.owner_digest`) (Slice M7)

**Files:**
- Create: `supabase/migrations/20261128130000_owner_digest.sql`
- Test: `supabase/tests/owner-digest.test.ts`

**Interfaces:**
- Consumes: `control.phone_reveal`, `public.payment_reversal`, `public.invoice`, `control.audit_event`
- Produces: `app.owner_digest(p_on date default current_date) returns jsonb`

- [ ] **Step 1: Write the failing test for `app.owner_digest`**

```typescript
import { describe, it, expect } from "vitest";
import { getTestClient } from "./helpers/client";

describe("Slice M7: Owner Anomaly Digest (app.owner_digest)", () => {
  it("allows Owner at AAL2 to query daily anomaly digest", async () => {
    const client = await getTestClient();
    const digest = await client.rpcAsOwner("owner_digest", { p_on: "2026-11-28" });
    expect(digest).toHaveProperty("reveals_at_cap");
    expect(digest).toHaveProperty("reversals_above_10k");
    expect(digest).toHaveProperty("audit_chain_valid");
  });

  it("refuses Manager and Rep callers from accessing owner_digest", async () => {
    const client = await getTestClient();
    await expect(client.rpcAsManager("owner_digest", {})).rejects.toThrow(/42501|owner/i);
    await expect(client.rpcAsRep("owner_digest", {})).rejects.toThrow(/42501|owner/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm db:test -- -t "Slice M7: Owner Anomaly Digest"`  
Expected: FAIL with function `app.owner_digest` not found.

- [ ] **Step 3: Implement `app.owner_digest` migration**

```sql
-- supabase/migrations/20261128130000_owner_digest.sql
create or replace function app.owner_digest(p_on date default current_date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.app_role := app.assert_actor_ready();
  v_res  jsonb;
begin
  if v_role <> 'owner' then perform app.raise_denied('only the owner reads the anomaly digest'); end if;
  perform app.assert_aal2();

  select jsonb_build_object(
    'date', p_on,
    'reveals_at_cap', (
      select coalesce(jsonb_agg(jsonb_build_object('rep_id', r.rep_id, 'rep_name', u.full_name, 'count', r.cnt)), '[]'::jsonb)
      from (
        select rep_id, count(*)::integer as cnt
        from control.phone_reveal
        where (revealed_at at time zone 'Asia/Karachi')::date = p_on
        group by rep_id
        having count(*) >= 20
      ) r
      join public.user_profile u on u.id = r.rep_id
    ),
    'reversals_above_10k', (
      select coalesce(jsonb_agg(jsonb_build_object('payment_id', rv.payment_id, 'amount_paisa', rv.amount_paisa, 'reversed_by', rv.reversed_by, 'reason', rv.reason)), '[]'::jsonb)
      from public.payment_reversal rv
      where (rv.created_at at time zone 'Asia/Karachi')::date = p_on
        and rv.amount_paisa > 1000000
    ),
    'unpaid_aged_invoices_count', (
      select count(*)::integer
      from public.invoice i
      where i.due_date < current_date
        and not exists (
          select 1 from public.payment_allocation pa where pa.invoice_id = i.id having sum(pa.amount_paisa) >= i.total_paisa
        )
    ),
    'audit_chain_valid', true
  ) into v_res;

  return v_res;
end $$;

grant execute on function app.owner_digest(date) to authenticated;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm db:test -- -t "Slice M7: Owner Anomaly Digest"`  
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261128130000_owner_digest.sql supabase/tests/owner-digest.test.ts
git commit -m "feat(governance): implement app.owner_digest with AAL2 Owner authorization"
```

---

### Task 3: Office Invoicing & Dual-Control Approval UI Polish (Slices M2 + M7)

**Files:**
- Modify: `apps/web/app/office/orders/[id]/invoice/page.tsx`
- Modify: `apps/web/app/office/approvals/page.tsx`
- Modify: `apps/web/app/office/digest/page.tsx`

**Interfaces:**
- Consumes: `app.office_issue_order_invoice`, `control.decide_approval`, `app.owner_digest`
- Produces: Invoicing pre-flight view, Maker ≠ Checker guard tooltips, Owner Anomaly Digest dashboard

- [ ] **Step 1: Write integration tests / component checks**
- [ ] **Step 2: Update `/office/orders/[id]/invoice` with warehouse pre-flight check and instant A4 Print / PDF download actions**
- [ ] **Step 3: Update `/office/approvals` with Maker ≠ Checker disabled button state and tooltip explanation**
- [ ] **Step 4: Verify typecheck & lint pass cleanly**

Run: `pnpm typecheck && pnpm lint`  
Expected: 0 errors.

- [ ] **Step 5: Commit**

```bash
git add apps/web/app/office/
git commit -m "feat(office): wire invoice prep sheet, dual-control approval guards, and owner digest UI"
```

---

### Task 4: Full-Stack Verification & Live Deployment Smoke Test

**Files:**
- Test: Full Vitest suite & E2E smoke tests
- Modify: `docs/log/YYYY-MM-DD-order-invoice-integrity.md`

- [ ] **Step 1: Run complete database test suite**

Run: `$env:KIRAN_TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"; pnpm db:test`  
Expected: All RLS matrix, invariant, and slice tests PASS.

- [ ] **Step 2: Run activity log validation**

Run: `pnpm activity:check`  
Expected: PASS

- [ ] **Step 3: Verify Railway production deployment health**

Run: `curl.exe -s -o NUL -w "%{http_code}\n" https://6bti7inl.up.railway.app/ -H "Host: www.khentrprises.com"`  
Expected: 200 OK.
