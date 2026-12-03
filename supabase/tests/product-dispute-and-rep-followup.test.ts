/**
 * Product Dispute Anti-Manipulation & Rep Field Follow-up Lifecycle Test Suite
 * (Migration: 20261129180000_product_dispute_and_rep_followup.sql)
 *
 * Verifies:
 * 1. Salon Product Dispute Submission (app.salon_submit_product_dispute):
 *    - 72-hour window enforcement (dispute_window_expired)
 *    - Mandatory photo evidence validation (missing_photo_evidence)
 *    - Quantity cap per SKU against delivered invoice (dispute_quantity_exceeds_invoiced)
 *    - Idempotency via client_id (H-08)
 *    - DSP-YY-NNNNNN document number generation and notification queuing
 * 2. Office Dispute Resolution (app.office_resolve_product_dispute):
 *    - Manager approval <= Rs 10,000 creates CRN-YY-NNNNNN credit note and auto-allocates to installments
 *    - Zero-Trust: Manager approval > Rs 10,000 denied (requires Owner role)
 *    - Owner approval > Rs 10,000 succeeds
 *    - Rejection workflow & notification queue dispatch
 * 3. Scoped Listings (app.salon_list_product_disputes, app.office_list_product_disputes)
 * 4. Rep Field Follow-up Scheduling & Completion:
 *    - PIP-09 open-day check and territory isolation
 *    - Future due-date validation
 *    - Rep scoped listing & completion
 * 5. Append-only trigger guards and RLS deny-by-default enforcement
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { errorOf, fx, MANAGER, OWNER, REP_A, REP_B, run, sqlstate, type Who } from "./helpers/db";
import { asLoginRows, type Login, newLogin, quote, tag, uuid } from "./helpers/invite";
import { claims } from "./setup/fixtures";

const C = { commit: true };
const id = () => randomUUID();

const DENIED = "42501";
const INVALID_PARAM = "22023";

const TERRITORY_A = id();
const TERRITORY_B = id();
const AREA_A = id();
const AREA_B = id();
const SALON_A = id();
const SALON_B = id();
const GROUP = id();
const PRODUCT = id();
const SKU1 = id();
const SKU2 = id();
const WAREHOUSE = id();

const repF1 = {
  id: id(),
  device: `dev-${id()}`,
  name: `[Test] Rep F1 ${tag()}`,
  phone: `+92300${String(Math.floor(Math.random() * 10_000_000)).padStart(7, "0")}`,
};
const repF2 = {
  id: id(),
  device: `dev-${id()}`,
  name: `[Test] Rep F2 ${tag()}`,
  phone: `+92301${String(Math.floor(Math.random() * 10_000_000)).padStart(7, "0")}`,
};
const repFNoDay = {
  id: id(),
  device: `dev-${id()}`,
  name: `[Test] Rep F NoDay ${tag()}`,
  phone: `+92302${String(Math.floor(Math.random() * 10_000_000)).padStart(7, "0")}`,
};

const asRepSql = (rep: { id: string; device: string }) => {
  const claimsStr = claims(rep.id, "aal1");
  const headers = JSON.stringify({ "x-kiran-device": rep.device });
  return `reset role;
    select set_config('request.jwt.claims', '${claimsStr}', true), set_config('request.headers', '${headers}', true);
    set local role authenticated;`;
};

const asRepF = async (rep: { id: string; device: string }, sql: string) => {
  const res = (await run("postgres", `${asRepSql(rep)} ${sql}`, [], C)) as unknown as Array<{
    rows: Array<Record<string, unknown>>;
  }>;
  return { rows: res.at(-1)?.rows ?? [] };
};

const asRepFErr = async (rep: { id: string; device: string }, sql: string) => {
  return errorOf("postgres", `${asRepSql(rep)} ${sql}`);
};

const PRICE_1 = 200_000; // Rs 2,000 (200,000 paisa)
const PRICE_2 = 400_000; // Rs 4,000 (400,000 paisa)

let salonLoginA: Login;
let salonLoginB: Login;

let INVOICE_RECENT_A: { id: string; number: string; orderId: string; deliveryId: string };
let INVOICE_OLD_A: { id: string; number: string; orderId: string; deliveryId: string };
let INVOICE_SALON_B: { id: string; number: string; orderId: string; deliveryId: string };

const asLogin = (l: Login) => {
  const claims = JSON.stringify({
    sub: l.id,
    role: "authenticated",
    aal: "aal1",
    session_id: l.session,
    email: l.email,
    amr: [{ method: "otp", timestamp: 1 }],
  });
  return `reset role;
    select set_config('request.jwt.claims', '${claims}', true), set_config('request.headers', '{}', true);
    set local role authenticated;`;
};

const asSalon = async (l: Login, sql: string) => {
  return asLoginRows(l, sql, C);
};

const asSalonErr = async (l: Login, sql: string) => {
  return errorOf("postgres", `${asLogin(l)} ${sql}`);
};

const asSalonCode = async (l: Login, sql: string) => {
  return sqlstate("postgres", `${asLogin(l)} ${sql}`);
};

const inviteSalon = async (salonId: string, label: string) => {
  const email = `salon.dsp.${tag()}@example.test`;
  const r = await run(MANAGER, "select app.office_invite($1, 'salon', $2, $3, $4) as r", [uuid(), label, email, salonId], C);
  const token = (r.rows[0].r as { token: string }).token;
  const l = await newLogin({ email });
  await run("postgres", `${asLogin(l)} select app.redeem_invitation(${quote(token)});`, [], C);
  return l;
};

const createDeliveredInvoiceFixture = async (
  salonId: string,
  lines: Array<{ skuId: string; qty: number; unitPricePaisa: number }>,
  issuedHoursAgo = 2,
) => {
  const [rd, ord, delId, invId] = [id(), id(), id(), id()];

  const day = (
    await run(
      "postgres",
      `select app.karachi_today() - n as d from generate_series(1, 365) n
       where not exists (select 1 from public.rep_day r where r.rep_id = $1 and r.day = app.karachi_today() - n)
       order by n limit 1`,
      [fx.repA.id],
      C,
    )
  ).rows[0].d as string;

  await run(
    "postgres",
    "insert into public.rep_day (id, rep_id, day, status, check_out_at, closed_by) values ($1, $2, $3::date, 'closed', now(), $2) on conflict do nothing",
    [rd, fx.repA.id, day],
    C,
  );

  const subtotalPaisa = lines.reduce((acc, l) => acc + l.qty * l.unitPricePaisa, 0);

  await run(
    "postgres",
    `insert into public.sales_order (id, client_id, salon_id, rep_id, rep_day_id, plan, delivery_mode, status, subtotal_paisa, total_paisa, confirmed_at)
     values ($1, gen_random_uuid(), $2, $3, $4, 'INST2', 'warehouse', 'delivered', $5, $5, now() - interval '${issuedHoursAgo} hours')`,
    [ord, salonId, fx.repA.id, rd, subtotalPaisa],
    C,
  );

  await run(
    "postgres",
    `insert into public.delivery (id, client_id, order_id, salon_id, from_location_id, delivered_by, delivered_by_role, status, received_by_name, delivered_at)
     values ($1, gen_random_uuid(), $2, $3, $4, $5, 'manager', 'full', 'Receiver', now() - interval '${issuedHoursAgo} hours')`,
    [delId, ord, salonId, WAREHOUSE, fx.manager.id],
    C,
  );

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const ordLineId = id();
    await run(
      "postgres",
      `insert into public.sales_order_line (id, order_id, line_no, sku_id, qty, list_price_paisa, unit_price_paisa, line_total_paisa)
       values ($1, $2, $3, $4, $5, $6, $6, $7)`,
      [ordLineId, ord, i + 1, l.skuId, l.qty, l.unitPricePaisa, l.qty * l.unitPricePaisa],
      C,
    );
    await run(
      "postgres",
      `insert into public.delivery_line (id, delivery_id, order_line_id, sku_id, qty, list_price_paisa, unit_price_paisa, line_total_paisa)
       values ($1, $2, $3, $4, $5, $6, $6, $7)`,
      [id(), delId, ordLineId, l.skuId, l.qty, l.unitPricePaisa, l.qty * l.unitPricePaisa],
      C,
    );
  }

  const docNum = `INV-26-${Math.floor(100000 + Math.random() * 900000)}`;
  await run(
    "postgres",
    `insert into public.invoice (id, number, delivery_id, order_id, salon_id, rep_id, plan, subtotal_paisa, discount_paisa, total_paisa, issued_by, delivered_by, commission_rate_bp, issued_at)
     values ($1, $2, $3, $4, $5, $6, 'INST2', $7, 0, $7, $8, $8, 0, now() - interval '${issuedHoursAgo} hours')`,
    [invId, docNum, delId, ord, salonId, fx.repA.id, subtotalPaisa, fx.manager.id],
    C,
  );

  return { id: invId, number: docNum, orderId: ord, deliveryId: delId };
};

beforeAll(async () => {
  await run(MANAGER, "select app.office_upsert_territory($1, $2)", [TERRITORY_A, `[Test] Territory A ${tag()}`], C);
  await run(MANAGER, "select app.office_upsert_territory($1, $2)", [TERRITORY_B, `[Test] Territory B ${tag()}`], C);

  await run(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Area A')", [AREA_A, TERRITORY_A], C);
  await run(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Area B')", [AREA_B, TERRITORY_B], C);

  // Assign Rep A to Territory A, Rep B to Territory B
  await run(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, TERRITORY_A], C);
  await run(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repB.id, TERRITORY_B], C);

  // Set up dedicated test reps (repF1, repF2, repFNoDay)
  for (const rep of [repF1, repF2, repFNoDay]) {
    await run("postgres", "insert into auth.users (id, email) values ($1, $2)", [rep.id, `rep.${tag()}@example.test`], C);
    await run(OWNER, "select app.owner_create_user($1, $2, 'rep'::public.app_role, $3)", [rep.id, rep.name, rep.phone], C);
    const regRes = await asRepF(rep, `select (app.register_device('${rep.device}', 'android', 'test phone')).id as d`);
    const devId = regRes.rows[0].d as string;
    await run(MANAGER, "select app.approve_device($1, 'fixture')", [devId], C);
  }

  // Assign Rep F1 to Territory A, Rep F2 to Territory B
  await run(MANAGER, "select app.office_assign_territory($1, $2)", [repF1.id, TERRITORY_A], C);
  await run(MANAGER, "select app.office_assign_territory($1, $2)", [repF2.id, TERRITORY_B], C);

  // Check in repF1 and repF2 to give them active open days
  await asRepF(repF1, "select (app.rep_check_in('[]'::jsonb, 24.9, 67.1, now())).id");
  await asRepF(repF2, "select (app.rep_check_in('[]'::jsonb, 24.9, 67.1, now())).id");

  await run(
    MANAGER,
    "select app.create_salon($1, $2, 'ladies_parlor', $3, 'manual')",
    [SALON_A, `[Test] Salon A ${tag()}`, AREA_A],
    C,
  );
  await run(
    MANAGER,
    "select app.create_salon($1, $2, 'ladies_parlor', $3, 'manual')",
    [SALON_B, `[Test] Salon B ${tag()}`, AREA_B],
    C,
  );

  salonLoginA = await inviteSalon(SALON_A, "Salon Owner A");
  salonLoginB = await inviteSalon(SALON_B, "Salon Owner B");

  await run(MANAGER, "select app.office_upsert_product_group($1, $2, 25)", [GROUP, `[Test] Group ${tag()}`], C);
  await run(MANAGER, "select app.office_upsert_product($1, $2, '[Dummy] Brand', '[Dummy] Line')", [PRODUCT, GROUP], C);
  const skuCode1 = `SKU-DSP-1-${tag().toUpperCase()}`;
  const skuCode2 = `SKU-DSP-2-${tag().toUpperCase()}`;
  await run(MANAGER, "select app.office_upsert_sku($1, $2, $3, '100ml', 'ml', 100)", [SKU1, PRODUCT, skuCode1], C);
  await run(MANAGER, "select app.office_upsert_sku($1, $2, $3, '200ml', 'ml', 200)", [SKU2, PRODUCT, skuCode2], C);
  await run(OWNER, "select app.owner_set_sku_price($1, $2, 'Test list price 1')", [SKU1, PRICE_1], C);
  await run(OWNER, "select app.owner_set_sku_price($1, $2, 'Test list price 2')", [SKU2, PRICE_2], C);

  await run(MANAGER, "select app.office_create_location($1, 'warehouse', '[Test] Main Warehouse')", [WAREHOUSE], C);

  // INVOICE_RECENT_A: issued 2 hours ago for Salon A
  INVOICE_RECENT_A = await createDeliveredInvoiceFixture(
    SALON_A,
    [
      { skuId: SKU1, qty: 5, unitPricePaisa: PRICE_1 },
      { skuId: SKU2, qty: 3, unitPricePaisa: PRICE_2 },
    ],
    2,
  );

  // INVOICE_OLD_A: issued 80 hours ago (exceeds 72h window)
  INVOICE_OLD_A = await createDeliveredInvoiceFixture(SALON_A, [{ skuId: SKU1, qty: 2, unitPricePaisa: PRICE_1 }], 80);

  // INVOICE_SALON_B: issued 5 hours ago for Salon B
  INVOICE_SALON_B = await createDeliveredInvoiceFixture(SALON_B, [{ skuId: SKU1, qty: 4, unitPricePaisa: PRICE_1 }], 5);
});

afterAll(async () => {
  await run(MANAGER, "select app.office_end_territory($1, $2, 'dispute tests finished')", [fx.repA.id, TERRITORY_A], C);
  await run(MANAGER, "select app.office_end_territory($1, $2, 'dispute tests finished')", [fx.repB.id, TERRITORY_B], C);
  await run(MANAGER, "select app.office_end_territory($1, $2, 'dispute tests finished')", [repF1.id, TERRITORY_A], C);
  await run(MANAGER, "select app.office_end_territory($1, $2, 'dispute tests finished')", [repF2.id, TERRITORY_B], C);
});

describe("1. Salon Product Dispute Submission (app.salon_submit_product_dispute)", () => {
  it("submits dispute successfully with mandatory photo evidence within 72h window", async () => {
    const clientId = id();
    const lines = [
      { sku_id: SKU1, qty: 2, reason: "damaged_on_delivery", notes: "Bottles leaked in carton" },
      { sku_id: SKU2, qty: 1, reason: "wrong_item_sent", notes: "Received 100ml instead of 200ml" },
    ];
    // Disputed total: (2 * 200,000) + (1 * 400,000) = 800,000 paisa (Rs 8,000)
    const expectedPaisa = 800_000;
    const photoUrls = ["https://storage.kiran.pk/disputes/proof1.jpg", "https://storage.kiran.pk/disputes/proof2.jpg"];

    const res = await asSalon(
      salonLoginA,
      `select app.salon_submit_product_dispute(
        '${clientId}'::uuid,
        '${INVOICE_RECENT_A.id}'::uuid,
        '${JSON.stringify(lines)}'::jsonb,
        array['${photoUrls.join("','")}']::text[],
        'Damaged and incorrect items received'::text
      ) as r`,
    );

    const data = res[0].r as {
      dispute_id: string;
      dispute_number: string;
      status: string;
      total_disputed_paisa: number;
      lines_count: number;
    };

    expect(data.dispute_id).toBeDefined();
    expect(data.dispute_number).toMatch(/^DSP-[0-9]{2}-[0-9]{6}$/);
    expect(data.status).toBe("submitted");
    expect(Number(data.total_disputed_paisa)).toBe(expectedPaisa);
    expect(data.lines_count).toBe(2);

    // Verify notification queue has product_dispute_alert
    const q = await run(
      "postgres",
      "select * from control.notification_queue where event_kind = 'product_dispute_alert' and metadata->>'dispute_id' = $1",
      [data.dispute_id],
      C,
    );
    expect(q.rows.length).toBe(1);
    expect(q.rows[0].recipient_role).toBe("manager");
    expect(q.rows[0].subject).toContain(data.dispute_number);

    // Verify idempotent replay
    const replay = await asSalon(
      salonLoginA,
      `select app.salon_submit_product_dispute(
        '${clientId}'::uuid,
        '${INVOICE_RECENT_A.id}'::uuid,
        '${JSON.stringify(lines)}'::jsonb,
        array['${photoUrls.join("','")}']::text[],
        'Damaged and incorrect items received'::text
      ) as r`,
    );
    expect((replay[0].r as { dispute_id: string }).dispute_id).toBe(data.dispute_id);
  });

  it("fails when invoice is older than 72 hours (dispute_window_expired)", async () => {
    const clientId = id();
    const lines = [{ sku_id: SKU1, qty: 1, reason: "damaged_on_delivery" }];
    const photoUrls = ["https://storage.kiran.pk/disputes/proof.jpg"];

    const err = await asSalonErr(
      salonLoginA,
      `select app.salon_submit_product_dispute(
        '${clientId}'::uuid,
        '${INVOICE_OLD_A.id}'::uuid,
        '${JSON.stringify(lines)}'::jsonb,
        array['${photoUrls.join("','")}']::text[],
        'Late dispute attempt'::text
      ) as r`,
    );

    expect(err).toBeDefined();
    expect(err).toContain("dispute_window_expired");
  });

  it("fails when photo evidence is missing or empty (missing_photo_evidence)", async () => {
    const clientId = id();
    const lines = [{ sku_id: SKU1, qty: 1, reason: "damaged_on_delivery" }];

    // Empty array
    const errEmpty = await asSalonErr(
      salonLoginA,
      `select app.salon_submit_product_dispute(
        '${clientId}'::uuid,
        '${INVOICE_RECENT_A.id}'::uuid,
        '${JSON.stringify(lines)}'::jsonb,
        '{}'::text[],
        'No photos provided'::text
      ) as r`,
    );
    expect(errEmpty).toBeDefined();
    expect(errEmpty).toContain("missing_photo_evidence");

    // Null photo urls
    const errNull = await asSalonErr(
      salonLoginA,
      `select app.salon_submit_product_dispute(
        '${id()}'::uuid,
        '${INVOICE_RECENT_A.id}'::uuid,
        '${JSON.stringify(lines)}'::jsonb,
        null::text[],
        'No photos provided'::text
      ) as r`,
    );
    expect(errNull).toBeDefined();
    expect(errNull).toContain("missing_photo_evidence");
  });

  it("fails when disputed quantity exceeds invoiced quantity (dispute_quantity_exceeds_invoiced)", async () => {
    const clientId = id();
    // Invoiced 5 units of SKU1. First test claimed 2. Attempting to claim 4 more (total 6 > 5).
    const lines = [{ sku_id: SKU1, qty: 4, reason: "damaged_on_delivery" }];
    const photoUrls = ["https://storage.kiran.pk/disputes/proof.jpg"];

    const err = await asSalonErr(
      salonLoginA,
      `select app.salon_submit_product_dispute(
        '${clientId}'::uuid,
        '${INVOICE_RECENT_A.id}'::uuid,
        '${JSON.stringify(lines)}'::jsonb,
        array['${photoUrls.join("','")}']::text[],
        'Claiming more than invoiced'::text
      ) as r`,
    );

    expect(err).toBeDefined();
    expect(err).toContain("dispute_quantity_exceeds_invoiced");
  });

  it("fails when salon attempts to dispute an invoice belonging to another salon", async () => {
    const clientId = id();
    const lines = [{ sku_id: SKU1, qty: 1, reason: "damaged_on_delivery" }];
    const photoUrls = ["https://storage.kiran.pk/disputes/proof.jpg"];

    // Salon A attempting to dispute Salon B's invoice
    const err = await asSalonErr(
      salonLoginA,
      `select app.salon_submit_product_dispute(
        '${clientId}'::uuid,
        '${INVOICE_SALON_B.id}'::uuid,
        '${JSON.stringify(lines)}'::jsonb,
        array['${photoUrls.join("','")}']::text[],
        'Disputing foreign invoice'::text
      ) as r`,
    );

    expect(err).toBeDefined();
    expect(err).toContain("invoice does not belong to your salon");
  });

  it("fails when unauthenticated or rep attempts to submit salon dispute", async () => {
    const lines = [{ sku_id: SKU1, qty: 1, reason: "damaged_on_delivery" }];
    const photoUrls = ["https://storage.kiran.pk/disputes/proof.jpg"];

    const errRep = await errorOf(REP_A, "select app.salon_submit_product_dispute($1, $2, $3::jsonb, $4::text[], $5)", [
      id(),
      INVOICE_RECENT_A.id,
      JSON.stringify(lines),
      photoUrls,
      "Rep dispute attempt",
    ]);
    expect(errRep).toBeDefined();
    expect(errRep).toContain("this login has no active salon account");
  });
});

describe("2. Office Dispute Adjudication (app.office_resolve_product_dispute)", () => {
  let smallDisputeId: string;
  let largeDisputeId: string;

  beforeAll(async () => {
    // Create a small dispute (Rs 4,000 = 400,000 paisa <= Rs 10k threshold)
    const res1 = await asSalon(
      salonLoginB,
      `select app.salon_submit_product_dispute(
        '${id()}'::uuid,
        '${INVOICE_SALON_B.id}'::uuid,
        '${JSON.stringify([{ sku_id: SKU1, qty: 2, reason: "damaged_on_delivery" }])}'::jsonb,
        array['https://storage.kiran.pk/proof.jpg']::text[],
        'Damaged shipment'::text
      ) as r`,
    );
    smallDisputeId = (res1[0].r as { dispute_id: string }).dispute_id;

    // Create a large invoice for Salon B (4 units of SKU2 = 4 * 400,000 = 1,600,000 paisa = Rs 16,000 > Rs 10k threshold)
    const largeInv = await createDeliveredInvoiceFixture(SALON_B, [{ skuId: SKU2, qty: 4, unitPricePaisa: PRICE_2 }], 1);
    const res2 = await asSalon(
      salonLoginB,
      `select app.salon_submit_product_dispute(
        '${id()}'::uuid,
        '${largeInv.id}'::uuid,
        '${JSON.stringify([{ sku_id: SKU2, qty: 4, reason: "quality_defect" }])}'::jsonb,
        array['https://storage.kiran.pk/proof_large.jpg']::text[],
        'Complete defective batch'::text
      ) as r`,
    );
    largeDisputeId = (res2[0].r as { dispute_id: string }).dispute_id;
  });

  it("Manager approves dispute <= Rs 10,000, issuing CRN-YY-NNNNNN and updating installment allocations", async () => {
    const clientId = id();
    const res = await run(
      MANAGER,
      "select app.office_resolve_product_dispute($1, $2, 'approve_credit', 'Credit approved for damaged stock', $3) as r",
      [clientId, smallDisputeId, 400_000],
      C,
    );

    const data = res.rows[0].r as {
      dispute_id: string;
      status: string;
      credit_note_id: string;
      credit_note_number: string;
      total_credited_paisa: number;
    };

    expect(data.status).toBe("credit_approved");
    expect(data.credit_note_number).toMatch(/^CRN-[0-9]{2}-[0-9]{6}$/);
    expect(Number(data.total_credited_paisa)).toBe(400_000);

    // Verify credit note and credit note allocation records exist
    const crn = await run("postgres", "select * from public.credit_note where id = $1", [data.credit_note_id], C);
    expect(crn.rows.length).toBe(1);
    expect(Number(crn.rows[0].amount_paisa)).toBe(400_000);

    const alloc = await run(
      "postgres",
      "select * from public.credit_note_allocation where credit_note_id = $1",
      [data.credit_note_id],
      C,
    );
    expect(alloc.rows.length).toBeGreaterThanOrEqual(1);

    // Verify notification queue has product_dispute_resolved
    const notif = await run(
      "postgres",
      "select * from control.notification_queue where event_kind = 'product_dispute_resolved' and metadata->>'dispute_id' = $1",
      [smallDisputeId],
      C,
    );
    expect(notif.rows.length).toBe(1);
    expect(notif.rows[0].recipient_role).toBe("salon");
  });

  it("Zero-Trust Financial Authority: Manager approval of credit > Rs 10,000 is denied", async () => {
    const clientId = id();
    // Attempting approval of Rs 16,000 (1,600,000 paisa) as Manager
    const err = await errorOf(
      MANAGER,
      "select app.office_resolve_product_dispute($1, $2, 'approve_credit', 'Manager attempting large credit', $3)",
      [clientId, largeDisputeId, 1_600_000],
    );

    expect(err).toBeDefined();
    expect(err).toContain("credit notes exceeding Rs 10,000 require Owner approval");
  });

  it("Owner approval of credit > Rs 10,000 succeeds", async () => {
    const clientId = id();
    const res = await run(
      OWNER,
      "select app.office_resolve_product_dispute($1, $2, 'approve_credit', 'Owner authorized full batch credit', $3) as r",
      [clientId, largeDisputeId, 1_600_000],
      C,
    );

    const data = res.rows[0].r as {
      dispute_id: string;
      status: string;
      credit_note_number: string;
      total_credited_paisa: number;
    };

    expect(data.status).toBe("credit_approved");
    expect(data.credit_note_number).toMatch(/^CRN-[0-9]{2}-[0-9]{6}$/);
    expect(Number(data.total_credited_paisa)).toBe(1_600_000);
  });

  it("Manager rejects a dispute and queues rejection notification to salon", async () => {
    // Create new dispute to reject
    const newInv = await createDeliveredInvoiceFixture(SALON_B, [{ skuId: SKU1, qty: 1, unitPricePaisa: PRICE_1 }], 1);
    const dRes = await asSalon(
      salonLoginB,
      `select app.salon_submit_product_dispute(
        '${id()}'::uuid,
        '${newInv.id}'::uuid,
        '${JSON.stringify([{ sku_id: SKU1, qty: 1, reason: "other" }])}'::jsonb,
        array['https://storage.kiran.pk/proof_reject.jpg']::text[],
        'Unsubstantiated claim'::text
      ) as r`,
    );
    const disputeId = (dRes[0].r as { dispute_id: string }).dispute_id;

    const res = await run(
      MANAGER,
      "select app.office_resolve_product_dispute($1, $2, 'reject', 'Photo does not show batch damage') as r",
      [id(), disputeId],
      C,
    );

    const data = res.rows[0].r as { status: string; credit_note_id: string | null };
    expect(data.status).toBe("rejected");
    expect(data.credit_note_id).toBeNull();

    const notif = await run(
      "postgres",
      "select * from control.notification_queue where event_kind = 'product_dispute_resolved' and metadata->>'dispute_id' = $1",
      [disputeId],
      C,
    );
    expect(notif.rows.length).toBe(1);
    expect(notif.rows[0].body_text).toContain("rejected");
  });

  it("Rep or Salon attempting to call office_resolve_product_dispute is denied", async () => {
    const errRep = await errorOf(
      REP_A,
      "select app.office_resolve_product_dispute($1, $2, 'approve_credit', 'Rep self approval')",
      [id(), smallDisputeId],
    );
    expect(errRep).toBeDefined();

    const errSalon = await asSalonErr(
      salonLoginA,
      `select app.office_resolve_product_dispute('${id()}'::uuid, '${smallDisputeId}'::uuid, 'approve_credit', 'Salon self approval')`,
    );
    expect(errSalon).toBeDefined();
  });
});

describe("3. Dispute Listings Scoping (app.salon_list_product_disputes & app.office_list_product_disputes)", () => {
  it("Salon only sees its own product disputes", async () => {
    const resA = await asSalon(salonLoginA, "select * from app.salon_list_product_disputes()");
    expect(resA.length).toBeGreaterThanOrEqual(1);
    for (const r of resA) {
      expect(r.salon_id).toBe(SALON_A);
      expect(r.lines).toBeDefined();
    }

    const resB = await asSalon(salonLoginB, "select * from app.salon_list_product_disputes()");
    expect(resB.length).toBeGreaterThanOrEqual(1);
    for (const r of resB) {
      expect(r.salon_id).toBe(SALON_B);
    }
  });

  it("Office lists all disputes across all salons with filter support", async () => {
    const all = await run(MANAGER, "select * from app.office_list_product_disputes()", [], C);
    expect(all.rows.length).toBeGreaterThanOrEqual(3);

    const approvedOnly = await run(MANAGER, "select * from app.office_list_product_disputes('credit_approved')", [], C);
    expect(approvedOnly.rows.every((r) => r.status === "credit_approved")).toBe(true);
  });
});

describe("4. Rep Field Follow-up Scheduling & Completion (app.rep_schedule_visit_followup & app.rep_complete_followup)", () => {
  let followupId: string;

  it("PIP-09: Rep without open day cannot schedule follow-up", async () => {
    const err = await asRepFErr(
      repFNoDay,
      `select * from app.rep_schedule_visit_followup('${id()}', null, '${SALON_A}', now() + interval '2 days', 'No day check')`,
    );
    expect(err).toBeDefined();
    expect(err).toContain("check in before scheduling follow-ups");
  });

  it("Rep with active open day in territory schedules follow-up for unavailable decision-maker", async () => {
    const clientId = id();
    const futureDue = new Date(Date.now() + 86400000 * 3).toISOString(); // 3 days in future

    const res = await asRepF(
      repF1,
      `select * from app.rep_schedule_visit_followup('${clientId}', null, '${SALON_A}', '${futureDue}'::timestamptz, 'Owner at seminar, revisit Thursday')`,
    );

    expect(res.rows.length).toBe(1);
    const row = res.rows[0];
    followupId = row.id as string;
    expect(row.status).toBe("scheduled");
    expect(row.rep_id).toBe(repF1.id);
    expect(row.salon_id).toBe(SALON_A);
    expect(row.context_notes).toContain("revisit Thursday");
  });

  it("Territory isolation: Rep A cannot schedule follow-up for Salon B in Territory B", async () => {
    const err = await asRepFErr(
      repF1,
      `select * from app.rep_schedule_visit_followup('${id()}', null, '${SALON_B}', now() + interval '2 days', 'Foreign territory')`,
    );
    expect(err).toBeDefined();
    expect(err).toContain("own territories");
  });

  it("Fails when follow-up due date is in the past", async () => {
    const err = await asRepFErr(
      repF1,
      `select * from app.rep_schedule_visit_followup('${id()}', null, '${SALON_A}', now() - interval '1 hour', 'Past date')`,
    );
    expect(err).toBeDefined();
    expect(err).toContain("followup_due_at must be in the future");
  });

  it("Rep lists own scheduled follow-ups", async () => {
    const res = await asRepF(repF1, "select * from app.rep_list_scheduled_followups('scheduled')");
    expect(res.rows.length).toBeGreaterThanOrEqual(1);
    expect(res.rows.every((r) => r.rep_id === repF1.id)).toBe(true);
  });

  it("Rep completes follow-up with outcome notes", async () => {
    const res = await asRepF(
      repF1,
      `select * from app.rep_complete_followup('${id()}', '${followupId}', 'Met owner, booked restock order of 10 units')`,
    );
    expect(res.rows.length).toBe(1);
    expect(res.rows[0].status).toBe("completed");
    expect(res.rows[0].outcome_notes).toContain("booked restock order");
    expect(res.rows[0].completed_at).toBeDefined();
  });

  it("Rep B cannot complete Rep A's follow-up", async () => {
    // Schedule a new follow-up for Rep F1
    const res = await asRepF(
      repF1,
      `select * from app.rep_schedule_visit_followup('${id()}', null, '${SALON_A}', now() + interval '5 days', 'Rep A followup')`,
    );
    const newFollowupId = res.rows[0].id as string;

    const err = await asRepFErr(
      repF2,
      `select * from app.rep_complete_followup('${id()}', '${newFollowupId}', 'Rep B intruding')`,
    );
    expect(err).toBeDefined();
    expect(err).toContain("reps may only complete their own scheduled follow-ups");
  });
});

describe("5. Append-Only Guards & Direct Mutation Denial", () => {
  it("Direct DELETE or UPDATE on product_dispute is forbidden", async () => {
    const anyDispute = (await run("postgres", "select id from public.product_dispute limit 1", [], C)).rows[0].id;

    // Direct delete
    const errDel = await errorOf("postgres", "delete from public.product_dispute where id = $1", [anyDispute]);
    expect(errDel).toBeDefined();
    expect(errDel).toContain("append-only; cannot delete");

    // Direct update to immutable origin fields
    const errUpd = await errorOf("postgres", "update public.product_dispute set reason = 'tampered reason' where id = $1", [
      anyDispute,
    ]);
    expect(errUpd).toBeDefined();
    expect(errUpd).toContain("origin data is immutable");
  });

  it("Direct DELETE or UPDATE on product_dispute_line is forbidden", async () => {
    const anyLine = (await run("postgres", "select id from public.product_dispute_line limit 1", [], C)).rows[0].id;

    const errDel = await errorOf("postgres", "delete from public.product_dispute_line where id = $1", [anyLine]);
    expect(errDel).toBeDefined();
    expect(errDel).toContain("immutable; cannot delete");

    const errUpd = await errorOf("postgres", "update public.product_dispute_line set disputed_qty = 999 where id = $1", [
      anyLine,
    ]);
    expect(errUpd).toBeDefined();
    expect(errUpd).toContain("lines are immutable");
  });

  it("Direct DELETE or immutable UPDATE on rep_visit_followup is forbidden", async () => {
    let anyFollowup = (await run("postgres", "select id from public.rep_visit_followup limit 1", [], C)).rows[0]?.id;
    if (!anyFollowup) {
      const res = await asRepF(
        repF1,
        `select * from app.rep_schedule_visit_followup('${id()}', null, '${SALON_A}', now() + interval '3 days', 'Initial followup')`,
      );
      anyFollowup = (res.rows[0] as any).id;
    }

    const errDel = await errorOf("postgres", "delete from public.rep_visit_followup where id = $1", [anyFollowup]);
    expect(errDel).toBeDefined();
    expect(errDel).toContain("rep visit followups cannot be deleted");

    const errUpd = await errorOf("postgres", "update public.rep_visit_followup set salon_id = $1 where id = $2", [
      SALON_B,
      anyFollowup,
    ]);
    expect(errUpd).toBeDefined();
    expect(errUpd).toContain("followup origin data is immutable");
  });
});
