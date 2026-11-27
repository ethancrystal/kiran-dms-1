/**
 * Visit contact person and salon follow-ups (migration 20261127110000, minimal scope M5; PIP-02, PIP-09,
 * H-06, H-08, H-13, H-14, H-17; plan docs/plans/in-progress/2026-11-27-minimal-coherent-scope.md section 4).
 *
 * Two fresh reps (G and H) are made here, each with its own territory and salon, so repA's and repB's
 * days are left as visits.test.ts and the other files expect them. Committed: those reps, their
 * territories, the salons, their check-ins and the follow-ups the flow tests write; everything else
 * runs in one rolled-back transaction per statement. The territories are ended in afterAll.
 *
 * A rep is impersonated with the same settings the request path uses (request.jwt.claims and the
 * x-kiran-device header, then SET LOCAL ROLE authenticated), so RLS and the gates run as they do for a
 * real signed-in rep, never as the database owner.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fx, MANAGER, MANAGER_AAL1, OWNER, run, sqlstate } from "./helpers/db";
import { claims } from "./setup/fixtures";

const C = { commit: true };
const DENIED = "42501";
const BAD_INPUT = "22023";
const REPLAY_CHANGED = "23505";
const CHECK_VIOLATION = "23514";
const PIN = { lat: 24.9, lng: 67.1 };
const TAG_LENGTH = 8;
const CONTACT_MAX = 120;
const NOTE_MAX = 500;
const READ_CAP = 50;
// app.my_follow_ups and app.office_follow_ups return exactly these columns, in this order.
const READ_COLUMNS = ["id", "salon_id", "salon_name", "area_name", "due_on", "note", "set_by", "created_at", "updated_at"];

const id = () => randomUUID();
const tag = () => randomUUID().slice(0, TAG_LENGTH);
const one = async (who: Parameters<typeof run>[0], sql: string, params: unknown[] = []) =>
  (await run(who, sql, params, C)).rows[0];

type Rep = { id: string; device: string; name: string; phone: string };
type Row = Record<string, unknown>;
type Multi = Array<{ rows: Row[] }>;
const phone = () => `+92000${String(Math.floor(Math.random() * 10_000_000)).padStart(7, "0")}`;
const repG: Rep = { id: id(), device: `dev-${id()}`, name: `[Test] Rep G follow-up ${tag()}`, phone: phone() };
const repH: Rep = { id: id(), device: `dev-${id()}`, name: `[Test] Rep H follow-up ${tag()}`, phone: phone() };

const T_G = id(),
  T_H = id(),
  AREA_G = id(),
  AREA_H = id();
const S_G = id(),
  S_H = id();
const CONTACT = "Ayesha at the counter";
const OTHER_CONTACT = "Bilal the owner";
const NOTE = "bring the shade card";

/** The settings a request from this rep carries, then the role, then the statement. */
const script = (rep: Rep, sql: string, device: string = rep.device) => `
  select set_config('request.jwt.claims', '${claims(rep.id, "aal1")}', true),
         set_config('request.headers', '${JSON.stringify({ "x-kiran-device": device })}', true);
  set local role authenticated;
  ${sql}`;
const rowsOf = (r: unknown): Row[] => {
  const a = r as Multi | { rows: Row[] };
  return Array.isArray(a) ? (a.at(-1)?.rows ?? []) : a.rows;
};
// asRep commits (like one()): the file reads its own writes back under postgres across statements,
// and a write inside a rolled-back transaction is invisible to every later statement and test.
const asRep = async (rep: Rep, sql: string, device?: string) => rowsOf(await run("postgres", script(rep, sql, device), [], C));
const repCode = async (rep: Rep, sql: string, device?: string) => {
  try {
    await run("postgres", script(rep, sql, device));
    return null;
  } catch (e) {
    return (e as { code?: string }).code ?? "unknown";
  }
};
const repError = async (rep: Rep, sql: string, device?: string) => {
  try {
    await run("postgres", script(rep, sql, device));
    return null;
  } catch (e) {
    return (e as Error).message;
  }
};
const logVisit = (rep: Rep, cid: string, salon: string, contact: string | null) =>
  asRep(
    rep,
    `select (app.log_visit('${cid}', '${salon}', 'intro', ${PIN.lat}, ${PIN.lng}, now(), null, false, ${contact ? `'${contact}'` : "null"})).*`,
  );
