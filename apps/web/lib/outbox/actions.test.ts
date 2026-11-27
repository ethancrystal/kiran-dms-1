import { describe, expect, it } from "vitest";
import { visitInput } from "./actions";

// P1-09: a captured visit is queued as the same call the online path made. The client_id is both
// the queue key and the database's idempotency key, and the captured time is never rewritten.

const capture = {
  id: "11111111-1111-4111-8111-111111111111",
  salonId: "22222222-2222-4222-8222-222222222222",
  outcome: "quote",
  latitude: 24.8607,
  longitude: 67.0011,
  capturedAt: "2026-11-26T09:15:00.000Z",
};

describe("visitInput", () => {
  it("carries the tap's client id as the queue key and as p_client_id, so a replay lands once", () => {
    const input = visitInput(capture);
    expect(input.id).toBe(capture.id);
    expect(input.fn).toBe("log_visit");
    expect(input.args.p_client_id).toBe(capture.id);
  });

  it("sends the time the rep tapped, not the time the queue drains", () => {
    const input = visitInput(capture);
    expect(input.capturedAt).toBe(capture.capturedAt);
    expect(input.args.p_arrived_at_client).toBe(capture.capturedAt);
  });

  it("trims a note and sends null when there is nothing to say", () => {
    expect(visitInput({ ...capture, notes: "  asked for samples  " }).args.p_notes).toBe("asked for samples");
    expect(visitInput({ ...capture, notes: "   " }).args.p_notes).toBeNull();
    expect(visitInput({ ...capture, notes: null }).args.p_notes).toBeNull();
    expect(visitInput(capture).args.p_notes).toBeNull();
  });

  it("keeps the salon and a human label for the waiting list", () => {
    const input = visitInput(capture);
    expect(input.salonId).toBe(capture.salonId);
    expect(input.args.p_salon_id).toBe(capture.salonId);
    expect(input.label).toBe("Visit");
  });

  it("never claims a mocked position", () => {
    expect(visitInput(capture).args.p_mock_location).toBe(false);
  });
});
