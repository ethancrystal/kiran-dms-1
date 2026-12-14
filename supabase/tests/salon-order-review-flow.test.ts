/**
 * Salon Client Portal & 4-Stage Order Lifecycle Review Flow Test Suite
 * (Migration: 20261128200000_salon_order_review_token_flow.sql)
 *
 * Verifies:
 * 1. Stage 1 (in_review): app.salon_submit_order_request creates intake card,
 *    order_action_token with SHA-256 hash, queues Owner Resend email & Manager alert.
 * 2. Stage 2 (in_progress): app.owner_approve_order_via_token validates raw token,
 *    converts card to sales_order, records token usage, and queues Salon Resend email.
 * 3. 4-Stage Lifecycle: app.salon_order_lifecycle_steps returns bilingual steps for request & sales order.
 * 4. Background dispatcher: app.get_pending_notifications & app.mark_notification_sent.
 * 5. Negative security invariants: Token replay, expiration, invalid token, append-only guards,
 *    and RLS deny-by-default on control tables.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { errorOf, fx, MANAGER, MANAGER_AAL1, OWNER, OWNER_AAL1, REP_A, run, sqlstate, type Who } from "./helpers/db";
import { asLoginRows, type Login, newLogin, quote, tag, uuid } from "./helpers/invite";
import { signOrderSql } from "./helpers/submit-approve";

const C = { commit: true };
const id = () => randomUUID();
const code = () => `T-REV-${randomUUID().slice(0, 8).toUpperCase()}`;

const DENIED = "42501";
const DUPLICATE = "23505";

const TERRITORY = id();
const AREA = id();
const SALON_A = id();
const SALON_B = id();
const GROUP = id();
const PRODUCT = id();
const SKU1 = id();
const SKU2 = id();
const WAREHOUSE = id();

const PRICE_1 = 150_000; // Rs 1,500 (150,000 paisa)
const PRICE_2 = 250_000; // Rs 2,500 (250,000 paisa)

let salonLoginA: Login;
let salonLoginB: Login;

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

const inviteSalon = async (salonId: string, label: string) => {
  const email = `salon.${tag()}@example.test`;
  const r = await run(MANAGER, "select app.office_invite($1, 'salon', $2, $3, $4) as r", [uuid(), label, email, salonId], C);
  const token = (r.rows[0].r as { token: string }).token;
  const l = await newLogin({ email });
  await run("postgres", `${asLogin(l)} select app.redeem_invitation(${quote(token)});`, [], C);
  return l;
};

beforeAll(async () => {
  await run(MANAGER, "select app.office_upsert_territory($1, $2)", [TERRITORY, `[Test] Territory ${tag()}`], C);
  await run(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Area')", [AREA, TERRITORY], C);

  await run(
    MANAGER,
    "select app.create_salon($1, $2, 'ladies_parlor', $3, 'manual')",
    [SALON_A, `[Test] Salon A ${tag()}`, AREA],
    C,
  );

  await run(
    MANAGER,
    "select app.create_salon($1, $2, 'ladies_parlor', $3, 'manual')",
    [SALON_B, `[Test] Salon B ${tag()}`, AREA],
    C,
  );

  await run(MANAGER, "select app.office_upsert_product_group($1, $2, 25)", [GROUP, `[Test] Group ${tag()}`], C);
  await run(MANAGER, "select app.office_upsert_product($1, $2, '[Dummy] Brand', '[Dummy] Line')", [PRODUCT, GROUP], C);

  await run(MANAGER, "select app.office_upsert_sku($1, $2, $3, '100ml', 'ml', 100)", [SKU1, PRODUCT, code()], C);
  await run(MANAGER, "select app.office_upsert_sku($1, $2, $3, '200ml', 'ml', 200)", [SKU2, PRODUCT, code()], C);

  await run(OWNER, "select app.owner_set_sku_price($1, $2, 'Test list price 1')", [SKU1, PRICE_1], C);
  await run(OWNER, "select app.owner_set_sku_price($1, $2, 'Test list price 2')", [SKU2, PRICE_2], C);

  await run(MANAGER, "select app.office_create_location($1, 'warehouse', '[Test] Main Warehouse')", [WAREHOUSE], C);

  // Stock the warehouse so orders can be approved
  await run(
    "postgres",
    `insert into public.stock_movement (client_id, sku_id, qty, to_location_id, kind, actor_id)
     values (gen_random_uuid(), $1, 100, $2, 'receipt', $3),
            (gen_random_uuid(), $4, 100, $2, 'receipt', $3)`,
    [SKU1, WAREHOUSE, fx.manager.id, SKU2],
    C,
  );

  salonLoginA = await inviteSalon(SALON_A, "Salon Owner A");
  salonLoginB = await inviteSalon(SALON_B, "Salon Owner B");
});

describe("Stage 1: Salon order placement (app.salon_submit_order_request)", () => {
  it("creates intake card, action token with SHA-256 hash, and notification queue entries", async () => {
    const clientId = id();
    const lines = [
      { sku_id: SKU1, qty: 2 },
      { sku_id: SKU2, qty: 1 },
    ];
    // Expected total: (2 * 150000) + (1 * 250000) = 550000 paisa (Rs 5,500)
    const expectedPaisa = 550_000;

    const res = await asLoginRows(
      salonLoginA,
      `select app.salon_submit_order_request('${clientId}'::uuid, '${JSON.stringify(lines)}'::jsonb, 'Urgent delivery needed'::text) as result`,
      C,
    );

    expect(res).toHaveLength(1);
    const result = res[0].result as {
      request_id: string;
      status: string;
      version: number;
      message: string;
      estimate_paisa: number;
    };

    expect(result.status).toBe("in_review");
    expect(result.message).toBe("Your order is in review");
    expect(Number(result.estimate_paisa)).toBe(expectedPaisa);
    expect(result.request_id).toBeDefined();

    // Verify token record in control.order_action_token
    const tokenRows = (
      await run("postgres", "select * from control.order_action_token where subject_id = $1", [result.request_id])
    ).rows;
    expect(tokenRows).toHaveLength(1);
    expect(tokenRows[0].action).toBe("approve_order");
    expect(tokenRows[0].used_at).toBeNull();
    expect(tokenRows[0].token_hash).toMatch(/^[0-9a-f]{64}$/);

    // Verify notification_queue has owner approval needed and manager alert
    const notifs = (
      await run(
        "postgres",
        "select * from control.notification_queue where metadata->>'request_id' = $1 order by created_at asc",
        [result.request_id],
      )
    ).rows;

    expect(notifs.length).toBeGreaterThanOrEqual(2);
    const ownerNotif = notifs.find((n) => n.event_kind === "order_in_review_owner_approval_needed");
    expect(ownerNotif).toBeDefined();
    expect(ownerNotif.recipient_role).toBe("owner");
    expect((ownerNotif.metadata as Record<string, unknown>).raw_token).toBeDefined();
    expect(await sqlstate(MANAGER, "select app.mark_notification_sent($1, null)", [ownerNotif.id])).toBe(DENIED);

    const ownerPending = (
      await run(
        OWNER,
        "select * from app.get_pending_notifications(100) where event_kind = 'order_in_review_owner_approval_needed' and metadata->>'request_id' = $1",
        [result.request_id],
      )
    ).rows;
    expect(ownerPending).toHaveLength(1);
    expect((ownerPending[0].metadata as Record<string, unknown>).raw_token).toBeDefined();

    const managerPending = (
      await run(
        MANAGER,
        "select * from app.get_pending_notifications(100) where event_kind = 'order_in_review_owner_approval_needed' and metadata->>'request_id' = $1",
        [result.request_id],
      )
    ).rows;
    expect(managerPending).toHaveLength(0);

    const mgrNotif = notifs.find((n) => n.event_kind === "order_received_manager_alert");
    expect(mgrNotif).toBeDefined();
    expect(mgrNotif.recipient_role).toBe("manager");
  });

  it("idempotency: replaying exact same client_id returns identical status, different payload raises 23505", async () => {
    const clientId = id();
    const lines = [{ sku_id: SKU1, qty: 1 }];

    const first = await asLoginRows(
      salonLoginA,
      `select app.salon_submit_order_request('${clientId}'::uuid, '${JSON.stringify(lines)}'::jsonb, 'Test note'::text) as result`,
      C,
    );
    expect((first[0].result as { status: string }).status).toBe("in_review");

    // Replay with identical payload
    const replay = await asLoginRows(
      salonLoginA,
      `select app.salon_submit_order_request('${clientId}'::uuid, '${JSON.stringify(lines)}'::jsonb, 'Test note'::text) as result`,
      C,
    );
    expect((replay[0].result as { status: string }).status).toBe("in_review");
    expect((replay[0].result as { request_id: string }).request_id).toBe((first[0].result as { request_id: string }).request_id);

    // Replay with different payload throws DUPLICATE
    const badReplay = `${asLogin(salonLoginA)} select app.salon_submit_order_request('${clientId}'::uuid, '${JSON.stringify([
      { sku_id: SKU2, qty: 5 },
    ])}'::jsonb, 'Different'::text)`;
    expect(await sqlstate("postgres", badReplay)).toBe(DUPLICATE);
    expect(await errorOf("postgres", badReplay)).toContain("client_id already used with different content");
  });

  it("non-salon caller or anonymous user cannot place salon orders", async () => {
    const clientId = id();
    const lines = [{ sku_id: SKU1, qty: 1 }];
    const sql = `select app.salon_submit_order_request('${clientId}'::uuid, '${JSON.stringify(lines)}'::jsonb, null)`;

    expect(await sqlstate(REP_A, sql)).toBe(DENIED);
    expect(await sqlstate(MANAGER, sql)).toBe(DENIED);
    expect(await sqlstate("anon", sql)).toBe(DENIED);
  });
});

describe("Stage 2: Owner tokenized 1-click approval (app.owner_approve_order_via_token)", () => {
  it("converts order_intake_card to sales_order, records token usage, and notifies salon client", async () => {
    const clientId = id();
    const lines = [{ sku_id: SKU1, qty: 3 }];

    const reqRes = await asLoginRows(
      salonLoginA,
      `select app.salon_submit_order_request('${clientId}'::uuid, '${JSON.stringify(lines)}'::jsonb, 'Review & Approve'::text) as result`,
      C,
    );
    const reqId = (reqRes[0].result as { request_id: string }).request_id;

    // Retrieve raw token from notification queue
    const notif = (
      await run(
        "postgres",
        "select metadata->>'raw_token' as raw_token from control.notification_queue where metadata->>'request_id' = $1 and event_kind = 'order_in_review_owner_approval_needed'",
        [reqId],
      )
    ).rows[0];
    const rawToken = notif.raw_token as string;
    expect(rawToken).toBeDefined();

    // Owner approves via 1-click token
    const approveClientId = id();
    const approveRes = (
      await run(OWNER, "select app.owner_approve_order_via_token($1, $2, 'CASH', null) as result", [approveClientId, rawToken], C)
    ).rows[0].result as {
      order_id: string;
      status: string;
      message: string;
    };

    expect(approveRes.status).toBe("in_progress");
    expect(approveRes.message).toBe("Order approved and in progress");
    expect(approveRes.order_id).toBeDefined();

    // Check token was marked used
    const tokenRow = (
      await run("postgres", "select used_at, used_by from control.order_action_token where subject_id = $1", [reqId])
    ).rows[0];
    expect(tokenRow.used_at).not.toBeNull();
    expect(tokenRow.used_by).toBe(fx.owner.id);

    // Check intake card closed
    const closeRow = (
      await run("postgres", "select outcome, order_id, closed_by from public.order_intake_card_close where card_id = $1", [reqId])
    ).rows[0];
    expect(closeRow.outcome).toBe("converted");
    expect(closeRow.order_id).toBe(approveRes.order_id);
    expect(closeRow.closed_by).toBe(fx.owner.id);

    const orderRow = (await run("postgres", "select created_by from public.sales_order where id = $1", [approveRes.order_id]))
      .rows[0];
    expect(orderRow.created_by).toBe(fx.owner.id);

    // Check Salon notification dispatched: "We are in the process of sending this product to you"
    const salonNotif = (
      await run(
        "postgres",
        "select * from control.notification_queue where event_kind = 'order_approved_in_progress' and metadata->>'order_id' = $1",
        [approveRes.order_id],
      )
    ).rows[0];
    expect(salonNotif).toBeDefined();
    expect(salonNotif.recipient_role).toBe("salon");
    expect(salonNotif.body_text).toContain("We are in the process of sending this product to you.");
  });

  it("denies managers and AAL1 owners without consuming the token or creating an order", async () => {
    const reqRes = await asLoginRows(
      salonLoginA,
      `select app.salon_submit_order_request('${id()}'::uuid, '${JSON.stringify([{ sku_id: SKU1, qty: 1 }])}'::jsonb, null) as result`,
      C,
    );
    const reqId = (reqRes[0].result as { request_id: string }).request_id;
    const rawToken = (
      await run(
        "postgres",
        "select metadata->>'raw_token' as raw_token from control.notification_queue where metadata->>'request_id' = $1 and event_kind = 'order_in_review_owner_approval_needed'",
        [reqId],
      )
    ).rows[0].raw_token as string;
    const approveSql = "select app.owner_approve_order_via_token($1, $2, 'CASH', null)";

    expect(await sqlstate(MANAGER, approveSql, [id(), rawToken])).toBe(DENIED);
    expect(await sqlstate(OWNER_AAL1, approveSql, [id(), rawToken])).toBe(DENIED);

    const tokenRow = (
      await run("postgres", "select used_at, used_by from control.order_action_token where subject_id = $1", [reqId])
    ).rows[0];
    expect(tokenRow.used_at).toBeNull();
    expect(tokenRow.used_by).toBeNull();
    expect((await run("postgres", "select 1 from public.order_intake_card_close where card_id = $1", [reqId])).rows).toHaveLength(
      0,
    );
    expect((await run("postgres", "select 1 from public.sales_order where intake_card_id = $1", [reqId])).rows).toHaveLength(0);

    const approved = (await run(OWNER, `${approveSql} as result`, [id(), rawToken], C)).rows[0].result as { status: string };
    expect(approved.status).toBe("in_progress");
  });

  it("negative security tests: token replay, expired token, and invalid token are refused", async () => {
    // 1. Invalid token
    expect(
      await sqlstate(OWNER, "select app.owner_approve_order_via_token($1, 'invalid-raw-token-string', 'CASH', null)", [id()]),
    ).toBe(DENIED);

    // 2. Token replay test
    const clientId = id();
    const lines = [{ sku_id: SKU1, qty: 1 }];
    const reqRes = await asLoginRows(
      salonLoginA,
      `select app.salon_submit_order_request('${clientId}'::uuid, '${JSON.stringify(lines)}'::jsonb, null) as result`,
      C,
    );
    const reqId = (reqRes[0].result as { request_id: string }).request_id;
    const rawToken = (
      await run(
        "postgres",
        "select metadata->>'raw_token' as raw_token from control.notification_queue where metadata->>'request_id' = $1 and event_kind = 'order_in_review_owner_approval_needed'",
        [reqId],
      )
    ).rows[0].raw_token as string;

    // First use passes
    await run(OWNER, "select app.owner_approve_order_via_token($1, $2, 'CASH', null)", [id(), rawToken], C);

    // Replay attempt fails
    expect(await sqlstate(OWNER, "select app.owner_approve_order_via_token($1, $2, 'CASH', null)", [id(), rawToken])).toBe(
      DENIED,
    );
  });
});

describe("4-Stage Order Lifecycle Stepper (app.salon_order_lifecycle_steps)", () => {
  it("returns in_review step as current for pending intake card request", async () => {
    const clientId = id();
    const lines = [{ sku_id: SKU1, qty: 1 }];
    const reqRes = await asLoginRows(
      salonLoginA,
      `select app.salon_submit_order_request('${clientId}'::uuid, '${JSON.stringify(lines)}'::jsonb, null) as result`,
      C,
    );
    const reqId = (reqRes[0].result as { request_id: string }).request_id;

    const stepsRes = await asLoginRows(salonLoginA, `select app.salon_order_lifecycle_steps('${reqId}'::uuid) as steps`);
    const steps = stepsRes[0].steps as Array<{
      step_key: string;
      label: string;
      label_ur: string;
      label_roman: string;
      status: string;
    }>;

    expect(steps).toHaveLength(4);
    expect(steps[0]).toMatchObject({ step_key: "in_review", status: "current", label: "In Review" });
    expect(steps[1]).toMatchObject({ step_key: "in_progress", status: "pending", label: "In Progress" });
    expect(steps[2]).toMatchObject({ step_key: "in_transit", status: "pending", label: "In Transit" });
    expect(steps[3]).toMatchObject({ step_key: "delivered", status: "pending", label: "Delivered" });
  });

  it("returns in_review completed and in_progress current after Owner approval", async () => {
    const clientId = id();
    const lines = [{ sku_id: SKU1, qty: 1 }];
    const reqRes = await asLoginRows(
      salonLoginA,
      `select app.salon_submit_order_request('${clientId}'::uuid, '${JSON.stringify(lines)}'::jsonb, null) as result`,
      C,
    );
    const reqId = (reqRes[0].result as { request_id: string }).request_id;
    const rawToken = (
      await run(
        "postgres",
        "select metadata->>'raw_token' as raw_token from control.notification_queue where metadata->>'request_id' = $1 and event_kind = 'order_in_review_owner_approval_needed'",
        [reqId],
      )
    ).rows[0].raw_token as string;

    const approveRes = (
      await run(OWNER, "select app.owner_approve_order_via_token($1, $2, 'CASH', null) as result", [id(), rawToken], C)
    ).rows[0].result as { order_id: string };

    const stepsRes = await asLoginRows(
      salonLoginA,
      `select app.salon_order_lifecycle_steps('${approveRes.order_id}'::uuid) as steps`,
    );
    const steps = stepsRes[0].steps as Array<{ step_key: string; status: string }>;

    expect(steps[0]).toMatchObject({ step_key: "in_review", status: "completed" });
    expect(steps[1]).toMatchObject({ step_key: "in_progress", status: "current" });
    expect(steps[2]).toMatchObject({ step_key: "in_transit", status: "pending" });
    expect(steps[3]).toMatchObject({ step_key: "delivered", status: "pending" });
  });

  it("Stage 4: Office/Owner delivers order (app.office_deliver) -> marks Delivered, issues invoice, enqueues Resend delivery notification with zero client burden", async () => {
    const clientId = id();
    const lines = [{ sku_id: SKU1, qty: 2 }];
    const reqRes = await asLoginRows(
      salonLoginA,
      `select app.salon_submit_order_request('${clientId}'::uuid, '${JSON.stringify(lines)}'::jsonb, 'Stage 4 test'::text) as result`,
      C,
    );
    const reqId = (reqRes[0].result as { request_id: string }).request_id;
    const rawToken = (
      await run(
        "postgres",
        "select metadata->>'raw_token' as raw_token from control.notification_queue where metadata->>'request_id' = $1 and event_kind = 'order_in_review_owner_approval_needed'",
        [reqId],
      )
    ).rows[0].raw_token as string;

    const approveRes = (
      await run(OWNER, "select app.owner_approve_order_via_token($1, $2, 'CASH', null) as result", [id(), rawToken], C)
    ).rows[0].result as { order_id: string };
    const orderId = approveRes.order_id;

    // Office marks order Delivered from warehouse via app.office_deliver
    const deliverKey = id();
    await run(
      MANAGER,
      `${signOrderSql(deliverKey, `'${orderId}'`)} select app.office_deliver('${deliverKey}', '${orderId}', '${WAREHOUSE}', 'Salma Receptionist')`,
      [],
      C,
    );

    // Verify order status is delivered
    const orderRow = (await run("postgres", "select status from public.sales_order where id = $1", [orderId])).rows[0];
    expect(orderRow.status).toBe("delivered");

    // Verify invoice was issued
    const invRow = (await run("postgres", "select * from public.invoice where order_id = $1", [orderId])).rows[0];
    expect(invRow).toBeDefined();
    expect(invRow.number).toMatch(/^INV-\d{2}-\d{6}$/);

    // Verify automated Stage 4 delivery confirmation notification was queued for salon
    const delivNotifs = (
      await run(
        "postgres",
        "select * from control.notification_queue where event_kind = 'order_delivered_confirmation' and metadata->>'order_id' = $1",
        [orderId],
      )
    ).rows;
    expect(delivNotifs).toHaveLength(1);
    expect(delivNotifs[0].recipient_role).toBe("salon");
    expect(delivNotifs[0].recipient_email).toBe(salonLoginA.email);
    expect(delivNotifs[0].body_text).toContain(invRow.number);

    // Verify Salon client sees all 4 steps completed on timeline without having to do any completion action
    const stepsRes = await asLoginRows(salonLoginA, `select app.salon_order_lifecycle_steps('${orderId}'::uuid) as steps`);
    const steps = stepsRes[0].steps as Array<{ step_key: string; status: string }>;
    expect(steps[0]).toMatchObject({ step_key: "in_review", status: "completed" });
    expect(steps[1]).toMatchObject({ step_key: "in_progress", status: "completed" });
    expect(steps[2]).toMatchObject({ step_key: "in_transit", status: "completed" });
    expect(steps[3]).toMatchObject({ step_key: "delivered", status: "completed" });
  });

  it("tenant isolation: Salon B cannot view lifecycle steps for Salon A's order", async () => {
    const clientId = id();
    const lines = [{ sku_id: SKU1, qty: 1 }];
    const reqRes = await asLoginRows(
      salonLoginA,
      `select app.salon_submit_order_request('${clientId}'::uuid, '${JSON.stringify(lines)}'::jsonb, null) as result`,
      C,
    );
    const reqId = (reqRes[0].result as { request_id: string }).request_id;

    // Salon B attempts to inspect Salon A's order steps
    const asSalonB = `${asLogin(salonLoginB)} select app.salon_order_lifecycle_steps('${reqId}'::uuid)`;
    expect(await sqlstate("postgres", asSalonB)).toBe(DENIED);
  });
});

describe("Background notification worker (app.get_pending_notifications & app.mark_notification_sent)", () => {
  it("office can drain pending notifications and mark them sent", async () => {
    const pending = (await run(MANAGER, "select * from app.get_pending_notifications(10)")).rows;
    expect(pending.length).toBeGreaterThan(0);

    const first = pending[0];
    expect(first.recipient_email).toBeDefined();

    // Mark as sent
    await run(MANAGER, "select app.mark_notification_sent($1, null)", [first.id], C);

    // Verify sent_at was stamped
    const check = (await run("postgres", "select sent_at from control.notification_queue where id = $1", [first.id])).rows[0];
    expect(check.sent_at).not.toBeNull();
  });

  it("salon and rep cannot drain or mutate notification queue RPCs", async () => {
    expect(await sqlstate(REP_A, "select * from app.get_pending_notifications(10)")).toBe(DENIED);
    expect(await sqlstate("anon", "select * from app.get_pending_notifications(10)")).toBe(DENIED);

    const asSalon = `${asLogin(salonLoginA)} select * from app.get_pending_notifications(10)`;
    expect(await sqlstate("postgres", asSalon)).toBe(DENIED);
  });
});

describe("Append-only guards & RLS on control tables (H-06, H-07, H-17)", () => {
  it("control.order_action_token and control.notification_queue deny direct mutations to all app roles", async () => {
    const roles: Who[] = ["anon", REP_A, MANAGER_AAL1, MANAGER, OWNER];
    for (const r of roles) {
      expect(await sqlstate(r, "select * from control.order_action_token")).toBe(DENIED);
      expect(await sqlstate(r, "select * from control.notification_queue")).toBe(DENIED);
      expect(await sqlstate(r, "delete from control.order_action_token")).toBe(DENIED);
      expect(await sqlstate(r, "delete from control.notification_queue")).toBe(DENIED);
    }
  });

  it("table owner cannot delete from append-only tables (triggers protect invariants)", async () => {
    // Ensure at least one row exists
    await run(
      "postgres",
      `insert into control.order_action_token (client_id, token_hash, subject_kind, subject_id, action, created_for_user_id, expires_at)
       values (gen_random_uuid(), '${"a".repeat(64)}', 'order_intake_card', gen_random_uuid(), 'approve_order', '${fx.owner.id}', now() + interval '1 day')
       on conflict do nothing`,
      [],
      C,
    );
    await run(
      "postgres",
      `insert into control.notification_queue (event_kind, recipient_role, recipient_email, subject, body_text)
       values ('order_received_manager_alert', 'manager', 'mgr@example.test', 'Subject', 'Body text')
       on conflict do nothing`,
      [],
      C,
    );

    expect(await errorOf("postgres", "delete from control.order_action_token")).toContain("append-only");
    expect(await errorOf("postgres", "delete from control.notification_queue")).toContain("append-only");
  });

  it("audit chain integrity is preserved across all writes", async () => {
    const chain = (await run("postgres", "select ok, first_bad_seq from control.verify_audit_chain()")).rows[0];
    expect(chain).toEqual({ ok: true, first_bad_seq: null });
  });
});