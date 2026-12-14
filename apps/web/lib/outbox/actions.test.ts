import { describe, expect, it } from "vitest";
import {
  addSalonNoteInput,
  addStopInput,
  cancelCardInput,
  checkInInput,
  checkOutInput,
  createCardInput,
  createSalonInput,
  parkInput,
  recordDemandInput,
  reorderRouteInput,
  scheduleFollowupInput,
  visitInput,
} from "./actions";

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

// The remaining rep writes take no client id on the wire: the item id is queue identity only and
// replay safety is each function's own server-side replay guard (types.ts documents the guards).
const at = "2026-11-27T09:30:00.000Z";

describe("builders for calls that take no client id", () => {
  it("gives every captured action its own queue-local id and never sends it as an argument", () => {
    for (const input of [
      parkInput({ salonId: capture.salonId, reason: "closed for renovations", capturedAt: at }),
      addStopInput({ salonId: capture.salonId, capturedAt: at }),
      reorderRouteInput({ day: "2026-11-27", stopIds: ["s1", "s2"], capturedAt: at }),
      cancelCardInput({ cardId: "card-1", salonId: null, reason: null, capturedAt: at }),
      checkInInput({ capturedAt: at, latitude: null, longitude: null }),
      checkOutInput({ capturedAt: at }),
    ]) {
      expect(input.id).toMatch(/[0-9a-f-]{36}/);
      expect(Object.values(input.args)).not.toContain(input.id);
      expect(input.capturedAt).toBe(at);
    }
  });

  it("parks a salon with the reason the rep gave, trimmed", () => {
    const input = parkInput({ salonId: capture.salonId, reason: "  shut for the season  ", capturedAt: at });
    expect(input.fn).toBe("rep_park_salon");
    expect(input.args).toEqual({ p_salon_id: capture.salonId, p_reason: "shut for the season" });
    expect(input.salonId).toBe(capture.salonId);
    expect(input.label).toBe("Park salon");
  });

  it("adds a stop by salon only", () => {
    const input = addStopInput({ salonId: capture.salonId, capturedAt: at });
    expect(input.fn).toBe("rep_add_stop");
    expect(input.args).toEqual({ p_salon_id: capture.salonId });
    expect(input.label).toBe("Route stop");
  });

  it("reorders a route by day and full stop list", () => {
    const input = reorderRouteInput({ day: "2026-11-27", stopIds: ["s2", "s1"], capturedAt: at });
    expect(input.fn).toBe("rep_reorder_route");
    expect(input.args).toEqual({ p_day: "2026-11-27", p_stop_ids: ["s2", "s1"] });
  });

  it("cancels a card with an optional reason", () => {
    const withReason = cancelCardInput({ cardId: "card-1", salonId: capture.salonId, reason: "salon closed", capturedAt: at });
    expect(withReason.fn).toBe("rep_cancel_card");
    expect(withReason.args).toEqual({ p_card_id: "card-1", p_reason: "salon closed" });
    const without = cancelCardInput({ cardId: "card-1", salonId: null, reason: null, capturedAt: at });
    expect(without.args.p_reason).toBeNull();
  });

  it("checks in with the tap's time as client evidence and no counted lines", () => {
    const input = checkInInput({ capturedAt: at, latitude: 24.86, longitude: 67.0 });
    expect(input.fn).toBe("rep_check_in");
    expect(input.args).toEqual({ p_counted: [], p_lat: 24.86, p_lng: 67.0, p_at_client: at });
    const withoutGps = checkInInput({ capturedAt: at, latitude: null, longitude: null });
    expect(withoutGps.args.p_lat).toBeNull();
    expect(withoutGps.args.p_lng).toBeNull();
  });

  it("checks out with the tap's time as client evidence", () => {
    const input = checkOutInput({ capturedAt: at });
    expect(input.fn).toBe("rep_check_out");
    expect(input.args).toEqual({ p_at_client: at });
  });

  it("adds a salon note with client id and trimmed body", () => {
    const input = addSalonNoteInput({
      salonId: capture.salonId,
      body: "  spoke to owner  ",
      capturedAt: at,
      clientId: "client-note-1",
    });
    expect(input.id).toBe("client-note-1");
    expect(input.fn).toBe("add_salon_note");
    expect(input.args).toEqual({
      p_client_id: "client-note-1",
      p_salon_id: capture.salonId,
      p_body: "spoke to owner",
      p_created_at_client: at,
    });
    expect(input.label).toBe("Salon note");
  });

  it("creates a salon proposal with provided details and coordinates", () => {
    const input = createSalonInput({
      id: "salon-prop-1",
      name: "  Glamour Lounge  ",
      type: "ladies_parlor",
      areaId: "area-1",
      source: "map_pin",
      address: "Street 4",
      lat: 24.86,
      lng: 67.0,
      contactName: "Zara",
      contactPhone: "03001234567",
      note: "Interested in shampoo line",
      capturedAt: at,
    });
    expect(input.id).toBe("salon-prop-1");
    expect(input.fn).toBe("create_salon");
    expect(input.args.p_name).toBe("Glamour Lounge");
    expect(input.args.p_type).toBe("ladies_parlor");
    expect(input.args.p_area_id).toBe("area-1");
    expect(input.args.p_source).toBe("map_pin");
    expect(input.args.p_lat).toBe(24.86);
    expect(input.args.p_lng).toBe(67.0);
    expect(input.args.p_created_at_client).toBe(at);
  });

  it("creates an order card with lines and note", () => {
    const input = createCardInput({
      salonId: capture.salonId,
      body: "  Wants 5 boxes of shampoo  ",
      lines: [{ sku_id: "sku-1", qty: 5 }],
      visitId: "visit-1",
      capturedAt: at,
      clientId: "card-client-1",
    });
    expect(input.id).toBe("card-client-1");
    expect(input.fn).toBe("rep_create_card");
    expect(input.args).toEqual({
      p_client_id: "card-client-1",
      p_salon_id: capture.salonId,
      p_body: "Wants 5 boxes of shampoo",
      p_visit_id: "visit-1",
      p_lines: [{ sku_id: "sku-1", qty: 5 }],
    });
  });

  it("records lost demand with SKU or product group and units", () => {
    const input = recordDemandInput({
      salonId: capture.salonId,
      skuId: "sku-x",
      qty: 12,
      reason: "out_of_stock",
      capturedAt: at,
      clientId: "demand-client-1",
    });
    expect(input.id).toBe("demand-client-1");
    expect(input.fn).toBe("record_demand");
    expect(input.args.p_sku_id).toBe("sku-x");
    expect(input.args.p_product_group_id).toBeNull();
    expect(input.args.p_qty).toBe(12);
    expect(input.args.p_reason).toBe("out_of_stock");
  });

  it("schedules a visit follow-up with due date and notes", () => {
    const input = scheduleFollowupInput({
      salonId: capture.salonId,
      visitId: "visit-y",
      dueAt: "2026-11-28T11:00:00.000Z",
      notes: "  Call owner on Friday  ",
      capturedAt: at,
      clientId: "followup-client-1",
    });
    expect(input.id).toBe("followup-client-1");
    expect(input.fn).toBe("rep_schedule_visit_followup");
    expect(input.args).toEqual({
      p_client_id: "followup-client-1",
      p_salon_id: capture.salonId,
      p_visit_id: "visit-y",
      p_due_at: "2026-11-28T11:00:00.000Z",
      p_notes: "Call owner on Friday",
    });
    expect(input.label).toBe("Schedule follow-up");
  });
});