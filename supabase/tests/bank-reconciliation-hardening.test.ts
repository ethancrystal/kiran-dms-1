/**
 * Bank Reconciliation Hardening Invariant Test
 * Verifies Maker != Checker (H-12) segregation of duties and candidate matching.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { approveSalon, fx, MANAGER, OWNER, REP_A, run, sqlstate, type Who } from "./helpers/db";

const C = { commit: true };
const id = () => randomUUID();
const one = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, C)).rows[0];

const SALON_TEST = id();
let PAYMENT_BY_MANAGER_ID: string;
let DEPOSIT_BY_MANAGER_ID: string;
let STATEMENT_LINE_1_ID: string;
let STATEMENT_LINE_2_ID: string;

let reconTerritoryId = "";

beforeAll(async () => {
  // Setup test territory and area
  const tId = id();
  reconTerritoryId = tId;
  const aId = id();
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [tId, `[Test] Recon T ${id().slice(0, 6)}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Recon Area A')", [aId, tId]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, tId]);

  // Create and approve salon
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.91, 67.11)", [
    SALON_TEST,
    "Recon Test Salon",
    aId,
  ]);
  await approveSalon(SALON_TEST);

  // Create an invoice for SALON_TEST so it owes money (50,000 Rs = 5,000,000 paisa)
  const rd = id();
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
  const ord = id();
  await one(
    "postgres",
    `insert into public.sales_order (id, client_id, salon_id, rep_id, rep_day_id, plan, delivery_mode, status, subtotal_paisa, total_paisa, confirmed_at)
     values ($1, gen_random_uuid(), $2, $3, $4, 'INST2', 'warehouse', 'confirmed', 5000000, 5000000, now())`,
    [ord, SALON_TEST, fx.repA.id, rd],
  );
  await one(
    "postgres",
    `insert into public.invoice (id, number, order_id, salon_id, rep_id, plan, subtotal_paisa, discount_paisa, total_paisa, issued_by, commission_rate_bp, issue_client_id, issued_at)
     values ($1, $2, $3, $4, $5, 'INST2', 5000000, 0, 5000000, $6, 0, gen_random_uuid(), now())`,
    [id(), `INV-26-${Math.floor(100000 + Math.random() * 900000)}`, ord, SALON_TEST, fx.repA.id, fx.manager.id],
  );

  // Setup bank transfer payment recorded by MANAGER
  const payRes = await one(MANAGER, "select (app.office_record_payment($1, $2, 4500000, 'Meezan Bank', $3)).payment_id as id", [
    id(),
    SALON_TEST,
    `UTR-TEST-${id().slice(0, 6)}`,
  ]);
  PAYMENT_BY_MANAGER_ID = payRes.id;

  // Seed office cash ledger
  await one(
    "postgres",
    "insert into public.cash_ledger_entry (holder_type, holder_id, direction, amount_paisa, source_type, source_id) values ('office', null, 'in', 10000000, 'handover', gen_random_uuid())",
  );

  // Record a bank deposit created by MANAGER
  const depRes = await one(
    MANAGER,
    "select (app.office_record_bank_deposit($1, 2000000, 'Meezan Bank', $2, (now() at time zone 'Asia/Karachi')::date::text, 'Recon Test Deposit')).id",
    [id(), `DEP-TEST-${id().slice(0, 6)}`],
  );
  DEPOSIT_BY_MANAGER_ID = depRes.id;

  // Import a statement with 2 unmatched lines
  const impRes = await one(
    OWNER,
    `select app.office_import_bank_statement('Meezan Bank', '0101-998877', 'recon_harden_test.csv', $1::jsonb) as res`,
    [
      JSON.stringify([
        {
          txn_date: "2026-11-28",
          description: "Online IBFT Salon Transfer",
          reference: "UTR-TEST-XYZ",
          amount_paisa: 4500000,
          balance_paisa: 14500000,
        },
        {
          txn_date: "2026-11-28",
          description: "Cash Deposit at Branch",
          reference: "DEP-TEST-XYZ",
          amount_paisa: 2000000,
          balance_paisa: 16500000,
        },
      ]),
    ],
  );

  const importId = impRes.res.import_id;
  const lines = (
    await run(OWNER, "select id, amount_paisa from public.bank_statement_line where import_id = $1 order by line_no asc", [
      importId,
    ])
  ).rows;
  STATEMENT_LINE_1_ID = lines[0].id;
  STATEMENT_LINE_2_ID = lines[1].id;

  // Unmatch lines so we can test manual matching and candidate finding
  await one(OWNER, "select app.office_unmatch_statement_line($1, 'Setup for manual test')", [STATEMENT_LINE_1_ID]);
  await one(OWNER, "select app.office_unmatch_statement_line($1, 'Setup for manual test')", [STATEMENT_LINE_2_ID]);
});

afterAll(async () => {
  if (reconTerritoryId) {
    await one(MANAGER, "select app.office_end_territory($1, $2, 'bank hardening tests finished')", [
      fx.repA.id,
      reconTerritoryId,
    ]);
  }
});

describe("Bank Reconciliation Hardening: Maker != Checker (H-12)", () => {
  it("forbids the recording manager from self-reconciling a payment (42501)", async () => {
    // MANAGER recorded PAYMENT_BY_MANAGER_ID, so MANAGER cannot match it
    const err = await sqlstate(MANAGER, "select app.office_match_statement_line($1, $2, null, 'Self-match attempt')", [
      STATEMENT_LINE_1_ID,
      PAYMENT_BY_MANAGER_ID,
    ]);
    expect(err).toBe("42501");
  });

  it("forbids the depositing manager from self-reconciling a bank deposit (42501)", async () => {
    // MANAGER created DEPOSIT_BY_MANAGER_ID, so MANAGER cannot match it
    const err = await sqlstate(MANAGER, "select app.office_match_statement_line($1, null, $2, 'Self-match attempt')", [
      STATEMENT_LINE_2_ID,
      DEPOSIT_BY_MANAGER_ID,
    ]);
    expect(err).toBe("42501");
  });

  it("allows another office actor (OWNER) to verify and match the payment", async () => {
    const res = await one(
      OWNER,
      "select app.office_match_statement_line($1, $2, null, 'Owner independent reconciliation') as res",
      [STATEMENT_LINE_1_ID, PAYMENT_BY_MANAGER_ID],
    );
    expect(res.res.status).toBe("manual_match");

    const line = await one(
      "postgres",
      "select status, matched_payment_id, matched_by from public.bank_statement_line where id = $1",
      [STATEMENT_LINE_1_ID],
    );
    expect(line.status).toBe("manual_match");
    expect(line.matched_payment_id).toBe(PAYMENT_BY_MANAGER_ID);
    expect(line.matched_by).toBe(fx.owner.id);
  });

  it("finds reconciliation candidates and identifies maker status", async () => {
    const candidatesRes = await one(MANAGER, "select app.office_find_reconciliation_candidates($1) as res", [
      STATEMENT_LINE_2_ID,
    ]);
    expect(candidatesRes.res.candidates).toBeDefined();
    expect(candidatesRes.res.candidates.length).toBeGreaterThan(0);

    const depositCandidate = candidatesRes.res.candidates.find((c: any) => c.candidate_id === DEPOSIT_BY_MANAGER_ID);
    expect(depositCandidate).toBeDefined();
    expect(depositCandidate.candidate_type).toBe("deposit");
    // MANAGER is the maker of this deposit
    expect(depositCandidate.is_maker).toBe(true);
    expect(depositCandidate.match_score).toBeGreaterThanOrEqual(50);
  });
});