/** The action and actor recorded under a request key. */
const keysOf = async (cid: string) =>
  (await run("postgres", "select action, actor_id from control.follow_up_request where client_id = $1", [cid])).rows;
// app.karachi_today() is not granted to authenticated (migration 20261028070000), so the day is
// read once under postgres and passed into the persona queries as a date literal.
let karachiDay = "";
const dueIn = (days: number) => `'${karachiDay}'::date + ${days}`;

beforeAll(async () => {
  karachiDay = ((await run("postgres", "select app.karachi_today()::text d")).rows[0] as { d: string }).d;
  for (const [rep, t, area, salon] of [
    [repG, T_G, AREA_G, S_G],
    [repH, T_H, AREA_H, S_H],
  ] as const) {
    await run("postgres", "insert into auth.users (id, email) values ($1, $2)", [rep.id, `rep.${tag()}@example.test`], C);
    await one(OWNER, "select app.owner_create_user($1, $2, 'rep'::public.app_role, $3)", [rep.id, rep.name, rep.phone]);
    const registered = rowsOf(
      await run("postgres", script(rep, `select (app.register_device('${rep.device}', 'android', 'test phone')).id as d`), [], C),
    );
    await one(MANAGER, "select app.approve_device($1, 'fixture')", [registered[0].d]);
    await one(MANAGER, "select app.office_upsert_territory($1, $2)", [t, `[Test] Follow-up ${tag()}`]);
    await one(MANAGER, "select app.office_upsert_area($1, $2, '[Test] Follow-up area')", [area, t]);
    await one(MANAGER, "select app.office_assign_territory($1, $2)", [rep.id, t]);
    await one(MANAGER, "select app.create_salon($1, $2, 'mens_salon', $3, 'manual', null, $4, $5)", [
      salon,
      `[Test] Follow-up salon ${tag()}`,
      area,
      PIN.lat,
      PIN.lng,
    ]);
    // One open day each, so a refusal below is the territory one and not the check-in one.
    await run("postgres", script(rep, "select (app.rep_check_in('[]'::jsonb, 24.9, 67.1, now())).id"), [], C);
  }
});

afterAll(async () => {
  for (const rep of [repG, repH])
    await one(MANAGER, "select app.office_end_territory($1, $2, 'follow-up tests finished')", [rep.id, rep === repG ? T_G : T_H]);
});

describe("a visit records who the rep spoke to (PIP-02)", () => {
  it("the contact person is stored as typed, trimmed, and returned with the visit to the rep and the office", async () => {
    const v = (await logVisit(repG, id(), S_G, `  ${CONTACT}  `))[0];
    expect(v.contact_person).toBe(CONTACT);
    expect((await run("postgres", "select contact_person from public.visit where id = $1", [v.id])).rows).toEqual([
      { contact_person: CONTACT },
    ]);
    expect((await asRep(repG, `select contact_person from app.salon_visits('${S_G}')`)).map((r) => r.contact_person)).toEqual([
      CONTACT,
    ]);
    expect((await run(MANAGER, "select contact_person from app.salon_visits($1)", [S_G])).rows).toEqual([
      { contact_person: CONTACT },
    ]);
  });

  it("a visit without a name stores null; a name of blank characters is no name", async () => {
    expect((await logVisit(repG, id(), S_G, null))[0].contact_person).toBeNull();
    expect((await logVisit(repG, id(), S_G, "   "))[0].contact_person).toBeNull();
  });

  it("a replay with the same name returns the same visit; another name, or a name where there was none, is refused", async () => {
    const cid = id();
    const first = (await logVisit(repG, cid, S_G, CONTACT))[0];
    expect((await logVisit(repG, cid, S_G, CONTACT))[0].id).toBe(first.id);
    expect(
      await repCode(
        repG,
        `select app.log_visit('${cid}', '${S_G}', 'intro', 24.9, 67.1, now(), null, false, '${OTHER_CONTACT}')`,
      ),
    ).toBe(REPLAY_CHANGED);
    expect(
      await repError(
        repG,
        `select app.log_visit('${cid}', '${S_G}', 'intro', 24.9, 67.1, now(), null, false, '${OTHER_CONTACT}')`,
      ),
    ).toMatch(/different content/);
    // The visit that carries no name: a replay that brings one is refused too, so a name is never dropped.
    const bare = (await logVisit(repG, id(), S_G, null))[0];
    expect(
      await repCode(
        repG,
        `select app.log_visit('${bare.client_id}', '${S_G}', 'intro', 24.9, 67.1, now(), null, false, '${CONTACT}')`,
      ),
    ).toBe(REPLAY_CHANGED);
    expect((await run("postgres", "select count(*)::int n from public.visit where client_id = $1", [cid])).rows[0].n).toBe(1);
    // The eight-argument call still exists: the name is the last parameter and is optional.
    expect(await repCode(repG, `select app.log_visit('${id()}', '${S_G}', 'intro', 24.9, 67.1, now(), null, false)`)).toBeNull();
  });

  it("a name of more than 120 characters is refused by the column's check", async () => {
    const long = "n".repeat(CONTACT_MAX + 1);
    expect(
      await repCode(repG, `select app.log_visit('${id()}', '${S_G}', 'intro', 24.9, 67.1, now(), null, false, '${long}')`),
    ).toBe(CHECK_VIOLATION);
    expect((await logVisit(repG, id(), S_G, "n".repeat(CONTACT_MAX)))[0].contact_person).toHaveLength(CONTACT_MAX);
  });
});

