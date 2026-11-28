/**
 * Slice M6: the phone reveal cap (MJ, 2026-11-27, decision sheet item 1, option c; closes B-31 (b)).
 * doc 06 §4: a rep may reveal at most reveal.max_per_rep_day phone numbers per Karachi day. The next one
 * is refused and writes no log row. Office reveals are not capped and not logged.
 *
 * Each test changes the cap and reveals inside one rolled-back transaction, so no cap value and no logged
 * row is left behind for the next file; the one test that needs a committed row restores the cap first.
 * Fresh territories, created here and ended afterwards, the way salons.test.ts does it. Synthetic data only (H-03).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { errorOf, fx, MANAGER, OWNER, REP_A, REP_A_WRONG_DEVICE, REP_B, run, sqlstate, type Who } from "./helpers/db";

const C = { commit: true };
const id = () => randomUUID();
const tag = () => randomUUID().slice(0, 8);
const one = async (who: Who, sql: string, params: unknown[] = []) => (await run(who, sql, params, C)).rows[0];

const KEY = "reveal.max_per_rep_day";
const PHONE = "+920000004321";
const T1 = id(),
  T2 = id(),
  A1 = id(),
  A2 = id();
let S1: string; // rep A's salon, in T1
let S2: string; // rep B's salon, in T2

type Persona = "owner" | "manager" | "repA" | "repB";
type Step = [Persona | "postgres", string];
const AAL: Record<Persona, "aal1" | "aal2"> = { owner: "aal2", manager: "aal2", repA: "aal1", repB: "aal1" };
/** Run as one persona inside the open transaction, exactly as PostgREST does (helpers/db.ts). */
const as = (p: Step[0], sql: string) =>
  p === "postgres"
    ? `reset role;\n${sql}`
    : `reset role;
  select set_config('request.jwt.claims', '${JSON.stringify({ sub: fx[p].id, role: "authenticated", aal: AAL[p] })}', true),
         set_config('request.headers', '${JSON.stringify(AAL[p] === "aal1" ? { "x-kiran-device": fx[p].device } : {})}', true);
  set local role authenticated;
  ${sql}`;
/** Owner sets the cap, then n rep reveals, then a count marked so the reader can find it. */
const capReveals = (cap: string, reveals: number, who: Persona = "repA", salon?: string): Step[] => [
  ["owner", `select app.owner_set_config('${KEY}', '${cap}'::jsonb, 'reveal cap test change');`],
  ...Array.from({ length: reveals }, () => [who, `select app.reveal_phone('${salon ?? S1}');`] as Step),
  [
    "postgres",
    `select count(*)::int n, 'count' mark from control.phone_reveal
      where actor_id = '${fx[who].id}'
        and created_at >= (date_trunc('day', now() at time zone 'Asia/Karachi') at time zone 'Asia/Karachi');`,
  ],
];
type Row = Record<string, unknown>;
type Multi = Array<{ rows: Row[] }>;
/** The rows of every statement that selected a `mark`, in one rolled-back transaction (the audit-fixes shape). */
const tx = async (steps: Step[]) => {
  const res = (await run("postgres", steps.map(([who, sql]) => as(who, sql)).join("\n"))) as unknown as Multi;
  return Object.fromEntries(
    res.filter((r) => typeof r.rows?.[0]?.mark === "string").map((r) => [String(r.rows[0].mark), r.rows]),
  ) as Record<string, Row[]>;
};
/** The transaction's SQLSTATE, or null when every statement succeeded. */
const txCode = (steps: Step[]) => sqlstate("postgres", steps.map(([who, sql]) => as(who, sql)).join("\n"));
const txError = async (steps: Step[]) => {
  try {
    await run("postgres", steps.map(([who, sql]) => as(who, sql)).join("\n"));
    return null;
  } catch (e) {
    return (e as Error).message;
  }
};
const todayCount = async (actorId: string) =>
  Number(
    (
      await run(
        "postgres",
        `select count(*)::int n from control.phone_reveal where actor_id = $1
          and created_at >= (date_trunc('day', now() at time zone 'Asia/Karachi') at time zone 'Asia/Karachi')`,
        [actorId],
      )
    ).rows[0].n,
  );

const createSalon = (who: Who, sid: string, area: string) =>
  one(
    who,
    `select (app.create_salon($1, $2, 'ladies_parlor', $3, 'map_pin', null, 24.9, 67.1, 3,
             '[Test] Owner', $4, '[Test] first chit')).*`,
    [sid, `[Test] Salon ${tag()}`, area, PHONE],
  );

