import { describe, expect, it } from "vitest";
import {
  calculateManifestTotals,
  estimateOrderWeightKg,
  formatManifestNumber,
  isMotorbikeOverweight,
  MOTORBIKE_MAX_WEIGHT_KG,
} from "./dispatch-manifest";

describe("Dispatch Manifest Domain Utilities", () => {
  it("formats gapless manifest numbers correctly", () => {
    expect(formatManifestNumber(26, 1)).toBe("MAN-26-000001");
    expect(formatManifestNumber(26, 42)).toBe("MAN-26-000042");
    expect(formatManifestNumber(26, 999999)).toBe("MAN-26-999999");
  });

  it("estimates order weight with fallback to item count", () => {
    expect(estimateOrderWeightKg(1, null)).toBe(0.5); // Min weight floor
    expect(estimateOrderWeightKg(5, null)).toBe(2.0); // 5 * 0.4 = 2.0 kg
    expect(estimateOrderWeightKg(10, 8.5)).toBe(8.5); // Explicit override
  });

  it("calculates totals across multiple orders in integer paisa and grams", () => {
    const orders = [
      { item_count: 3, total_paisa: 1200000, estimated_weight_kg: 1.2 }, // Rs 12,000
      { item_count: 5, total_paisa: 3400000, estimated_weight_kg: 2.5 }, // Rs 34,000
      { item_count: 2, total_paisa: 500000, estimated_weight_kg: 0.8 }, // Rs 5,000
    ];

    const totals = calculateManifestTotals(orders);
    expect(totals.totalOrders).toBe(3);
    expect(totals.totalWeightKg).toBeCloseTo(4.5, 2);
    expect(totals.totalWeightGrams).toBe(4500);
    expect(totals.totalValuePaisa).toBe(5100000); // Rs 51,000
  });

  it("enforces the 15kg motorbike weight threshold guard for Pakistani courier riders", () => {
    expect(MOTORBIKE_MAX_WEIGHT_KG).toBe(15);

    // 14.5 kg on bike -> Safe
    expect(isMotorbikeOverweight(14.5, "bike", "TCS")).toBe(false);

    // 15.0 kg on bike -> Threshold limit, not overweight
    expect(isMotorbikeOverweight(15.0, "bike", "LEOPARDS")).toBe(false);

    // 15.1 kg on bike -> Overweight warning triggers!
    expect(isMotorbikeOverweight(15.1, "bike", "TCS")).toBe(true);
    expect(isMotorbikeOverweight(25.0, "bike", "TRAX")).toBe(true);

    // Van mode or OWN_VAN -> Never triggers motorbike warning
    expect(isMotorbikeOverweight(35.0, "van", "TCS")).toBe(false);
    expect(isMotorbikeOverweight(35.0, "bike", "OWN_VAN")).toBe(false);
  });
});
