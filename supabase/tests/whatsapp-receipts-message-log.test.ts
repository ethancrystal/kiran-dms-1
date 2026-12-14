/**
 * Slice P2-08: WhatsApp Receipts, Reminders, Message Log & Vault Column Encryption
 * (MSG-01, MSG-02, MSG-04, VLT-07, FLD-01)
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { fx, MANAGER, OWNER, REP_A, REP_B, run, type Who } from "./helpers/db";

const C = { commit: true };
const id = () => randomUUID();
const TAG_LENGTH = 8;
const tag = () => randomUUID().slice(0, TAG_LENGTH);
const one = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, C)).rows[0];

const T_MSG = id(),
  AREA_MSG = id(),
  SALON_OPT_IN = id(),
  SALON_OPT_OUT = id(),
  WAREHOUSE_MSG = id(),
  PRODUCT_GROUP_MSG = id(),
  PRODUCT_MSG = id(),
  SKU_MSG = id(),
  PAYMENT_1 = id(),
  PAYMENT_2 = id(),
  ORDER_1 = id(),
  DELIVERY_1 = id(),
  INVOICE_1 = id();

beforeAll(async () => {
  // Territory and Area setup
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_MSG, `[Test] Msg Territory ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Msg Area')", [AREA_MSG, T_MSG]);

  // Warehouse location setup
  await one(
    "postgres",
    `insert into public.stock_location (id, kind, name, active, created_by)
     values ($1, 'warehouse', $2, true, $3)`,
    [WAREHOUSE_MSG, `[Test] Msg Warehouse ${tag()}`, fx.manager.id],
  );

  // Products and SKUs setup
  await one(
    "postgres",
    `insert into public.product_group (id, name, default_cycle_days, created_by)
     values ($1, $2, 30, $3)`,
    [PRODUCT_GROUP_MSG, `[Test] Msg Group ${tag()}`, fx.manager.id],
  );

  await one(
    "postgres",
    `insert into public.product (id, product_group_id, brand_label, name, created_by)
     values ($1, $2, 'Kiran', $3, $4)`,
    [PRODUCT_MSG, PRODUCT_GROUP_MSG, `[Test] Msg Product ${tag()}`, fx.manager.id],
  );

  await one(
    "postgres",
    `insert into public.sku (id, product_id, code, variant, unit, size_value, list_price_paisa, created_by)
     values ($1, $2, $3, '500ml', 'ml', 500, 2500000, $4)`,
    [SKU_MSG, PRODUCT_MSG, `SKU-MSG-${tag().toUpperCase()}`, fx.manager.id],
  );

  // Salons setup
  await one(
    "postgres",
    `insert into public.salon (id, name, type, area_id, address, lat, lng, stage, verification_status, source, created_by)
     values ($1, $2, 'ladies_parlor', $3, 'Msg St 1, Karachi', 24.8607, 67.0011, 'active_regular', 'verified', 'manual', $5),
            ($4, $6, 'bridal_studio', $3, 'Msg St 2, Karachi', 24.8610, 67.0020, 'active_regular', 'verified', 'manual', $5)
     on conflict do nothing`,
    [SALON_OPT_IN, `[Test] OptIn Salon ${tag()}`, AREA_MSG, SALON_OPT_OUT, fx.owner.id, `[Test] OptOut Salon ${tag()}`],
  );

  // Salon Contacts: 1 opted in, 1 opted out of WhatsApp
  await one(
    "postgres",
    `insert into public.salon_contact (salon_id, name, role, phone, is_primary, active, whatsapp_opt_in, created_by)
     values ($1, 'OptIn Owner', 'owner', '+923001111111', true, true, true, $3),
            ($2, 'OptOut Owner', 'owner', '+923002222222', true, true, false, $3)
     on conflict do nothing`,
    [SALON_OPT_IN, SALON_OPT_OUT, fx.owner.id],
  );

  // Rep Day, Order, Delivery & Invoice
  const repDayId = id();
  await one(
    "postgres",
    `insert into public.rep_day (id, rep_id, day, status, check_out_at, closed_by)
     values ($1, $2, app.karachi_today() - 1, 'closed', now(), $2)
     on conflict do nothing`,
    [repDayId, fx.repA.id],
  );

  await one(
    "postgres",
    `insert into public.sales_order (id, client_id, salon_id, rep_id, rep_day_id, plan, delivery_mode, status, subtotal_paisa, total_paisa, confirmed_at, created_at)
     values ($1, gen_random_uuid(), $2, $3, $4, 'INST2', 'warehouse', 'delivered', 5000000, 5000000, now() - interval '10 days', now() - interval '20 days')`,
    [ORDER_1, SALON_OPT_IN, fx.repA.id, repDayId],
  );

  await one(
    "postgres",
    `insert into public.delivery (id, client_id, order_id, salon_id, from_location_id, delivered_by, delivered_by_role, status, received_by_name, delivered_at)
     values ($1, gen_random_uuid(), $2, $3, $4, $5, 'manager', 'full', 'Receiver', now() - interval '14 days')`,
    [DELIVERY_1, ORDER_1, SALON_OPT_IN, WAREHOUSE_MSG, fx.manager.id],
  );

  await one(
    "postgres",
    `insert into public.invoice (id, number, delivery_id, order_id, salon_id, rep_id, plan, subtotal_paisa, discount_paisa, total_paisa, issued_by, delivered_by, commission_rate_bp, issued_at)
     values ($1, 'INV-26-900001', $2, $3, $4, $5, 'INST2', 5000000, 0, 5000000, $6, $6, 0, now() - interval '14 days')`,
    [INVOICE_1, DELIVERY_1, ORDER_1, SALON_OPT_IN, fx.repA.id, fx.manager.id],
  );

  // Payment Setup for Receipts
  await one(
    "postgres",
    `insert into public.payment (id, client_id, salon_id, recorded_by, recorded_by_role, rep_day_id, lat, lng, method, bank_name, bank_reference, amount_paisa, recorded_at)
     values ($1, gen_random_uuid(), $2, $3, 'rep', $4, 24.8607, 67.0011, 'cash', null, null, 1500000, now()),
            ($5, gen_random_uuid(), $6, $3, 'rep', $4, 24.8607, 67.0011, 'bank_transfer', 'Meezan Bank', 'REF-987654', 2000000, now())
     on conflict do nothing`,
    [PAYMENT_1, SALON_OPT_IN, fx.repA.id, repDayId, PAYMENT_2, SALON_OPT_OUT],
  );

  await one(
    "postgres",
    `insert into public.receipt (id, number, payment_id, salon_id)
     values (gen_random_uuid(), 'R-26-000101', $1, $2),
            (gen_random_uuid(), 'R-26-000102', $3, $4)`,
    [PAYMENT_1, SALON_OPT_IN, PAYMENT_2, SALON_OPT_OUT],
  );
});

describe("P2-08: WhatsApp Receipts, Reminders, Message Log & Column Encryption", () => {
  it("TC-01: VLT-07 & FLD-01 - Symmetric Vault Field Encryption and Employee CNIC Management", async () => {
    // 1. Direct symmetric encryption helper test
    const rawSecret = "42101-1234567-1";
    const encRow = await one("postgres", "select control.encrypt_vault_field($1) as enc", [rawSecret]);
    expect(encRow.enc).toBeDefined();
    expect(encRow.enc).not.toBe(rawSecret);

    const decRow = await one("postgres", "select control.decrypt_vault_field($1) as dec", [encRow.enc]);
    expect(decRow.dec).toBe(rawSecret);

    // 2. Owner at AAL2 manages employee CNIC via app RPC
    const setRes = await one(OWNER, "select app.owner_set_user_cnic($1, $2) as res", [fx.repA.id, rawSecret]);
    expect(setRes.res.user_id).toBe(fx.repA.id);
    expect(setRes.res.has_cnic).toBe(true);

    const getRes = await one(OWNER, "select app.owner_get_user_cnic($1) as res", [fx.repA.id]);
    expect(getRes.res.has_cnic).toBe(true);
    expect(getRes.res.cnic_decrypted).toBe(rawSecret);
    expect(getRes.res.cnic_masked).toBe("42101-XXXXXXX-1");

    // 3. Manager and Rep are denied CNIC RPCs
    await expect(one(MANAGER, "select app.owner_get_user_cnic($1)", [fx.repA.id])).rejects.toThrow();
    await expect(one(REP_A, "select app.owner_get_user_cnic($1)", [fx.repA.id])).rejects.toThrow();
  });

  it("TC-02: MSG-01 - Payment Receipt Message Generation and Auto-Queueing", async () => {
    // 1. Generate receipt message for opted-in salon
    const receiptRes = await one(MANAGER, "select app.office_generate_payment_receipt_message($1, 'whatsapp', true) as res", [
      PAYMENT_1,
    ]);

    expect(receiptRes.res.payment_id).toBe(PAYMENT_1);
    expect(receiptRes.res.channel).toBe("whatsapp");
    expect(receiptRes.res.amount_paisa).toBe(1500000);
    expect(receiptRes.res.amount_pkr).toBe(15000);
    expect(receiptRes.res.rendered_text).toContain("Wasooli Receipt");
    expect(receiptRes.res.rendered_text).toContain("R-26-000101");
    expect(receiptRes.res.message_id).toBeDefined();

    // 2. Generate receipt message for opted-out salon -> falls back to SMS
    const receiptOutRes = await one(MANAGER, "select app.office_generate_payment_receipt_message($1, 'whatsapp', true) as res", [
      PAYMENT_2,
    ]);

    expect(receiptOutRes.res.payment_id).toBe(PAYMENT_2);
    expect(receiptOutRes.res.channel).toBe("sms");
    expect(receiptOutRes.res.opt_in).toBe(false);

    // 3. Rep A (who recorded PAYMENT_1) can generate receipt for own payment
    const repReceipt = await one(REP_A, "select app.office_generate_payment_receipt_message($1, 'whatsapp', false) as res", [
      PAYMENT_1,
    ]);
    expect(repReceipt.res.receipt_no).toBe("R-26-000101");

    // 4. Rep B cannot generate receipt for Rep A's payment
    await expect(
      one(REP_B, "select app.office_generate_payment_receipt_message($1, 'whatsapp', false)", [PAYMENT_1]),
    ).rejects.toThrow();
  });

  it("TC-03: MSG-02 - Pre-Due Installment Reminders Dispatch", async () => {
    // Run reminder batch generator
    const reminderRes = await one(MANAGER, "select app.office_dispatch_installment_reminders(3, 50) as res", []);

    expect(reminderRes.res.dispatched_count).toBeGreaterThanOrEqual(1);
    const item = reminderRes.res.reminders.find((r: { salon_id: string }) => r.salon_id === SALON_OPT_IN);
    expect(item).toBeDefined();
    expect(item.recipient_phone).toBe("+923001111111");
    expect(item.due_soon_paisa).toBe(5000000);
  });

  it("TC-04: MSG-02 - Reorder Nudge Generation", async () => {
    const nudgeRes = await one(MANAGER, "select app.office_dispatch_reorder_nudges(50) as res", []);

    expect(nudgeRes.res.dispatched_count).toBeGreaterThanOrEqual(1);
  });

  it("TC-05: MSG-04 - Outbound Message History and Office / Salon RLS Isolation", async () => {
    // 1. Office reads salon message history
    const historyRes = await run(MANAGER, "select * from app.office_get_salon_message_history($1, 10)", [SALON_OPT_IN]);
    expect(historyRes.rows.length).toBeGreaterThanOrEqual(1);
    expect(historyRes.rows[0].recipient_phone).toBe("+923001111111");

    // 2. Office reads recent message stream across all salons
    const recentRes = await run(MANAGER, "select * from app.office_list_recent_messages(50)", []);
    expect(recentRes.rows.length).toBeGreaterThanOrEqual(2);

    // 3. Rep has no access to message_log table or office history RPCs
    await expect(run(REP_A, "select * from public.message_log")).rejects.toThrow();
    await expect(run(REP_A, "select * from app.office_list_recent_messages()")).rejects.toThrow();
  });

  it("TC-06: H-06 - Message Log Immutability and Append-Only Guard", async () => {
    const msgId = (await run("postgres", "select id from public.message_log limit 1")).rows[0]?.id;
    expect(msgId).toBeDefined();

    // UPDATE should be forbidden
    await expect(run("postgres", "update public.message_log set status = 'sent' where id = $1", [msgId])).rejects.toThrow();

    // DELETE should be forbidden
    await expect(run("postgres", "delete from public.message_log where id = $1", [msgId])).rejects.toThrow();

    // TRUNCATE should be forbidden
    await expect(run("postgres", "truncate table public.message_log")).rejects.toThrow();
  });
});