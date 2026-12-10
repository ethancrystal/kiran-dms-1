import { describe, expect, it } from "vitest";
import { cronAuthorized, type PendingNotification, type RenderedEmail, runNotificationDrain } from "./notification-drain";

const item = (n: number): PendingNotification => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  event_kind: "order_approved_in_progress",
  recipient_role: "salon",
  recipient_email: `salon${n}@example.com`,
  subject: `Subject ${n}`,
  body_text: `Body ${n}`,
  metadata: {},
  created_at: "2026-12-05T00:00:00Z",
});

const render = (i: PendingNotification): RenderedEmail => ({
  subject: i.subject,
  html: `<p>${i.body_text}</p>`,
  text: i.body_text,
});

function harness(opts: { items: PendingNotification[]; send: (to: string) => Promise<{ success: boolean; error?: string }> }) {
  const marks: Array<[string, string | null]> = [];
  const calls: string[] = [];
  let batch = 0;
  const db = {
    enqueueDueFollowups: async () => {
      calls.push("enqueue");
      return 2;
    },
    pending: async (n: number) => {
      calls.push("pending");
      batch = n;
      return opts.items;
    },
    markSent: async (id: string, error: string | null) => {
      marks.push([id, error]);
    },
  };
  return { db, marks, calls, batch: () => batch, send: (to: string) => opts.send(to) };
}

describe("cronAuthorized (fails closed)", () => {
  it("rejects every request when the secret is unset or blank", () => {
    expect(cronAuthorized("Bearer anything", undefined)).toBe(false);
    expect(cronAuthorized("Bearer ", "")).toBe(false);
    expect(cronAuthorized("Bearer    ", "   ")).toBe(false);
    expect(cronAuthorized(null, undefined)).toBe(false);
  });
  it("rejects a missing, wrong, differently sized or schemeless header", () => {
    expect(cronAuthorized(null, "s3cret")).toBe(false);
    expect(cronAuthorized("Bearer wrong!", "s3cret")).toBe(false);
    expect(cronAuthorized("Bearer s3cretX", "s3cret")).toBe(false);
    expect(cronAuthorized("s3cret", "s3cret")).toBe(false);
    expect(cronAuthorized("bearer s3cret", "s3cret")).toBe(false);
  });
  it("accepts only the exact Bearer header", () => {
    expect(cronAuthorized("Bearer s3cret", "s3cret")).toBe(true);
    expect(cronAuthorized("Bearer s3cret", "  s3cret  ")).toBe(true);
  });
});

describe("runNotificationDrain", () => {
  it("enqueues due follow-ups first, then drains one batch of 25 and marks each sent", async () => {
    const h = harness({ items: [item(1), item(2)], send: async () => ({ success: true }) });
    const counts = await runNotificationDrain({ db: h.db, send: h.send, render });
    expect(h.calls).toEqual(["enqueue", "pending"]);
    expect(h.batch()).toBe(25);
    expect(counts).toEqual({ enqueued: 2, processed: 2, sent: 2, failed: 0 });
    expect(h.marks).toEqual([
      [item(1).id, null],
      [item(2).id, null],
    ]);
  });

  it("records the provider error on failure and keeps going", async () => {
    const h = harness({
      items: [item(1), item(2)],
      send: async (to) => (to === "salon1@example.com" ? { success: false, error: "HTTP 422" } : { success: true }),
    });
    const counts = await runNotificationDrain({ db: h.db, send: h.send, render });
    expect(counts).toEqual({ enqueued: 2, processed: 2, sent: 1, failed: 1 });
    expect(h.marks).toEqual([
      [item(1).id, "HTTP 422"],
      [item(2).id, null],
    ]);
  });

  it("treats a thrown send or an empty error as a failure with a message, never as sent", async () => {
    const h = harness({
      items: [item(1), item(2)],
      send: async (to) => {
        if (to === "salon1@example.com") throw new Error("network down");
        return { success: false };
      },
    });
    const counts = await runNotificationDrain({ db: h.db, send: h.send, render });
    expect(counts.failed).toBe(2);
    expect(h.marks).toEqual([
      [item(1).id, "network down"],
      [item(2).id, "Failed to deliver via Resend"],
    ]);
  });

  it("still drains the queue when the follow-up scan fails, and reports enqueued as null", async () => {
    const h = harness({ items: [item(1)], send: async () => ({ success: true }) });
    h.db.enqueueDueFollowups = async () => {
      throw new Error("relation does not exist");
    };
    const counts = await runNotificationDrain({ db: h.db, send: h.send, render });
    expect(counts).toEqual({ enqueued: null, processed: 1, sent: 1, failed: 0 });
  });

  it("returns zero counts on an empty queue and sends nothing", async () => {
    let sends = 0;
    const h = harness({
      items: [],
      send: async () => {
        sends++;
        return { success: true };
      },
    });
    expect(await runNotificationDrain({ db: h.db, send: h.send, render })).toEqual({
      enqueued: 2,
      processed: 0,
      sent: 0,
      failed: 0,
    });
    expect(sends).toBe(0);
  });
});
