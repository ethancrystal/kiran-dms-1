import { describe, expect, it, vi } from "vitest";
import { CHECK_IN_MAX_AGE_MS, drain, EXPIRED_CHECK_IN, EXPIRED_OFFLINE, OFFLINE_MAX_AGE_MS } from "./drain";
import { MemoryStore } from "./queue";
import type { OutboxItem } from "./types";

const makeItem = (overrides: Partial<OutboxItem> = {}): Omit<OutboxItem, "seq"> => ({
  id: "test-item-1",
  userId: "user-rep-1",
  fn: "log_visit",
  args: { p_salon_id: "s1" },
  label: "Visit",
  salonId: "s1",
  capturedAt: new Date(1700000000000).toISOString(),
  dependsOn: null,
  state: "pending",
  attempts: 0,
  nextAttemptAt: 0,
  error: null,
  ...overrides,
});

describe("outbox drain", () => {
  it("enforces 1-hour expiration on rep_check_in (B-31c)", async () => {
    const store = new MemoryStore();
    const now = 1700000000000 + CHECK_IN_MAX_AGE_MS + 1000; // 1 hour + 1 second later
    const capturedAt = new Date(1700000000000).toISOString();

    await store.add(
      makeItem({
        id: "checkin-expired",
        fn: "rep_check_in",
        capturedAt,
      }),
    );

    const send = vi.fn();
    const report = await drain({
      store,
      userId: "user-rep-1",
      send,
      now: () => now,
      lock: (run) => run(),
    });

    expect(send).not.toHaveBeenCalled();
    expect(report.sent).toBe(0);
    expect(report.rejected).toBe(1);

    const queue = await store.list("user-rep-1");
    expect(queue[0]?.state).toBe("rejected");
    expect(queue[0]?.error).toBe(EXPIRED_CHECK_IN);
  });

  it("enforces 1-hour expiration across general offline outbox items (Wave 4 B-31c ruling)", async () => {
    const store = new MemoryStore();
    const now = 1700000000000 + OFFLINE_MAX_AGE_MS + 5000;
    const capturedAt = new Date(1700000000000).toISOString();

    await store.add(
      makeItem({
        id: "visit-expired",
        fn: "log_visit",
        capturedAt,
      }),
    );

    const send = vi.fn();
    const report = await drain({
      store,
      userId: "user-rep-1",
      send,
      now: () => now,
      lock: (run) => run(),
    });

    expect(send).not.toHaveBeenCalled();
    expect(report.sent).toBe(0);
    expect(report.rejected).toBe(1);

    const queue = await store.list("user-rep-1");
    expect(queue[0]?.state).toBe("rejected");
    expect(queue[0]?.error).toBe(EXPIRED_OFFLINE);
  });

  it("sends rep_check_in captured within 1 hour normally", async () => {
    const store = new MemoryStore();
    const now = 1700000000000 + 1800 * 1000; // 30 minutes later
    const capturedAt = new Date(1700000000000).toISOString();

    await store.add(
      makeItem({
        id: "checkin-valid",
        fn: "rep_check_in",
        capturedAt,
      }),
    );

    const send = vi.fn().mockResolvedValue({ id: "day-1" });
    const report = await drain({
      store,
      userId: "user-rep-1",
      send,
      now: () => now,
      lock: (run) => run(),
    });

    expect(send).toHaveBeenCalledWith("rep_check_in", expect.anything());
    expect(report.sent).toBe(1);
    expect(report.rejected).toBe(0);

    const queue = await store.list("user-rep-1");
    expect(queue.length).toBe(0);
  });

  it("processes queue in FIFO sequence", async () => {
    const store = new MemoryStore();
    const now = 1700000000000;

    await store.add(
      makeItem({
        id: "first",
        label: "First",
        args: { step: 1 },
      }),
    );
    await store.add(
      makeItem({
        id: "second",
        label: "Second",
        args: { step: 2 },
      }),
    );

    const calls: unknown[] = [];
    const send = vi.fn().mockImplementation((_fn, args) => {
      calls.push(args.step);
      return Promise.resolve({ ok: true });
    });

    const report = await drain({
      store,
      userId: "user-rep-1",
      send,
      now: () => now,
      lock: (run) => run(),
    });

    expect(calls).toEqual([1, 2]);
    expect(report.sent).toBe(2);
  });

  it("stops and holds queue offline on transient network error with exponential backoff", async () => {
    const store = new MemoryStore();
    const now = 1700000000000;

    await store.add(
      makeItem({
        id: "transient-fail",
        label: "Visit",
      }),
    );

    const send = vi.fn().mockRejectedValue(new Error("Failed to fetch"));
    const report = await drain({
      store,
      userId: "user-rep-1",
      send,
      now: () => now,
      lock: (run) => run(),
    });

    expect(report.held).toBe("offline");
    expect(report.sent).toBe(0);

    const queue = await store.list("user-rep-1");
    expect(queue[0]?.state).toBe("pending");
    expect(queue[0]?.attempts).toBe(1);
    expect(queue[0]?.nextAttemptAt).toBeGreaterThan(now);
  });

  it("reports per-item progress before and after each item and stops cleanly on transient failure", async () => {
    const store = new MemoryStore();
    const now = 1700000000000;

    await store.add(makeItem({ id: "i-1", label: "Check in" }));
    await store.add(makeItem({ id: "i-2", label: "Visit" }));
    await store.add(makeItem({ id: "i-3", label: "Note" }));

    const snapshots: Array<{ completed: number; total: number; currentLabel: string | null }> = [];
    const send = vi.fn().mockImplementation((_fn, args: { p_salon_id?: string }) => {
      if (snapshots.length >= 3) {
        return Promise.reject(new Error("Failed to fetch"));
      }
      return Promise.resolve({ ok: args.p_salon_id });
    });

    const report = await drain({
      store,
      userId: "user-rep-1",
      send,
      now: () => now,
      lock: (run) => run(),
      onProgress: (progress) => {
        snapshots.push(progress);
      },
    });

    expect(report).toEqual({ sent: 1, rejected: 0, held: "offline" });
    expect(snapshots).toEqual([
      { completed: 0, total: 3, currentLabel: "Check in" },
      { completed: 1, total: 3, currentLabel: null },
      { completed: 1, total: 3, currentLabel: "Visit" },
      { completed: 1, total: 3, currentLabel: null },
    ]);
  });
});