describe("a rep sets, reschedules and closes a follow-up for its own salon", () => {
  const setCid = id(),
    rescheduleCid = id(),
    closeCid = id();
  let followUpId: string;
  let firstDue: string;

  it("set: the row is the caller's (set_by from the session) and the day is the one asked for", async () => {
    const f = (await asRep(repG, `select (app.set_follow_up('${setCid}', '${S_G}', ${dueIn(3)}, '${NOTE}')).*`))[0];
    followUpId = f.id as string;
    firstDue = f.due_on as string;
    expect(f.set_by).toBe(repG.id);
    expect(f.closed_on).toBeNull();
    expect(f.note).toBe(NOTE);
    expect(await keysOf(setCid)).toEqual([{ action: "set", actor_id: repG.id }]);
    expect(
      (
        await run("postgres", "select due_on = app.karachi_today() + 3 ok from public.salon_follow_up where id = $1", [
          followUpId,
        ])
      ).rows[0].ok,
    ).toBe(true);
  });

  it("reschedule moves the day; close stamps today's Karachi day", async () => {
    const moved = (await asRep(repG, `select (app.reschedule_follow_up('${rescheduleCid}', '${followUpId}', ${dueIn(5)})).*`))[0];
    expect(moved.id).toBe(followUpId);
    expect(moved.due_on).not.toBe(firstDue);
    expect(moved.closed_on).toBeNull();
    expect(await keysOf(rescheduleCid)).toEqual([{ action: "reschedule", actor_id: repG.id }]);
    const closed = (await asRep(repG, `select (app.close_follow_up('${closeCid}', '${followUpId}')).*`))[0];
    expect(closed.id).toBe(followUpId);
    expect(closed.closed_on).toEqual((await run("postgres", "select app.karachi_today() d")).rows[0].d);
    expect(await keysOf(closeCid)).toEqual([{ action: "close", actor_id: repG.id }]);
  });

  it("a replay of each write returns the same row and adds nothing; the same key with other facts is refused", async () => {
    // The three requests are replayed after the row was closed: each returns the row as it is now.
    const replayedSet = (await asRep(repG, `select (app.set_follow_up('${setCid}', '${S_G}', ${dueIn(3)}, '${NOTE}')).*`))[0];
    const replayedReschedule = (
      await asRep(repG, `select (app.reschedule_follow_up('${rescheduleCid}', '${followUpId}', ${dueIn(5)})).*`)
    )[0];
    const replayedClose = (await asRep(repG, `select (app.close_follow_up('${closeCid}', '${followUpId}')).*`))[0];
    expect([replayedSet.id, replayedReschedule.id, replayedClose.id]).toEqual([followUpId, followUpId, followUpId]);
    expect(replayedClose.closed_on).not.toBeNull();
    expect(
      (await run("postgres", "select count(*)::int n from public.salon_follow_up where salon_id = $1", [S_G])).rows[0].n,
    ).toBe(1);
    expect(
      (await run("postgres", "select count(*)::int n from control.follow_up_request where follow_up_id = $1", [followUpId]))
        .rows[0].n,
    ).toBe(3);
    // Other facts under a used key: refused, and the row is not touched.
    expect(await repCode(repG, `select app.set_follow_up('${setCid}', '${S_G}', ${dueIn(9)}, '${NOTE}')`)).toBe(REPLAY_CHANGED);
    expect(await repCode(repG, `select app.set_follow_up('${setCid}', '${S_H}', ${dueIn(3)}, '${NOTE}')`)).toBe(REPLAY_CHANGED);
    expect(await repCode(repG, `select app.reschedule_follow_up('${rescheduleCid}', '${followUpId}', ${dueIn(9)})`)).toBe(
      REPLAY_CHANGED,
    );
    // Another actor with the same key is refused as well.
    expect(await sqlstate(MANAGER, "select app.close_follow_up($1, $2)", [closeCid, followUpId])).toBe(REPLAY_CHANGED);
    expect(
      (
        await run("postgres", "select due_on, closed_on is not null closed from public.salon_follow_up where id = $1", [
          followUpId,
        ])
      ).rows[0],
    ).toEqual({
      due_on: replayedClose.due_on,
      closed: true,
    });
  });

  it("a closed follow-up is final: it cannot be rescheduled, and closing it again changes nothing", async () => {
    expect(await repCode(repG, `select app.reschedule_follow_up('${id()}', '${followUpId}', ${dueIn(7)})`)).toBe(DENIED);
    expect(await repError(repG, `select app.reschedule_follow_up('${id()}', '${followUpId}', ${dueIn(7)})`)).toMatch(
      /closed follow-up cannot be rescheduled/,
    );
    expect(await sqlstate(MANAGER, `select app.reschedule_follow_up($1, $2, ${dueIn(7)})`, [id(), followUpId])).toBe(DENIED);
    const again = (await asRep(repG, `select (app.close_follow_up('${id()}', '${followUpId}')).*`))[0];
    expect(again.closed_on).not.toBeNull();
    expect(
      (
        await run("postgres", "select count(*)::int n from public.salon_follow_up where id = $1 and closed_on is null", [
          followUpId,
        ])
      ).rows[0].n,
    ).toBe(0);
    // No application role can clear closed_on by writing the table.
    expect(await repCode(repG, `update public.salon_follow_up set closed_on = null where id = '${followUpId}'`)).toBe(DENIED);
    expect(await sqlstate(MANAGER, "update public.salon_follow_up set closed_on = null where id = $1", [followUpId])).toBe(
      DENIED,
    );
  });

  it("an open follow-up rescheduled to the day it already has changes nothing", async () => {
    const cid = id();
    const f = (await asRep(repG, `select (app.set_follow_up('${cid}', '${S_G}', ${dueIn(4)}, null)).*`))[0];
    const same = (await asRep(repG, `select (app.reschedule_follow_up('${id()}', '${f.id}', ${dueIn(4)})).*`))[0];
    expect(same.due_on).toEqual(f.due_on);
    expect(same.updated_at).toEqual(f.updated_at);
    expect(await keysOf(cid)).toEqual([{ action: "set", actor_id: repG.id }]);
  });
});

