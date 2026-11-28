// The rep's captured actions, mapped onto outbox items (P1-09, NFR-01). Each builder is pure: the
// page takes the values at the moment the rep taps, and this module fixes the argument shape the
// corresponding app.* function expects, so the queued call is the same call the online path made.

import type { SubmitInput } from "./index";

/** A visit the rep recorded, with the position and the time taken when the rep tapped (PIP-02). */
export type VisitCapture = {
  /** The action's client_id, made when the rep taps; the database is idempotent on it (H-08). */
  id: string;
  salonId: string;
  /** A public.visit_outcome value; the select offers only those the database accepts. */
  outcome: string;
  latitude: number;
  longitude: number;
  /** When the rep tapped, as an ISO string. The queue never rewrites it. */
  capturedAt: string;
  notes?: string | null;
};

/**
 * app.log_visit(p_client_id, p_salon_id, p_outcome, p_lat, p_lng, p_arrived_at_client, p_notes,
 * p_mock_location). The same client_id travels as the item's id and as the argument, so a send
 * that is retried after an answer was lost still lands once.
 */
export function visitInput(capture: VisitCapture): SubmitInput {
  return {
    id: capture.id,
    fn: "log_visit",
    args: {
      p_client_id: capture.id,
      p_salon_id: capture.salonId,
      p_outcome: capture.outcome,
      p_lat: capture.latitude,
      p_lng: capture.longitude,
      p_arrived_at_client: capture.capturedAt,
      p_notes: capture.notes?.trim() || null,
      p_mock_location: false,
    },
    label: "Visit",
    salonId: capture.salonId,
    capturedAt: capture.capturedAt,
  };
}

/**
 * A queue-local id for the actions whose database call takes no client id (see OutboxFn in
 * types.ts). It names the item on this phone only and is never sent as an argument; a fresh id per
 * call is what lets the rep tap a repeatable action, such as reordering the route, more than once.
 */
const queueId = (): string => crypto.randomUUID();

/** A salon the rep parked (B-28, SAL-03's rep side). */
export type ParkCapture = {
  salonId: string;
  /** 5 to 300 characters; app.rep_park_salon's app.assert_reason has the final word. */
  reason: string;
  /** When the rep tapped, as an ISO string. */
  capturedAt: string;
};

/**
 * app.rep_park_salon(p_salon_id, p_reason). No client id on the wire: the function returns the
 * salon unchanged when it is already parked and refuses any other stage (migration
 * 20261028060000_salons.sql), so a resent item can neither park it twice nor undo the office.
 */
export function parkInput(capture: ParkCapture): SubmitInput {
  return {
    id: queueId(),
    fn: "rep_park_salon",
    args: { p_salon_id: capture.salonId, p_reason: capture.reason.trim() },
    label: "Park salon",
    salonId: capture.salonId,
    capturedAt: capture.capturedAt,
  };
}

/** One stop the rep appended to today's route (PIP-03). */
export type AddStopCapture = {
  salonId: string;
  capturedAt: string;
};

/**
 * app.rep_add_stop(p_salon_id). No client id on the wire: the function returns the existing stop
 * when the salon is already on the route (migration 20261028080000_routes.sql), so a resent item
 * cannot add the salon a second time.
 */
export function addStopInput(capture: AddStopCapture): SubmitInput {
  return {
    id: queueId(),
    fn: "rep_add_stop",
    args: { p_salon_id: capture.salonId },
    label: "Route stop",
    salonId: capture.salonId,
    capturedAt: capture.capturedAt,
  };
}

/** A new order for the stops of one route (PIP-03); the list names every stop exactly once. */
export type ReorderRouteCapture = {
  day: string;
  stopIds: string[];
  capturedAt: string;
};

/**
 * app.rep_reorder_route(p_day, p_stop_ids). No client id on the wire: setting the order from a
 * full stop list is its own replay guard, so re-applying the same list yields the same order
 * (migration 20261106050000_reorder_visible_stops.sql).
 */
export function reorderRouteInput(capture: ReorderRouteCapture): SubmitInput {
  return {
    id: queueId(),
    fn: "rep_reorder_route",
    args: { p_day: capture.day, p_stop_ids: capture.stopIds },
    label: "Route order",
    salonId: null,
    capturedAt: capture.capturedAt,
  };
}

/** An order card the rep cancels (ORD-14). The office must not have acted on it yet. */
export type CancelCardCapture = {
  cardId: string;
  salonId: string | null;
  /** Optional; at most 500 characters (app.rep_cancel_card). */
  reason: string | null;
  capturedAt: string;
};

/**
 * app.rep_cancel_card(p_card_id, p_reason). No client id on the wire: the function returns
 * "cancelled" again when this same rep cancelled the card (migration 20261105150000), so a resent
 * item answers the same instead of touching a card the office has acted on.
 */
export function cancelCardInput(capture: CancelCardCapture): SubmitInput {
  return {
    id: queueId(),
    fn: "rep_cancel_card",
    args: { p_card_id: capture.cardId, p_reason: capture.reason || null },
    label: "Cancel card",
    salonId: capture.salonId,
    capturedAt: capture.capturedAt,
  };
}

/** The rep's start of day, with the position when the phone allows it (PIP-09). */
export type CheckInCapture = {
  /** When the rep tapped, as an ISO string; stored as check_in_at_client evidence (H-09). */
  capturedAt: string;
  latitude: number | null;
  longitude: number | null;
};

/**
 * app.rep_check_in(p_counted, p_lat, p_lng, p_at_client). The morning bag count is not captured
 * offline in this slice: `p_counted` is empty, as the online page sends it today. No client id on
 * the wire: the function returns the open day again on a replay and refuses a closed one
 * (migration 20261122020000), so a resent item cannot open a second day.
 */
export function checkInInput(capture: CheckInCapture): SubmitInput {
  return {
    id: queueId(),
    fn: "rep_check_in",
    args: {
      p_counted: [],
      p_lat: capture.latitude,
      p_lng: capture.longitude,
      p_at_client: capture.capturedAt,
    },
    label: "Check in",
    salonId: null,
    capturedAt: capture.capturedAt,
  };
}

/** The rep's end of day (PIP-09). */
export type CheckOutCapture = {
  capturedAt: string;
};

/**
 * app.rep_check_out(p_at_client). No client id on the wire: the function returns the closed day
 * again on a replay (migration 20261118120000), so a resent item cannot close anything else.
 */
export function checkOutInput(capture: CheckOutCapture): SubmitInput {
  return {
    id: queueId(),
    fn: "rep_check_out",
    args: { p_at_client: capture.capturedAt },
    label: "Check out",
    salonId: null,
    capturedAt: capture.capturedAt,
  };
}
