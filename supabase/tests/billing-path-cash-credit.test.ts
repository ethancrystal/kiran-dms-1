/**
 * P1-48. Cash stays the default, credit is the owner's grant, and a handed-over manifest
 * reads as in transit on the salon order without changing sales_order.status.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { fx, MANAGER, OWNER, run, sqlstate } from "./helpers/db";
import { asLoginCode, asLoginRows, type Login, newLogin, quote, tag, uuid } from "./helpers/invite";
import { signOrderSql } from "./helpers/submit-approve";

const C = { commit: true };
const DENIED = "42501";

const TERRITORY = uuid();
const AREA = uuid();
const SALON_A = uuid();
const SALON_B = uuid();
const SALON_C = uuid();
const GROUP = uuid();
const PRODUCT = uuid();
const SKU = uuid();
const WAREHOUSE = uuid();
const PRICE = 150_000;

let salonA: Login;
let salonB: Login;

beforeAll(async () => {
  await run(MANAGER, "select app.office_upsert_territory($1, $2)", [TERRITORY, `[Test] Billing ${tag()}`], C);
  await run(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Billing area')", [AREA, TERRITORY], C);
  for (const [salonId, name] of [
    [SALON_A, "Transit"],
    [SALON_B, "Other"],
    [SALON_C, "Credit"],
  ] as const) {
    await run(
      MANAGER,
      "select app.create_salon($1, $2, 'ladies_parlor', $3, 'manual')",
      [salonId, `[Test] ${name} ${tag()}`, AREA],
      C,
    );
  }
  await run(MANAGER, "select app.office_upsert_product_group($1, $2, 25)", [GROUP, `[Test] Billing group ${tag()}`], C);
  await run(MANAGER, "select app.office_upsert_product($1, $2, '[Dummy] Brand', '[Dummy] Line')", [PRODUCT, GROUP], C);
  await run(
    MANAGER,
    "select app.office_upsert_sku($1, $2, $3, '100ml', 'ml', 100)",
    [SKU, PRODUCT, `T-BILL-${tag().toUpperCase()}`],
    C,
  );
  await run(OWNER, "select app.owner_set_sku_price($1, $2, 'billing path list price')", [SKU, PRICE], C);
  await run(MANAGER, "select app.office_create_location($1, 'warehouse', '[Test] Billing warehouse')", [WAREHOUSE], C);
  await run(
    "postgres",
    `insert into public.stock_movement (client_id, sku_id, qty, to_location_id, kind, actor_id)
     values (gen_random_uuid(), $1, 20, $2, 'receipt', $3)`,
    [SKU, WAREHOUSE, fx.manager.id],
    C,
  );

  const emailA = `salon.${tag()}@example.test`;
  const emailB = `salon.${tag()}@example.test`;
  const invitedA = await run(
    MANAGER,
    "select app.office_invite($1, 'salon', $2, $3, $4) as r",
    [uuid(), "Billing salon A", emailA, SALON_A],
    C,
  );
  const invitedB = await run(
    MANAGER,
    "select app.office_invite($1, 'salon', $2, $3, $4) as r",
    [uuid(), "Billing salon B", emailB, SALON_B],
    C,
  );
  salonA = await newLogin({ email: emailA });
  salonB = await newLogin({ email: emailB });
  const tokenA = (invitedA.rows[0].r as { token: string }).token;
  const tokenB = (invitedB.rows[0].r as { token: string }).token;
  await asLoginRows(salonA, `select app.redeem_invitation(${quote(tokenA)});`, C);
  await asLoginRows(salonB, `select app.redeem_invitation(${quote(tokenB)});`, C);
});

describe("handover reads as in transit without invoicing the order first", () => {
  it("keeps the order confirmed, shows in transit only to that salon, then clears the flag on delivery", async () => {
    const created = await run<{ id: string; status: string; delivery_mode: string }>(
      MANAGER,
      `select id, status::text, delivery_mode::text
         from app.office_create_order($1, $2, 'CASH', $3::jsonb, null)`,
      [uuid(), SALON_A, JSON.stringify([{ sku_id: SKU, qty: 1 }])],
      C,
    );
    const orderId = created.rows[0].id;
    expect(created.rows[0].status).toBe("confirmed");
    expect(created.rows[0].delivery_mode).toBe("warehouse");

    const before = await asLoginRows(
      salonA,
      `select status::text, in_transit from app.salon_my_orders() where order_id = ${quote(orderId)};`,
    );
    expect(before).toEqual([{ status: "confirmed", in_transit: false }]);

    const made = await run<{ m: { id: string } }>(
      MANAGER,
      "select app.office_create_dispatch_manifest('OWN_VAN', $1::uuid[]) as m",
      [[orderId]],
      C,
    );
    const manifestId = made.rows[0].m.id;
    await run(MANAGER, "select app.office_seal_dispatch_manifest($1)", [manifestId], C);
    const handed = await run<{ status: string }>(
      MANAGER,
      "select app.office_handover_dispatch_manifest($1) ->> 'status' as status",
      [manifestId],
      C,
    );
    expect(handed.rows[0].status).toBe("in_transit");

    const orderRow = await run<{ status: string }>("postgres", "select status::text from public.sales_order where id = $1", [
      orderId,
    ]);
    expect(orderRow.rows[0].status).toBe("confirmed");

    const during = await asLoginRows(
      salonA,
      `select status::text, in_transit from app.salon_my_orders() where order_id = ${quote(orderId)};`,
    );
    expect(during).toEqual([{ status: "confirmed", in_transit: true }]);
    const other = await asLoginRows(salonB, `select order_id from app.salon_my_orders() where order_id = ${quote(orderId)};`);
    expect(other).toEqual([]);

    const deliverKey = uuid();
    await run(MANAGER, signOrderSql(deliverKey, quote(orderId)), [], C);
    await run(MANAGER, "select (app.office_deliver($1, $2, $3, 'Ayesha Khan')).number", [deliverKey, orderId, WAREHOUSE], C);
    const after = await asLoginRows(
      salonA,
      `select status::text, in_transit from app.salon_my_orders() where order_id = ${quote(orderId)};`,
    );
    expect(after).toEqual([{ status: "delivered", in_transit: false }]);
  });
});

describe("credit is the owner's grant and cash is the default", () => {
  it("holds an installment order until the owner allows that plan, and a raise does not change the plan", async () => {
    expect(await sqlstate(MANAGER, "select app.owner_set_credit($1, 'INST2', 100000, 'manager tries')", [SALON_C])).toBe(DENIED);
    expect(await asLoginCode(salonB, `select app.owner_set_credit(${quote(SALON_B)}, 'INST2', 100000, 'salon tries');`)).toBe(
      DENIED,
    );

    const held = await run<{ status: string; plan: string; hc: string | null }>(
      MANAGER,
      `select status::text, plan::text, hold_credit::text as hc
         from app.office_create_order($1, $2, 'INST2', $3::jsonb, null)`,
      [uuid(), SALON_B, JSON.stringify([{ sku_id: SKU, qty: 1 }])],
      C,
    );
    expect(held.rows[0]).toMatchObject({ status: "draft", plan: "INST2", hc: "plan_not_allowed" });

    await run(OWNER, "select app.owner_set_credit($1, 'CASH', 100000, 'cash with a limit')", [SALON_C], C);
    const raised = await run<{ p: string; lim: number }>(
      MANAGER,
      "select plan_eligibility::text as p, credit_limit_paisa::int as lim from app.office_raise_limit($1, 150000, 'inside the cap')",
      [SALON_C],
      C,
    );
    expect(raised.rows[0]).toEqual({ p: "CASH", lim: 150000 });

    await run(OWNER, "select app.owner_set_credit($1, 'INST2', 5000000, 'owner allows two installments')", [SALON_C], C);
    const credited = await run<{ status: string; plan: string; hc: string | null }>(
      OWNER,
      `select status::text, plan::text, hold_credit::text as hc
         from app.office_create_order($1, $2, 'INST2', $3::jsonb, null)`,
      [uuid(), SALON_C, JSON.stringify([{ sku_id: SKU, qty: 1 }])],
      C,
    );
    expect(credited.rows[0]).toMatchObject({ status: "confirmed", plan: "INST2", hc: null });
  });
});