describe("follow-ups: who is refused", () => {
  const cid = id();
  let gFollowUp: string;

  it("a rep of another territory is refused set, reschedule and close, and reads nothing of that salon", async () => {
    gFollowUp = (await asRep(repG, `select (app.set_follow_up('${cid}', '${S_G}', ${dueIn(6)}, 'ours')).*`))[0].id as string;
    expect(await repCode(repH, `select app.set_follow_up('${id()}', '${S_G}', ${dueIn(6)}, 'theirs')`)).toBe(DENIED);
    expect(await repError(repH, `select app.set_follow_up('${id()}', '${S_G}', ${dueIn(6)}, 'theirs')`)).toMatch(
      /own territories/,
    );
    expect(await repCode(repH, `select app.reschedule_follow_up('${id()}', '${gFollowUp}', ${dueIn(8)})`)).toBe(DENIED);
    expect(await repCode(repH, `select app.close_follow_up('${id()}', '${gFollowUp}')`)).toBe(DENIED);
    // An unknown id gets the same words for a rep, so an id proves nothing.
    expect(await repError(repH, `select app.close_follow_up('${id()}', '${id()}')`)).toMatch(/own territories/);
    expect(
      (await run("postgres", "select due_on, closed_on from public.salon_follow_up where id = $1", [gFollowUp])).rows[0]
        .closed_on,
    ).toBeNull();
    expect((await asRep(repH, `select id from app.my_follow_ups()`)).map((r) => r.id)).not.toContain(gFollowUp);
  });

  it("anonymous, an unapproved phone, a rep without an open day and the office without TOTP are refused", async () => {
    for (const sql of [
      `select app.set_follow_up('${id()}', '${S_G}', ${dueIn(6)})`,
      `select app.reschedule_follow_up('${id()}', '${gFollowUp}', ${dueIn(6)})`,
      `select app.close_follow_up('${id()}', '${gFollowUp}')`,
      "select * from app.my_follow_ups()",
      "select * from app.office_follow_ups(null)",
    ]) {
      expect(await sqlstate("anon", sql), sql).toBe(DENIED);
    }
    expect(await sqlstate("service_role", `select app.set_follow_up('${id()}', '${S_G}', ${dueIn(6)})`)).toBe(DENIED);
    expect(await repCode(repG, `select app.set_follow_up('${id()}', '${S_G}', ${dueIn(6)})`, "dev-not-approved-0000")).toBe(
      DENIED,
    );
    expect(
      await repCode(repG, `select app.reschedule_follow_up('${id()}', '${gFollowUp}', ${dueIn(6)})`, "dev-not-approved-0000"),
    ).toBe(DENIED);
    expect(await repCode(repG, `select app.close_follow_up('${id()}', '${gFollowUp}')`, "dev-not-approved-0000")).toBe(DENIED);
    expect(await sqlstate(MANAGER_AAL1, `select app.set_follow_up('${id()}', '${S_G}', ${dueIn(6)})`)).toBe(DENIED);
    expect(await sqlstate(MANAGER_AAL1, `select app.reschedule_follow_up($1, $2, ${dueIn(6)})`, [id(), gFollowUp])).toBe(DENIED);
    expect(await sqlstate(MANAGER_AAL1, "select app.close_follow_up($1, $2)", [id(), gFollowUp])).toBe(DENIED);
    expect(await sqlstate(MANAGER_AAL1, "select * from app.office_follow_ups(null)")).toBe(DENIED);
  });

  it("a rep works on follow-ups only on an open day: after check-out the writes are refused", async () => {
    // Rep H is checked out; the refusal is the day one, not the territory one (its own salon).
    await run("postgres", script(repH, "select (app.rep_check_out(now())).status"), [], C);
    expect(await repError(repH, `select app.set_follow_up('${id()}', '${S_H}', ${dueIn(6)})`)).toMatch(/check in before/);
    // The office closes rep G's day (PIP-09 override), after which rep G is refused the same way.
    const day = (await run("postgres", "select id from public.rep_day where rep_id = $1 and status = 'open'", [repG.id])).rows[0]
      .id;
    await one(MANAGER, "select (app.office_force_close_rep_day($1, 'follow-up tests finished with this day')).status", [day]);
    expect(await repError(repG, `select app.set_follow_up('${id()}', '${S_G}', ${dueIn(6)})`)).toMatch(/check in before/);
    expect(await repCode(repG, `select app.close_follow_up('${id()}', '${gFollowUp}')`)).toBe(DENIED);
  });

  it("the office may set, reschedule and close for any salon; a rep may not use the office read", async () => {
    const [ocid, orcid, occid] = [id(), id(), id()];
    const f = await one(MANAGER, `select (app.set_follow_up($1, $2, ${dueIn(6)}, 'office note')).*`, [ocid, S_H]);
    expect(f.set_by).toBe(fx.manager.id);
    expect((await one(OWNER, `select (app.reschedule_follow_up($1, $2, ${dueIn(10)})).*`, [orcid, f.id])).due_on).not.toBe(
      f.due_on,
    );
    expect((await one(MANAGER, "select (app.close_follow_up($1, $2)).*", [occid, f.id])).closed_on).not.toBeNull();
    expect(await repCode(repG, "select * from app.office_follow_ups(null)")).toBe(DENIED);
    expect(await repCode(repG, "select * from app.office_follow_ups(null)", "dev-not-approved-0000")).toBe(DENIED);
  });

  it("bad input is refused: an unknown salon or follow-up, a past day, a note over 500 characters", async () => {
    expect(await sqlstate(MANAGER, `select app.set_follow_up($1, $2, ${dueIn(3)})`, [id(), id()])).toBe(BAD_INPUT);
    expect(await sqlstate(MANAGER, `select app.reschedule_follow_up($1, $2, ${dueIn(3)})`, [id(), id()])).toBe(BAD_INPUT);
    expect(await sqlstate(MANAGER, "select app.close_follow_up($1, $2)", [id(), id()])).toBe(BAD_INPUT);
    expect(await sqlstate(MANAGER, `select app.set_follow_up($1, $2, ${dueIn(-1)})`, [id(), S_G])).toBe(BAD_INPUT);
    expect(await sqlstate(MANAGER, "select app.set_follow_up($1, $2, null)", [id(), S_G])).toBe(BAD_INPUT);
    expect(
      await sqlstate(MANAGER, `select app.set_follow_up($1, $2, ${dueIn(3)}, $3)`, [id(), S_G, "n".repeat(NOTE_MAX + 1)]),
    ).toBe(CHECK_VIOLATION);
    // A blank note is no note.
    const blank = await one(MANAGER, `select (app.set_follow_up($1, $2, ${dueIn(3)}, $3)).*`, [id(), S_G, "   "]);
    expect(blank.note).toBeNull();
    // A refused write leaves nothing behind: every follow-up has exactly its one 'set' request, no more.
    const sets = await run(
      "postgres",
      "select count(*)::int n from control.follow_up_request where action = 'set' and client_id in (select client_id from public.salon_follow_up)",
    );
    expect(sets.rows[0].n).toBe((await run("postgres", "select count(*)::int n from public.salon_follow_up")).rows[0].n);
  });
});

