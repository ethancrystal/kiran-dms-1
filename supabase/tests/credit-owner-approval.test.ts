/**
 * B-05 / D-63: the owner's credit authority and the manager's maker-checker route.
 *
 *  - The owner may set or raise a salon limit to any amount (no hardcoded ceiling).
 *  - A manager beyond the configured share/monthly count does not change the limit: the request is
 *    routed to the owner's approval queue as a credit_override, with the owner as checker.
 *  - A manager within policy still applies directly (covered by the existing credit-rule suites).
 */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { fx, MANAGER, OWNER, REP_A, run, type Who } from "./helpers/db";

const id = () => randomUUID();
const one = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, { commit: true })).rows[0];

const AREA = id();
const SALON = id();

beforeAll(async () => {
  const territory = id();
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [territory, "[Test] Credit Approval Territory"]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, territory]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Credit Approval Area')", [AREA, territory]);
  await one(REP_A, "select app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.94, 67.14)", [
    SALON,
    "[Test] Credit Approval Salon",
    AREA,
  ]);
  await one(OWNER, "select app.owner_set_credit($1, 'CASH', 1000000, 'test baseline')", [SALON]);
});

describe("credit authority: owner any amount, manager to the owner", () => {
  it("routes a manager's beyond-policy raise to the owner and leaves the limit unchanged", async () => {
    const result = await one(MANAGER, "select app.office_credit_raise($1, 9000000, 'test beyond policy') r", [SALON]);
    expect(result.r.status).toBe("pending_approval");
    expect(result.r.request_id).toMatch(/^[0-9a-f-]{36}$/);

    const current = await one(OWNER, "select credit_limit_paisa from public.salon_credit where salon_id = $1", [SALON]);
    expect(Number(current.credit_limit_paisa)).toBe(1000000);

    const approvals = await run(
      MANAGER,
      "select id, kind, checker_role_required, status from control.approval_request where subject_id = $1 and kind = 'credit_override'",
      [SALON],
      { commit: true },
    );
    expect(approvals.rows).toHaveLength(1);
    expect(approvals.rows[0].checker_role_required).toBe("owner");
    expect(approvals.rows[0].status).toBe("pending");
  });

  it("lets the owner set a limit far above any policy ceiling", async () => {
    const result = await one(OWNER, "select app.office_credit_raise($1, 50000000, 'test owner any amount') r", [SALON]);
    expect(result.r.status).toBe("applied");

    const current = await one(OWNER, "select credit_limit_paisa from public.salon_credit where salon_id = $1", [SALON]);
    expect(Number(current.credit_limit_paisa)).toBe(50000000);
  });
});
