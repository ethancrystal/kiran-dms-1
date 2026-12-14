/** Cash or credit on an order and an invoice. CASH is cash. INST2 and INST4 are credit. */

export type PlanCode = "CASH" | "INST2" | "INST4";

export type PlanChoice = { code: PlanCode; label: string };

const CASH_CHOICE: PlanChoice = { code: "CASH", label: "Cash" };

/** Words the office order screen and the invoice print. Installment count stays secondary. */
export function settlementLabel(plan: string | null | undefined): string {
  if (plan === "CASH") return "Cash";
  if (plan === "INST2") return "Credit · 2 installments";
  if (plan === "INST4") return "Credit · 4 installments";
  return plan ?? "";
}

/**
 * Plans the order form may offer. Credit only for the owner, and only when that owner has already
 * set this salon's plan eligibility to INST2 or INST4 and the salon is not blocked. A manager,
 * or anyone else, gets cash only. A missing eligibility read fails closed to cash.
 */
export function orderPlanChoices(input: { role: string | null; planEligibility: string | null; blocked: boolean }): PlanChoice[] {
  if (input.role !== "owner" || input.blocked) return [CASH_CHOICE];
  if (input.planEligibility === "INST2") {
    return [CASH_CHOICE, { code: "INST2", label: "Credit · 2 installments" }];
  }
  if (input.planEligibility === "INST4") {
    return [
      CASH_CHOICE,
      { code: "INST2", label: "Credit · 2 installments" },
      { code: "INST4", label: "Credit · 4 installments" },
    ];
  }
  return [CASH_CHOICE];
}

export type SalonTrack = "in_review" | "in_progress" | "in_transit" | "delivered";

/**
 * Salon stepper. In Transit only while the order is still confirmed and the manifest read says so.
 * partially_delivered stays a partial delivery, not in transit.
 */
export function salonOrderTrack(order: { status: string; inTransit: boolean }): SalonTrack {
  if (order.status === "delivered" || order.status === "closed") return "delivered";
  if (order.status === "confirmed" && order.inTransit) return "in_transit";
  if (order.status === "confirmed" || order.status === "partially_delivered") return "in_progress";
  return "in_review";
}

/** Salon status badge. In Transit is not used for a partial delivery. */
export function salonOrderStatusLabel(order: { status: string; inTransit: boolean }): string {
  if (order.status === "partially_delivered") return "Part delivered";
  if (order.status === "cancelled") return "Cancelled";
  if (order.status === "confirmed" && order.inTransit) return "In Transit";
  if (order.status === "confirmed") return "In Progress";
  if (order.status === "delivered" || order.status === "closed") return "Delivered";
  if (order.status === "draft") return "In Review";
  return order.status.replaceAll("_", " ");
}