describe("follow-ups: who reads what (H-14)", () => {
  it("a rep reads only its own open follow-ups, through a function with fixed columns and a 50-row cap", async () => {
    const mine = await asRep(repG, "select * from app.my_follow_ups()");
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((r) => r.salon_id === S_G)).toBe(true);
    expect(mine.every((r) => r.closed_on === undefined)).toBe(true);
    expect(Object.keys(mine[0])).toEqual(READ_COLUMNS);
    expect(mine.map((r) => r.salon_name)[0]).toMatch(/^\[Test\] Follow-up salon /);
    expect(
      (
        await run("postgres", "select count(*)::int n from public.salon_follow_up where salon_id = $1 and closed_on is null", [
          S_G,
        ])
      ).rows[0].n,
    ).toBe(mine.length);
    // The closed one and the office's one on the other salon are not in the list.
    expect(await asRep(repH, "select * from app.my_follow_ups()")).toEqual([]);
    expect((await run(MANAGER, "select * from app.my_follow_ups()")).rows).toEqual([]); // not a rep: no rows, no error
    expect(
      (
        await run(
          "postgres",
          "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'salon_follow_up' order by ordinal_position",
        )
      ).rows.map((r) => r.column_name),
    ).toEqual(["id", "client_id", "salon_id", "set_by", "due_on", "note", "closed_on", "created_at", "updated_at"]);
  });

  it("the office reads every open follow-up, or those due on or before a day", async () => {
    const all = (await run(MANAGER, "select * from app.office_follow_ups(null)")).rows;
    const gOpen = (await run("postgres", "select id from public.salon_follow_up where closed_on is null")).rows.map((r) => r.id);
    expect([...all.map((r) => r.id)].sort()).toEqual(gOpen.sort());
    expect(Object.keys(all[0])).toEqual(READ_COLUMNS);
    expect(all.some((r) => r.salon_id === S_G)).toBe(true);
    const soon = (await run(MANAGER, `select * from app.office_follow_ups(${dueIn(5)})`)).rows;
    const dueByFive = (
      await run("postgres", "select id from public.salon_follow_up where closed_on is null and due_on <= app.karachi_today() + 5")
    ).rows.map((r) => r.id);
    expect(soon.map((r) => r.id).sort()).toEqual(dueByFive.sort());
    expect(soon.length).toBeLessThan(all.length);
    // Earliest first, never more than 50. (Dates arrive as JS Date objects; compare their local
    // Y-M-D, which is the Karachi date the column stores, not Date.toString, which sorts by weekday.)
    const isoDay = (v: unknown) => {
      const d = v as Date;
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    const dues = all.map((r) => isoDay(r.due_on));
    expect(dues).toEqual([...dues].sort());
    expect(all.length).toBeLessThanOrEqual(READ_CAP);
  });

  it("neither read returns a phone, a cost, a vault or a device field", async () => {
    for (const fn of ["my_follow_ups", "office_follow_ups"]) {
      const cols = (
        await run(
          "postgres",
          "select a.n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace, unnest(coalesce(p.proargnames, '{}')) a(n) where ns.nspname = 'app' and p.proname = $1",
          [fn],
        )
      ).rows.map((r) => r.n);
      const names = cols.join(" ");
      for (const bad of ["cost", "margin", "supplier", "vault", "phone", "device", "lat", "credit"])
        expect(names, `${fn} names ${bad}`).not.toContain(bad);
      expect(cols.slice(cols.length - READ_COLUMNS.length)).toEqual(READ_COLUMNS);
    }
  });

  it("nobody reads the request keys: not a rep, not the office, not service_role", async () => {
    for (const who of ["anon", "service_role", MANAGER, OWNER] as const)
      expect(await sqlstate(who, "select count(*) from control.follow_up_request"), `${who}`).toBe(DENIED);
    expect(await repCode(repG, "select count(*) from control.follow_up_request")).toBe(DENIED);
    // and nothing may change them, database owner included
    expect(await sqlstate("postgres", "update control.follow_up_request set action = 'close'")).toBe(DENIED);
    expect(await sqlstate("postgres", "delete from control.follow_up_request")).toBe(DENIED);
  });

  it("the follow-up table takes no direct write from any application role", async () => {
    for (const who of ["anon", "service_role", MANAGER, OWNER] as const) {
      expect(await sqlstate(who, "insert into public.salon_follow_up default values"), `${who}`).toBe(DENIED);
      expect(await sqlstate(who, "update public.salon_follow_up set due_on = due_on"), `${who}`).toBe(DENIED);
      expect(await sqlstate(who, "delete from public.salon_follow_up"), `${who}`).toBe(DENIED);
    }
    expect(await repCode(repG, "insert into public.salon_follow_up default values")).toBe(DENIED);
    expect(await repCode(repG, "update public.salon_follow_up set closed_on = null")).toBe(DENIED);
  });
});

