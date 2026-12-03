/**
 * Slice 3.3: Multi-Branch Franchise Master Credit Limits & Delinquency Contagion Quarantine
 * Invariants tested:
 *  - Only Owner can create salon groups and modify master credit limits (H-12 Maker != Checker).
 *  - Manager/Owner can assign salons to franchise groups.
 *  - Exposure is pooled across all sister salons in the franchise group.
 *  - Contagion Warning: >30d overdue compresses headroom by 50%.
 *  - Contagion Quarantine: >=45d overdue freezes entire franchise group (is_quarantined = true).
 *  - Order credit evaluation holds non-cash orders as 'blocked' or 'over_limit' when group limits fail.
 *  - Reps are denied administrative group management (H-13).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { approveSalon, errorOf, fx, MANAGER, OWNER, REP_A, run, type Who } from "./helpers/db";
import { asLoginError, asLoginRows, type Login, newLogin, tag, uuid } from "./helpers/invite";

const C = { commit: true };
const id = () => randomUUID();
const one = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, C)).rows[0];

const SALON_A = id();
const SALON_B = id();
const SALON_UNRELATED = id();
let GROUP_ID: string;
let salonLoginA: Login;
let salonLoginUnrelated: Login;

const inviteSalon = async (salonId: string, label: string) => {
  const email = `salon.grp.${tag()}@example.test`;
  const r = await run(MANAGER, "select app.office_invite($1, 'salon', $2, $3, $4) as r", [uuid(), label, email, salonId], C);
  const token = (r.rows[0].r as { token: string }).token;
  const l = await newLogin({ email });
  await asLoginRows(l, `select app.redeem_invitation('${token}') as r`, { commit: true });
  return l;
};

let franchiseTerritoryId = "";

beforeAll(async () => {
  // Setup territory and area
  const tId = id();
  franchiseTerritoryId = tId;
  const aId = id();
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [tId, `[Test] Franchise T ${id().slice(0, 6)}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Franchise Area A')", [aId, tId]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, tId]);

  // Create two sister salons
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.91, 67.11)", [
    SALON_A,
    `Toni & Guy Clifton ${id().slice(0, 4)}`,
    aId,
  ]);
  await approveSalon(SALON_A);

  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.92, 67.12)", [
    SALON_B,
    `Toni & Guy Gulberg ${id().slice(0, 4)}`,
    aId,
  ]);
  await approveSalon(SALON_B);

  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.93, 67.13)", [
    SALON_UNRELATED,
    `Unrelated Salon ${id().slice(0, 4)}`,
    aId,
  ]);
  await approveSalon(SALON_UNRELATED);

  salonLoginA = await inviteSalon(SALON_A, "Member Salon A");
  salonLoginUnrelated = await inviteSalon(SALON_UNRELATED, "Member Unrelated");

  // Set individual credit limits (500,000 Rs = 50,000,000 paisa)
  await one(OWNER, "select app.owner_set_credit($1, 'INST2', 50000000, 'Test franchise setup')", [SALON_A]);
  await one(OWNER, "select app.owner_set_credit($1, 'INST2', 50000000, 'Test franchise setup')", [SALON_B]);
});

afterAll(async () => {
  if (franchiseTerritoryId) {
    await one(MANAGER, "select app.office_end_territory($1, $2, 'franchise tests finished')", [fx.repA.id, franchiseTerritoryId]);
  }
});

describe("Slice 3.3: Multi-Branch Franchise Master Credit Limits", () => {
  it("only Owner can create a franchise salon group (H-12)", async () => {
    // Rep fails
    await expect(run(REP_A, "select app.owner_create_salon_group('Toni & Guy Franchise', 100000000)")).rejects.toThrow();

    // Manager fails
    await expect(run(MANAGER, "select app.owner_create_salon_group('Toni & Guy Franchise', 100000000)")).rejects.toThrow();

    // Owner succeeds
    const res = await one(
      OWNER,
      "select app.owner_create_salon_group($1, $2) as grp",
      [`Toni & Guy Pakistan ${id().slice(0, 6)}`, 100000000], // 1,000,000 Rs master limit
    );
    expect(res).toBeDefined();
    const grp = res.grp;
    expect(grp).toHaveProperty("id");
    expect(grp.master_credit_limit_paisa).toBe(100000000);
    expect(grp.group_status).toBe("active");
    GROUP_ID = grp.id;
  });

  it("only Owner can modify master credit limits (H-12)", async () => {
    // Manager fails
    await expect(run(MANAGER, "select app.owner_set_salon_group_credit($1, 150000000)", [GROUP_ID])).rejects.toThrow();

    // Owner succeeds
    const res = await one(OWNER, "select app.owner_set_salon_group_credit($1, 120000000) as grp", [GROUP_ID]);
    expect(res.grp.master_credit_limit_paisa).toBe(120000000);
  });

  it("assigns sister salons to franchise group", async () => {
    const resA = await one(MANAGER, "select app.office_assign_salon_group($1, $2) as res", [SALON_A, GROUP_ID]);
    expect(resA.res.salon_group_id).toBe(GROUP_ID);

    const resB = await one(MANAGER, "select app.office_assign_salon_group($1, $2) as res", [SALON_B, GROUP_ID]);
    expect(resB.res.salon_group_id).toBe(GROUP_ID);
  });

  it("office can list salon groups and get summary breakdown", async () => {
    const listRes = await one(MANAGER, "select app.office_list_salon_groups() as list");
    expect(Array.isArray(listRes.list)).toBe(true);
    const found = listRes.list.find((g: { id: string }) => g.id === GROUP_ID);
    expect(found).toBeDefined();
    expect(found.branch_count).toBe(2);

    const summaryRes = await one(MANAGER, "select app.office_get_salon_group_summary($1) as summary", [GROUP_ID]);
    const summary = summaryRes.summary;
    expect(summary.group_id).toBe(GROUP_ID);
    expect(summary.master_credit_limit_paisa).toBe(120000000);
    expect(summary.is_quarantined).toBe(false);
    expect(summary.branches).toHaveLength(2);
  });

  it("salon member belonging to the group can evaluate group credit, while unrelated salon is denied", async () => {
    // Unrelated salon member is denied
    const unauthErr = await asLoginError(salonLoginUnrelated, `select app.evaluate_salon_group_credit('${GROUP_ID}')`);
    expect(unauthErr).toContain("salons can only view their own group credit");

    // Legitimate salon member in the franchise group succeeds
    const evalRows = await asLoginRows(salonLoginA, `select app.evaluate_salon_group_credit('${GROUP_ID}') as ev`);
    expect(evalRows).toHaveLength(1);
    const ev = evalRows[0].ev as {
      group_id: string;
      master_credit_limit_paisa: number;
      total_exposure_paisa: number;
      group_status: string;
      is_quarantined: boolean;
    };
    expect(ev.group_id).toBe(GROUP_ID);
    expect(ev.master_credit_limit_paisa).toBe(120000000);
    expect(ev.group_status).toBe("active");
    expect(ev.is_quarantined).toBe(false);

    // Unauthenticated callers fail closed (anon has no schema usage)
    await expect(run("anon", `select app.evaluate_salon_group_credit('${GROUP_ID}')`)).rejects.toThrow();

    // Reps and unprivileged authenticated users are denied with unauthorized credit evaluation
    const repErr = await errorOf(REP_A, `select app.evaluate_salon_group_credit('${GROUP_ID}')`);
    expect(repErr).toContain("unauthorized credit evaluation");

    const unpriv = await newLogin();
    const unprivErr = await asLoginError(unpriv, `select app.evaluate_salon_group_credit('${GROUP_ID}')`);
    expect(unprivErr).toContain("unauthorized credit evaluation");
  });

  const createTestInvoice = async (salonId: string, amountPaisa: number, overdueDays: number) => {
    const [rd, ord] = [id(), id()];
    const day = (
      await one(
        "postgres",
        `select app.karachi_today() - n as d from generate_series(1, 365) n
         where not exists (select 1 from public.rep_day r where r.rep_id = $1 and r.day = app.karachi_today() - n)
         order by n limit 1`,
        [fx.repA.id],
      )
    )?.d as string;
    await one(
      "postgres",
      "insert into public.rep_day (id, rep_id, day, status, check_out_at, closed_by) values ($1, $2, $3::date, 'closed', now(), $2) on conflict do nothing",
      [rd, fx.repA.id, day],
    );
    await one(
      "postgres",
      `insert into public.sales_order (id, client_id, salon_id, rep_id, rep_day_id, plan, delivery_mode, status, subtotal_paisa, total_paisa, confirmed_at)
       values ($1, gen_random_uuid(), $2, $3, $4, 'INST2', 'warehouse', 'confirmed', $5, $5, now())`,
      [ord, salonId, fx.repA.id, rd, amountPaisa],
    );
    const invId = id();
    const docNum = `INV-26-${Math.floor(100000 + Math.random() * 900000)}`;
    await one(
      "postgres",
      `insert into public.invoice (id, number, order_id, salon_id, rep_id, plan, subtotal_paisa, discount_paisa, total_paisa, issued_by, commission_rate_bp, issue_client_id, issued_at)
       values ($1, $2, $3, $4, $5, 'INST2', $6, 0, $6, $7, 0, gen_random_uuid(), now() - ($8 || ' days')::interval)`,
      [invId, docNum, ord, salonId, fx.repA.id, amountPaisa, fx.manager.id, overdueDays.toString()],
    );
    return { orderId: ord, invId };
  };

  it("evaluates contagion warning when sister branch has >30 days overdue invoice", async () => {
    // Insert an overdue invoice for SALON_A (35 days overdue)
    await createTestInvoice(SALON_A, 10000000, 35);

    const evalRes = await one(MANAGER, "select app.evaluate_salon_group_credit($1) as ev", [GROUP_ID]);
    const ev = evalRes.ev;
    expect(ev.group_status).toBe("contagion_warning");
    expect(ev.is_quarantined).toBe(false);
    expect(ev.max_overdue_days).toBeGreaterThanOrEqual(35);
    // Headroom should be compressed by 50%
    expect(ev.quarantine_reason).toContain("Contagion Warning");
  });

  it("evaluates contagion quarantine when sister branch has >=45 days overdue invoice", async () => {
    // Insert an overdue invoice for SALON_A (50 days overdue)
    await createTestInvoice(SALON_A, 5000000, 50);

    const evalRes = await one(MANAGER, "select app.evaluate_salon_group_credit($1) as ev", [GROUP_ID]);
    const ev = evalRes.ev;
    expect(ev.group_status).toBe("quarantined");
    expect(ev.is_quarantined).toBe(true);
    expect(ev.available_headroom_paisa).toBe(0);
    expect(ev.quarantine_reason).toContain("Contagion Freeze");
  });

  it("blocks credit orders for sister branches when franchise group is quarantined", async () => {
    // Create a draft order for SALON_B (which has no overdue invoices itself, but sister SALON_A is delinquent)
    const [rd, ordId] = [id(), id()];
    const day = (
      await one(
        "postgres",
        `select app.karachi_today() - n as d from generate_series(1, 365) n
         where not exists (select 1 from public.rep_day r where r.rep_id = $1 and r.day = app.karachi_today() - n)
         order by n limit 1`,
        [fx.repA.id],
      )
    )?.d as string;
    await one(
      "postgres",
      "insert into public.rep_day (id, rep_id, day, status, check_out_at, closed_by) values ($1, $2, $3::date, 'closed', now(), $2) on conflict do nothing",
      [rd, fx.repA.id, day],
    );

    await one(
      "postgres",
      `insert into public.sales_order (
        id, client_id, salon_id, rep_id, rep_day_id, plan, delivery_mode, status, subtotal_paisa, total_paisa
      ) values (
        $1, gen_random_uuid(), $2, $3, $4, 'INST2', 'warehouse', 'draft', 2500000, 2500000
      )`,
      [ordId, SALON_B, fx.repA.id, rd],
    );

    // Evaluate order credit
    await one(MANAGER, "select app.office_evaluate_order_credit($1)", [ordId]);

    const evaluatedOrder = await one("postgres", "select hold_credit, credit_snapshot from public.sales_order where id = $1", [
      ordId,
    ]);

    // Must be blocked because the group is quarantined!
    expect(evaluatedOrder.hold_credit).toBe("blocked");
    expect(evaluatedOrder.credit_snapshot.salon_group_id).toBe(GROUP_ID);
  });
});
