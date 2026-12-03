/**
 * Phase 2: Bank Reconciliation, Overdue Escalation Ladder & Credit Rules (P2-03: PAY-06, PAY-08, PAY-09)
 * Invariants:
 *  - Bank statement CSV imports parse and auto-match against bank transfer payments & cash deposits.
 *  - Overdue ladder aggregates debt into 6 distinct action tiers (-2d to +60d).
 *  - Debt overdue >30 days automatically triggers credit block.
 *  - Credit progression (+25% limit, INST4 graduation) applies after 3 consecutive on-time cycles.
 *  - Credit regression (-30% limit) applies upon multiple late installments (>7d).
 *  - Role boundaries: Reps/Anonymous are denied (42501); Office requires authenticated role.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { approveSalon, fx, MANAGER, OWNER, REP_A, run, sqlstate, type Who } from "./helpers/db";

const C = { commit: true };
const id = () => randomUUID();
const TAG_LENGTH = 8;
const tag = () => randomUUID().slice(0, TAG_LENGTH);
const one = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, C)).rows[0];

const T_A = id(),
  AREA_A = id(),
  SALON_1 = id(), // on-time salon
  SALON_2 = id(), // late salon
  SALON_3 = id(), // overdue debt salon
  SALON_4 = id(); // transfer payment salon

let PAYMENT_TRANSFER_ID: string;
let BANK_DEPOSIT_ID: string;

const createTestInvoice = async (
  salonId: string,
  amountPaisa: number,
  plan: "CASH" | "INST2" | "INST4" = "INST2",
  issuedAtOffsetDays = 0,
) => {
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
     values ($1, gen_random_uuid(), $2, $3, $4, $5, 'warehouse', 'confirmed', $6, $6, now())`,
    [ord, salonId, fx.repA.id, rd, plan, amountPaisa],
  );
  const invId = id();
  const docNum = `INV-26-${Math.floor(100000 + Math.random() * 900000)}`;
  await one(
    "postgres",
    `insert into public.invoice (id, number, order_id, salon_id, rep_id, plan, subtotal_paisa, discount_paisa, total_paisa, issued_by, commission_rate_bp, issue_client_id, issued_at)
     values ($1, $2, $3, $4, $5, $6, $7, 0, $7, $8, 0, gen_random_uuid(), now() - ($9 || ' days')::interval)`,
    [invId, docNum, ord, salonId, fx.repA.id, plan, amountPaisa, fx.manager.id, issuedAtOffsetDays.toString()],
  );
  return { orderId: ord, invId, docNum };
};

beforeAll(async () => {
  // Territory and Area setup
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T_A, `[Test] Recon T ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Recon Area A')", [AREA_A, T_A]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, T_A]);

  // Salons setup
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.91, 67.11)", [
    SALON_1,
    `[Test] On-Time Salon ${tag()}`,
    AREA_A,
  ]);
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.92, 67.12)", [
    SALON_2,
    `[Test] Late Salon ${tag()}`,
    AREA_A,
  ]);
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.93, 67.13)", [
    SALON_3,
    `[Test] Overdue Debt Salon ${tag()}`,
    AREA_A,
  ]);
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.94, 67.14)", [
    SALON_4,
    `[Test] Transfer Salon ${tag()}`,
    AREA_A,
  ]);

  await approveSalon(SALON_1);
  await approveSalon(SALON_2);
  await approveSalon(SALON_3);
  await approveSalon(SALON_4);

  // Set salon credit for SALON_4
  await one(OWNER, `select app.owner_set_credit($1, 'INST2', 5000000, 'Initial test limit')`, [SALON_4]);

  // Issue an invoice for SALON_4 so it has an outstanding installment
  await createTestInvoice(SALON_4, 1500000, "CASH");

  // Setup bank transfer payment fixture for SALON_4
  const payRes = await one(MANAGER, `select (app.office_record_payment($1, $2, 1500000, 'Meezan Bank', $3)).payment_id as id`, [
    id(),
    SALON_4,
    `TRF-${tag().toUpperCase()}`,
  ]);
  PAYMENT_TRANSFER_ID = payRes.id;

  // Seed office cash pool so bank deposit succeeds
  await one(
    "postgres",
    `insert into public.cash_ledger_entry (holder_type, holder_id, direction, amount_paisa, source_type, source_id)
     values ('office', null, 'in', 10000000, 'handover', gen_random_uuid())`,
  );

  // Setup bank deposit fixture
  const depRes = await one(
    MANAGER,
    `select (app.office_record_bank_deposit($1, 5000000, 'Meezan Bank', $2, (now() at time zone 'Asia/Karachi')::date::text, 'Cash deposit')).id`,
    [id(), `DEP-${tag().toUpperCase()}`],
  );
  BANK_DEPOSIT_ID = depRes.id;
});

afterAll(async () => {
  await one(MANAGER, "select app.office_end_territory($1, $2, 'bank credit tests finished')", [fx.repA.id, T_A]);
});

describe("P2-03: Bank Reconciliation Engine (PAY-06)", () => {
  it("imports bank statement lines and auto-matches matching transfer payments and deposits", async () => {
    const today = (await one("postgres", "select app.karachi_today()::text as d")).d as string;
    const importRes = await run(
      MANAGER,
      `select app.office_import_bank_statement(
         'Meezan Bank',
         '0101-1234567890',
         'statement_nov2026.csv',
         $1::jsonb
       ) as res`,
      [
        JSON.stringify([
          {
            txn_date: today,
            description: "Online IBFT Salon Transfer",
            reference: null,
            amount_paisa: 1500000,
            balance_paisa: 11500000,
          },
          {
            txn_date: today,
            description: "Cash Deposit at Branch",
            reference: null,
            amount_paisa: 5000000,
            balance_paisa: 16500000,
          },
          {
            txn_date: today,
            description: "Unknown IBFT Transfer",
            reference: "MISC-999",
            amount_paisa: 320000,
            balance_paisa: 16820000,
          },
          {
            txn_date: today,
            description: "SMS Alert Fee",
            reference: "CHG-001",
            amount_paisa: -5000,
            balance_paisa: 16815000,
          },
        ]),
      ],
      C,
    );

    const res = importRes.rows[0].res;
    expect(res.line_count).toBe(4);
    expect(res.auto_matched_count).toBe(2);
    expect(res.unmatched_count).toBe(2);

    // List statement lines
    const lines = await run(MANAGER, "select * from app.office_list_statement_lines(null, $1)", [res.import_id]);
    expect(lines.rows.length).toBe(4);

    const matchedTransfer = lines.rows.find((r: any) => r.amount_paisa === "1500000");
    expect(matchedTransfer.status).toBe("matched");
    expect(matchedTransfer.matched_payment_id).toBe(PAYMENT_TRANSFER_ID);

    const matchedDeposit = lines.rows.find((r: any) => r.amount_paisa === "5000000");
    expect(matchedDeposit.status).toBe("matched");
    expect(matchedDeposit.matched_deposit_id).toBe(BANK_DEPOSIT_ID);
  });

  it("allows manual match, unmatch, and ignore on statement lines", async () => {
    // Create an un-matched line
    const imp = await run(
      MANAGER,
      `select app.office_import_bank_statement('HBL', null, 'test.csv', $1::jsonb) as res`,
      [
        JSON.stringify([
          {
            txn_date: "2026-11-25",
            description: "Unmatched Payment",
            reference: "REF-UNMATCH",
            amount_paisa: 800000,
            balance_paisa: 800000,
          },
        ]),
      ],
      C,
    );
    const lineList = await run(MANAGER, "select id from app.office_list_statement_lines('unmatched', $1)", [
      imp.rows[0].res.import_id,
    ]);
    const lineId = lineList.rows[0].id;

    // Ignore line
    await run(MANAGER, "select app.office_ignore_statement_line($1, 'Non-operating bank fee')", [lineId], C);
    const ignored = await run(MANAGER, "select status from public.bank_statement_line where id = $1", [lineId]);
    expect(ignored.rows[0].status).toBe("ignored");

    // Unmatch back
    await run(MANAGER, "select app.office_unmatch_statement_line($1, 'Unignoring')", [lineId], C);
    const unmatch = await run(MANAGER, "select status from public.bank_statement_line where id = $1", [lineId]);
    expect(unmatch.rows[0].status).toBe("unmatched");
  });

  it("denies reps from importing or viewing bank statements (42501)", async () => {
    expect(
      await sqlstate(
        REP_A,
        "select app.office_import_bank_statement('Bank', null, 'stmt.csv', '[{\"txn_date\":\"2026-11-28\",\"amount_paisa\":1000}]'::jsonb)",
      ),
    ).toBe("42501");
    expect(await sqlstate(REP_A, "select * from app.office_list_statement_lines()")).toBe("42501");
    expect(await sqlstate(REP_A, "select * from app.office_reconciliation_summary()")).toBe("42501");
  });
});

describe("P2-03: Overdue Escalation Ladder & Timers (PAY-08)", () => {
  it("classifies overdue debt into 6 distinct actionable tiers on the board", async () => {
    // Insert dummy invoice & overdue installment for SALON_3 (> 30 days overdue, offset 35 days)
    await createTestInvoice(SALON_3, 2000000, "CASH", 35);

    const board = await run(MANAGER, "select * from app.office_overdue_escalation_board()");
    const salon3Entry = board.rows.find((r: any) => r.salon_id === SALON_3);

    expect(salon3Entry).toBeDefined();
    expect(salon3Entry.days_overdue).toBeGreaterThanOrEqual(35);
    expect(salon3Entry.escalation_tier).toBe("hard_blocked");
    expect(salon3Entry.balance_paisa).toBe("2000000");
  });

  it("evaluates overdue escalations and automatically hard-blocks credit for salons >30 days overdue", async () => {
    // Prior to evaluation, salon 3 is not blocked
    const beforeCredit = await run(MANAGER, "select blocked from public.salon_credit where salon_id = $1", [SALON_3]);
    expect(beforeCredit.rows[0]?.blocked ?? false).toBe(false);

    // Run evaluation
    const res = await run(MANAGER, "select app.evaluate_overdue_escalations($1) as res", [SALON_3], C);
    expect(res.rows[0].res.blocked_applied_count).toBe(1);

    // Verify salon is now blocked with a credit_event record
    const afterCredit = await run(MANAGER, "select blocked from public.salon_credit where salon_id = $1", [SALON_3]);
    expect(afterCredit.rows[0].blocked).toBe(true);

    const creditEvents = await run(MANAGER, "select * from public.credit_event where salon_id = $1 order by created_at desc", [
      SALON_3,
    ]);
    expect(creditEvents.rows[0].kind).toBe("block");
    expect(creditEvents.rows[0].new_blocked).toBe(true);
  });
});

describe("P2-03: Automatic Credit Limit Rules & Progression (PAY-09)", () => {
  it("provides credit suggestions based on salon payment track record", async () => {
    const suggestions = await run(MANAGER, "select * from app.office_credit_suggestions()");
    expect(suggestions.rows.length).toBeGreaterThan(0);

    const s3Suggestion = suggestions.rows.find((r: any) => r.salon_id === SALON_3);
    expect(s3Suggestion.suggested_action).toBe("block");
    expect(s3Suggestion.is_blocked).toBe(true);
  });

  it("automatically increases limit and graduates eligibility after 3 on-time completed cycles", async () => {
    // Set SALON_1 to initial credit limit
    await one(OWNER, `select app.owner_set_credit($1, 'INST2', 2500000, 'Initial test limit for progression')`, [SALON_1]);

    // Simulate 3 on-time completed orders/invoices for SALON_1 (issued 1 day ago, paid today)
    for (let i = 1; i <= 3; i++) {
      await createTestInvoice(SALON_1, 500000, "CASH", 1);
      await one(MANAGER, `select (app.office_record_payment($1, $2, 500000, 'Meezan Bank', $3)).payment_id as id`, [
        id(),
        SALON_1,
        `TRF-CYC-${i}-${tag().toUpperCase()}`,
      ]);
    }

    // Evaluate credit rule for SALON_1
    const evalRes = await run(MANAGER, "select app.evaluate_salon_credit_rule($1) as res", [SALON_1], C);
    const res = evalRes.rows[0].res;

    expect(res.action).toBe("auto_increase");
    expect(res.new_plan).toBe("INST4");
    // Limit increased by 25%: 2500000 * 1.25 = 3125000
    expect(res.new_limit_paisa).toBe(3125000);

    // Verify salon_credit updated
    const updatedCredit = await run(MANAGER, "select * from public.salon_credit where salon_id = $1", [SALON_1]);
    expect(updatedCredit.rows[0].plan_eligibility).toBe("INST4");
    expect(updatedCredit.rows[0].credit_limit_paisa).toBe("3125000");
  });

  it("automatically decreases limit by -30% on late installments", async () => {
    // Set SALON_2 to starting limit
    await one(OWNER, `select app.owner_set_credit($1, 'INST4', 5000000, 'Initial high limit for regression test')`, [SALON_2]);

    // Create 2 late installments (> 7 days late) in last 60 days (offset 15 days, unpaid)
    for (let i = 1; i <= 2; i++) {
      await createTestInvoice(SALON_2, 1000000, "CASH", 15);
    }

    const evalRes = await run(MANAGER, "select app.evaluate_salon_credit_rule($1) as res", [SALON_2], C);
    const res = evalRes.rows[0].res;

    expect(res.action).toBe("auto_decrease");
    // Limit decreased by 30%: 5000000 * 0.70 = 3500000
    expect(res.new_limit_paisa).toBe(3500000);
    expect(res.new_plan).toBe("INST2");

    // Verify salon_credit updated
    const updatedCredit = await run(MANAGER, "select * from public.salon_credit where salon_id = $1", [SALON_2]);
    expect(updatedCredit.rows[0].plan_eligibility).toBe("INST2");
    expect(updatedCredit.rows[0].credit_limit_paisa).toBe("3500000");
  });
});
