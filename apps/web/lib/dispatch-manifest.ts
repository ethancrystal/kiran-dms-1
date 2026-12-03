import type { DispatchCourierCode } from "@kiran/shared";

export const MOTORBIKE_MAX_WEIGHT_KG = 15;

export interface ManifestOrderInput {
  item_count: number;
  total_paisa: number;
  estimated_weight_kg?: number | null;
}

export function estimateOrderWeightKg(itemCount: number, explicitKg?: number | null): number {
  if (explicitKg !== null && explicitKg !== undefined && explicitKg > 0) {
    return explicitKg;
  }
  return Math.max(0.5, Math.round(itemCount * 0.4 * 10) / 10);
}

export function calculateManifestTotals(orders: ManifestOrderInput[]) {
  const totalOrders = orders.length;
  const totalWeightKg = orders.reduce((acc, o) => acc + estimateOrderWeightKg(o.item_count, o.estimated_weight_kg), 0);
  const totalWeightGrams = Math.round(totalWeightKg * 1000);
  const totalValuePaisa = orders.reduce((acc, o) => acc + o.total_paisa, 0);

  return {
    totalOrders,
    totalWeightKg,
    totalWeightGrams,
    totalValuePaisa,
  };
}

export function isMotorbikeOverweight(
  totalWeightKg: number,
  vehicleMode: "bike" | "van",
  courierCode?: DispatchCourierCode,
): boolean {
  if (courierCode === "OWN_VAN") return false;
  if (vehicleMode === "van") return false;
  return totalWeightKg > MOTORBIKE_MAX_WEIGHT_KG;
}

export function formatManifestNumber(yearTwoDigits: number, sequence: number): string {
  const paddedYear = yearTwoDigits.toString().padStart(2, "0");
  const paddedSeq = sequence.toString().padStart(6, "0");
  return `MAN-${paddedYear}-${paddedSeq}`;
}
