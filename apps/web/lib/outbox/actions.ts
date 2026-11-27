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
