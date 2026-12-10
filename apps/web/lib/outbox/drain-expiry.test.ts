import { describe, expect, it } from "vitest";
import { drain, EXPIRED_CHECK_IN } from "./drain";
import { MemoryStore } from "./queue";

// B-31(c): MJ's 1-hour ceiling. A check-in captured more than an hour before the drain is refused
// closed and never sent, so a stale check-in cannot overwrite a rep day that has moved on.

const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

describe("check-in expiry", () => {
  it("rejects a check-in older than one hour without sending it", async () => {
    const store = new MemoryStore();
    await store.add({
      id: "33333333-3333-4333-8333-333333333333",
      userId: "44444444-4444-4444-8444-444444444444",
      fn: "rep_check_in",
      args: { p_salon_id: "55555555-5555-4555-8555-555555555555" },
      label: "Check in",
      salonId: null,
      capturedAt: twoHoursAgo,
      dependsOn: null,
      state: "pending",
      attempts: 0,
      nextAttemptAt: 0,
      error: null,
    });

    let sends = 0;
    const report = await drain({
      store,
      userId: "44444444-4444-4444-8444-444444444444",
      send: async () => {
        sends += 1;
        return "sent";
      },
      now: () => Date.now(),
      lock: (run) => run(),
    });

    expect(sends).toBe(0);
    expect(report.rejected).toBe(1);
    const items = await store.list("44444444-4444-4444-8444-444444444444");
    const checkIn = items.find((item) => item.fn === "rep_check_in");
    expect(checkIn?.state).toBe("rejected");
    expect(checkIn?.error).toBe(EXPIRED_CHECK_IN);
  });

  it("accepts a check-in captured inside the hour", async () => {
    const store = new MemoryStore();
    await store.add({
      id: "66666666-6666-4666-8666-666666666666",
      userId: "44444444-4444-4444-8444-444444444444",
      fn: "rep_check_in",
      args: { p_salon_id: "55555555-5555-4555-8555-555555555555" },
      label: "Check in",
      salonId: null,
      capturedAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      dependsOn: null,
      state: "pending",
      attempts: 0,
      nextAttemptAt: 0,
      error: null,
    });

    let sends = 0;
    const report = await drain({
      store,
      userId: "44444444-4444-4444-8444-444444444444",
      send: async () => {
        sends += 1;
        return "sent";
      },
      now: () => Date.now(),
      lock: (run) => run(),
    });

    expect(sends).toBe(1);
    expect(report.sent).toBe(1);
    expect(report.rejected).toBe(0);
  });
});