beforeAll(async () => {
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T1, `[Test] Territory 1 ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_territory($1, $2)", [T2, `[Test] Territory 2 ${tag()}`]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Area 1')", [A1, T1]);
  await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Area 2')", [A2, T2]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repA.id, T1]);
  await one(MANAGER, "select app.office_assign_territory($1, $2)", [fx.repB.id, T2]);
  S1 = id();
  S2 = id();
  await createSalon(REP_A, S1, A1);
  await createSalon(REP_B, S2, A2);
});

// Leave the reps' territories as other files expect them: end this file's assignments.
afterAll(async () => {
  await one(MANAGER, "select app.office_end_territory($1, $2, 'reveal cap tests finished')", [fx.repA.id, T1]);
  await one(MANAGER, "select app.office_end_territory($1, $2, 'reveal cap tests finished')", [fx.repB.id, T2]);
});

describe("the phone reveal cap (doc 06 §4, B-31 (b))", () => {
  it("the key is seeded at 20 and flagged [default-unconfirmed]; a rep cannot read it", async () => {
    const r = (await run("postgres", "select value, rep_visible, note from public.app_config where key = $1", [KEY])).rows[0];
    expect(r.value).toBe(20);
    expect(r.rep_visible).toBe(false);
    expect(String(r.note).startsWith("[default-unconfirmed]")).toBe(true);
    expect((await run(REP_A, "select key from public.app_config where key = $1", [KEY])).rows.length).toBe(0);
  });

  it("20 reveals succeed and each logs a row", async () => {
    // The script reaches its count only when all 20 reveals were allowed, and the count is 20 rows.
    expect(Number((await tx(capReveals("20", 20))).count[0].n)).toBe(20);
    expect(Number((await tx(capReveals("20", 19))).count[0].n)).toBe(19);
    // Each reveal returned the number itself: read one back from the same transaction.
    expect((await tx([["repA", `select app.reveal_phone('${S1}') p, 'phone' mark;`]])).phone[0].p).toBe(PHONE);
  });

  it("the 21st is refused with the database's words and a 42501 (rolled back, nothing kept)", async () => {
    expect(await txCode(capReveals("20", 21))).toBe("42501");
    expect(await txError(capReveals("20", 21))).toMatch(/daily limit reached/);
  });

  it("changing the key flips the behaviour", async () => {
    expect(Number((await tx(capReveals("2", 2))).count[0].n)).toBe(2);
    expect(await txCode(capReveals("2", 3))).toBe("42501");
    expect(Number((await tx(capReveals("3", 3))).count[0].n)).toBe(3);
    expect(await txCode(capReveals("0", 1))).toBe("42501");
  });
  it("a missing or malformed key is never unbounded: every rep reveal is refused", async () => {
    for (const bad of ["null", '"twenty"', "{}", "[]", "true", "-1"]) {
      expect(await txCode(capReveals(bad, 1)), bad).toBe("42501");
    }
    expect(await txError(capReveals('"twenty"', 1))).toMatch(/not configured/);
    // The key gone altogether.
    expect(
      await txCode([
        ["postgres", `delete from public.app_config where key = '${KEY}';`],
        ["repA", `select app.reveal_phone('${S1}');`],
      ]),
    ).toBe("42501");
  });

  it("a salon in another territory is still refused and not counted", async () => {
    expect(await errorOf(REP_A, "select app.reveal_phone($1)", [S2])).toMatch(/own territories/);
    expect(await errorOf(REP_B, "select app.reveal_phone($1)", [S1])).toMatch(/own territories/);
    // At a cap of 1, one allowed reveal of rep B's own salon, then rep A's: the territory refusal is
    // unchanged by the cap, and the count before it shows the refused attempt was never logged.
    const r = await tx([
      ["owner", `select app.owner_set_config('${KEY}', '1'::jsonb, 'reveal cap test change');`],
      ["repB", `select app.reveal_phone('${S2}');`],
      ["postgres", `select count(*)::int n, 'count' mark from control.phone_reveal where actor_id = '${fx.repB.id}';`],
    ]);
    expect(Number(r.count[0].n)).toBe(1);
    expect(await txError(capReveals("1", 1, "repB", S1))).toMatch(/own territories/);
  });

  it("anonymous and an unapproved device are refused", async () => {
    expect(await sqlstate("anon", "select app.reveal_phone($1)", [S1])).toBe("42501");
    expect(await sqlstate(REP_A_WRONG_DEVICE, "select app.reveal_phone($1)", [S1])).toBe("42501");
    expect(await errorOf(REP_A_WRONG_DEVICE, "select app.reveal_phone($1)", [S1])).toMatch(/not approved/);
  });

  it("office reveals are uncapped and unlogged, at a cap of 0", async () => {
    for (const office of ["owner", "manager"] as const) {
      const r = await tx([
        ["owner", `select app.owner_set_config('${KEY}', '0'::jsonb, 'reveal cap test change');`],
        [office, `select app.reveal_phone('${S1}') p, 'phone' mark;`],
        ["postgres", `select count(*)::int n, 'count' mark from control.phone_reveal where actor_id = '${fx[office].id}';`],
      ]);
      expect(r.phone[0].p, office).toBe(PHONE);
      expect(Number(r.count[0].n), office).toBe(0);
    }
  });

  it("only the owner sets the cap", async () => {
    expect(await errorOf(MANAGER, "select app.owner_set_config($1, '5'::jsonb, 'not the owner')", [KEY])).toMatch(/owner only/);
    expect(
      (await run(OWNER, "select value from app.owner_set_config($1, '5'::jsonb, 'reveal cap test change')", [KEY])).rows[0].value,
    ).toBe(5);
  });

  // Last, because it is the one test that keeps a row: a refused reveal must not be the row that is kept.
  it("committed: one allowed reveal is logged, the refused one after it is not, and the cap resets", async () => {
    await one(OWNER, "select app.owner_set_config($1, '1'::jsonb, 'reveal cap test change')", [KEY]);
    try {
      const before = await todayCount(fx.repB.id);
      expect((await run(REP_B, "select app.reveal_phone($1) p", [S2], C)).rows[0].p).toBe(PHONE);
      expect(await errorOf(REP_B, "select app.reveal_phone($1)", [S2])).toMatch(/daily limit reached/);
      expect((await todayCount(fx.repB.id)) - before).toBe(1);
    } finally {
      await one(OWNER, "select app.owner_set_config($1, '20'::jsonb, 'reveal cap test reset')", [KEY]);
    }
  });
});
