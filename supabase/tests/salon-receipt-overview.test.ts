/**
 * Verification for salon receipt document and office financial pulse (P1-31, ADM-02, RPT-01).
 * Tests role boundaries, security gates, and returned document/metric payload shapes.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fx, MANAGER, OWNER, REP_A, run, sqlstate } from "./helpers/db";
import { asLogin, asLoginRows, type Login, newLogin, quote, tag, uuid } from "./helpers/invite";
import { signOrderSql } from "./helpers/submit-approve";

const C = { commit: true };
const DENIED = "42501";
const TODAY = "(now() at time zone 'Asia/Karachi')::date";

const T = uuid();
const AREA = uuid();
const SALON_A = uuid();
const SALON_B = uuid();
const GROUP = uuid();
const PRODUCT = uuid();
const SKU = uuid();
const WH = uuid();
let salonALogin: Login;
let salonBLogin: Login;
let memberA = "";
let memberB = "";
let testReceiptId = "";
let testReceiptNumber = "";

const inviteSalon = async (salonId: string) => {
  const email = `salon.${tag()}@example.test`;
  const r = await run(
    MANAGER,
    "select app.office_invite($1, 'salon', '[Test] Salon owner', $2, $3) as r",
    [uuid(), email, salonId],
    C,
  );
  const token = (r.rows[0].r as { token: string }).token;
  const login = await newLogin({ email });
  await run("postgres", `${asLogin(login)} select app.redeem_invitation(${quote(token)});`, [], C);
  const member = (await run("postgres", "select id from public.salon_membership where user_id = $1", [login.id])).rows[0]
    .id as string;
  return { login, member };
};

describe("salon_receipt_document and office_financial_pulse", () => {
  beforeAll(async () => {
    await run(MANAGER, "select app.office_upsert_territory($1, $2)", [T, `[Test] Territory ${tag()}`], C);
    await run(MANAGER, "select app.office_upsert_area($1, $2, $3)", [AREA, T, `[Test] Area ${tag()}`], C);
    await run(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, T], C);

    for (const [sid, name] of [
      [SALON_A, `[Test] Salon A ${tag()}`],
      [SALON_B, `[Test] Salon B ${tag()}`],
    ] as const) {
      await run(MANAGER, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'manual')", [sid, name, AREA], C);
    }

    const a = await inviteSalon(SALON_A);
    const b = await inviteSalon(SALON_B);
    salonALogin = a.login;
    memberA = a.member;
    salonBLogin = b.login;
    memberB = b.member;

    await run(MANAGER, "select app.office_upsert_product_group($1, $2, 30)", [GROUP, `[Test] Group ${tag()}`], C);
    await run(
      MANAGER,
      "select app.office_upsert_product($1, $2, '[Dummy] Kiran', '[Dummy] Receipt colour')",
      [PRODUCT, GROUP],
      C,
    );
    await run(
      MANAGER,
      "select app.office_upsert_sku($1, $2, $3, '[Dummy] shade', 'ml', 100)",
      [SKU, PRODUCT, `T-RCP-${tag().toUpperCase()}`],
      C,
    );
    await run(OWNER, "select app.owner_set_sku_price($1, $2, 'receipt overview test price')", [SKU, 50000], C);
    await run(MANAGER, "select app.office_create_location($1, 'warehouse', $2)", [WH, `[Test] WH ${tag()}`], C);
    await run(
      "postgres",
      `insert into public.stock_movement (client_id, sku_id, qty, to_location_id, kind, actor_id)
       values ($1, $2, 20, $3, 'receipt', $4)`,
      [uuid(), SKU, WH, fx.manager.id],
      C,
    );
    await run(
      "postgres",
      `insert into public.rep_day (rep_id, day) values ('${fx.repA.id}', ${TODAY}) on conflict (rep_id, day) do nothing`,
      [],
      C,
    );

    const orderCid = uuid();
    const orderRow = (
      await run(
        MANAGER,
        `select (app.office_create_order($1, $2, 'CASH', $3::jsonb)).id`,
        [orderCid, SALON_A, JSON.stringify([{ sku_id: SKU, qty: 1 }])],
        C,
      )
    ).rows[0];
    const orderId = orderRow.id as string;

    await run(MANAGER, signOrderSql(orderId, `'${orderId}'`), [], C);
    await run(MANAGER, "select (app.office_deliver($1, $2, $3, '[Test] Receiver')).id", [uuid(), orderId, WH], C);

    const payRow = (
      await run(
        MANAGER,
        "select id, number from app.office_record_payment($1, $2, 50000, '[Test] Bank', $3)",
        [uuid(), SALON_A, `REF-${tag()}`],
        C,
      )
    ).rows[0];
    testReceiptId = payRow.id as string;
    testReceiptNumber = payRow.number as string;
  });

  afterAll(async () => {
    await run(MANAGER, "select app.office_end_territory($1, $2, 'receipt overview tests finished')", [fx.repA.id, T], C);
    for (const memberId of [memberA, memberB].filter(Boolean)) {
      await run(
        MANAGER,
        "select app.office_set_member_status('salon', $1, 'revoked', 'receipt overview tests finished')",
        [memberId],
        C,
      );
    }
  });

  describe("app.salon_receipt_document", () => {
    it("refuses anonymous callers with 42501", async () => {
      const code = await sqlstate("anon", `select app.salon_receipt_document('${testReceiptId}')`, []);
      expect(code).toBe(DENIED);
    });

    it("refuses office and rep personnel with 42501 (only salon members access salon portal)", async () => {
      expect(await sqlstate(MANAGER, `select app.salon_receipt_document('${testReceiptId}')`, [])).toBe(DENIED);
      expect(await sqlstate(REP_A, `select app.salon_receipt_document('${testReceiptId}')`, [])).toBe(DENIED);
    });

    it("returns null when called by another salon member", async () => {
      const rows = await asLoginRows(salonBLogin, `select app.salon_receipt_document('${testReceiptId}') as doc`);
      expect(rows[0]?.doc).toBeNull();
    });

    it("returns null for non-existent receipt id", async () => {
      const rows = await asLoginRows(salonALogin, `select app.salon_receipt_document('${randomUUID()}') as doc`);
      expect(rows[0]?.doc).toBeNull();
    });

    it("returns complete, safe receipt document for the salon's own receipt", async () => {
      const rows = await asLoginRows(salonALogin, `select app.salon_receipt_document('${testReceiptId}') as doc`);
      const doc = rows[0]?.doc as Record<string, unknown>;
      expect(doc).toBeTruthy();
      expect(doc.version).toBe(1);
      expect(doc.number).toBe(testReceiptNumber);
      expect((doc.salon as { name: string })?.name).toContain("Salon A");
      expect((doc.payment as { amount_paisa: number })?.amount_paisa).toBe(50000);
      expect((doc.payment as { method: string })?.method).toBe("bank_transfer");
      expect(Array.isArray(doc.allocations)).toBe(true);
      expect(Array.isArray(doc.notices)).toBe(true);
    });

    it("app.salon_my_account includes receipt_id on each payment", async () => {
      const rows = await asLoginRows(salonALogin, "select app.salon_my_account() as acct");
      const acct = rows[0]?.acct as { payments: Array<{ receipt_id?: string; receipt_number: string }> };
      expect(acct.payments.length).toBeGreaterThan(0);
      const payment = acct.payments.find((p) => p.receipt_number === testReceiptNumber);
      expect(payment).toBeDefined();
      expect(payment?.receipt_id).toBe(testReceiptId);
    });
  });

  describe("app.office_financial_pulse", () => {
    it("refuses anonymous, rep, and salon callers with 42501", async () => {
      expect(await sqlstate("anon", "select app.office_financial_pulse()", [])).toBe(DENIED);
      expect(await sqlstate(REP_A, "select app.office_financial_pulse()", [])).toBe(DENIED);
      expect(await sqlstate("postgres", `${asLogin(salonALogin)} select app.office_financial_pulse()`, [])).toBe(DENIED);
    });

    it("returns financial and operational metrics for office staff", async () => {
      const res = await run(MANAGER, "select app.office_financial_pulse() as pulse", []);
      const pulse = res.rows[0]?.pulse as {
        collected_today_paisa: number;
        overdue_receivables_paisa: number;
        overdue_installments_count: number;
        low_stock_count: number;
        open_variance_days_count: number;
      };
      expect(pulse).toBeTruthy();
      expect(typeof pulse.collected_today_paisa).toBe("number");
      expect(pulse.collected_today_paisa).toBeGreaterThanOrEqual(50000);
      expect(typeof pulse.overdue_receivables_paisa).toBe("number");
      expect(typeof pulse.overdue_installments_count).toBe("number");
      expect(typeof pulse.low_stock_count).toBe("number");
      expect(typeof pulse.open_variance_days_count).toBe("number");
    });
  });
});