describe("history and audit (H-06, H-17)", () => {
  it("each follow-up change is in the audit chain with the session's actor, and the chain still verifies", async () => {
    const [scid, rcid, ccid] = [id(), id(), id()];
    const f = await one(MANAGER, `select (app.set_follow_up($1, $2, ${dueIn(2)})).*`, [scid, S_G]);
    await one(MANAGER, `select (app.reschedule_follow_up($1, $2, ${dueIn(4)})).*`, [rcid, f.id]);
    await one(MANAGER, "select (app.close_follow_up($1, $2)).*", [ccid, f.id]);
    const events = (
      await run(
        "postgres",
        "select action, actor_id, purpose from control.audit_event where table_name = 'public.salon_follow_up' and row_id = $1 order by seq",
        [f.id],
      )
    ).rows;
    expect(events).toEqual([
      { action: "INSERT", actor_id: fx.manager.id, purpose: "follow-up set" },
      { action: "UPDATE", actor_id: fx.manager.id, purpose: "follow-up rescheduled" },
      { action: "UPDATE", actor_id: fx.manager.id, purpose: "follow-up closed" },
    ]);
    expect((await run("postgres", "select ok from control.verify_audit_chain()")).rows[0].ok).toBe(true);
  });

  it("visits are still under the history guard, contact person included", async () => {
    expect(await sqlstate("postgres", "update public.visit set contact_person = 'x'")).toBe(DENIED);
    expect(await sqlstate("postgres", "delete from public.visit")).toBe(DENIED);
  });
});
