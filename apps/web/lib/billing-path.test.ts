import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { orderPlanChoices, salonOrderStatusLabel, salonOrderTrack, settlementLabel } from "./billing-path";

const page = (rel: string) => readFileSync(path.join(import.meta.dirname, rel), "utf8");

describe("settlement words", () => {
  it("prints Cash or Credit, with the installment count as secondary detail", () => {
    expect(settlementLabel("CASH")).toBe("Cash");
    expect(settlementLabel("INST2")).toBe("Credit · 2 installments");
    expect(settlementLabel("INST4")).toBe("Credit · 4 installments");
  });
});

describe("who may choose credit on a new order", () => {
  it("offers credit only to the owner, and only when that salon is already allowed and not blocked", () => {
    expect(orderPlanChoices({ role: "manager", planEligibility: "INST4", blocked: false }).map((c) => c.code)).toEqual(["CASH"]);
    expect(orderPlanChoices({ role: "owner", planEligibility: "CASH", blocked: false }).map((c) => c.code)).toEqual(["CASH"]);
    expect(orderPlanChoices({ role: "owner", planEligibility: "INST4", blocked: true }).map((c) => c.code)).toEqual(["CASH"]);
    expect(orderPlanChoices({ role: "owner", planEligibility: null, blocked: false }).map((c) => c.code)).toEqual(["CASH"]);
    expect(orderPlanChoices({ role: "owner", planEligibility: "INST2", blocked: false }).map((c) => c.code)).toEqual([
      "CASH",
      "INST2",
    ]);
    expect(orderPlanChoices({ role: "owner", planEligibility: "INST4", blocked: false }).map((c) => c.label)).toEqual([
      "Cash",
      "Credit · 2 installments",
      "Credit · 4 installments",
    ]);
  });
});

describe("salon in-transit label", () => {
  it("shows In Transit only for a confirmed order whose manifest is in transit", () => {
    expect(salonOrderTrack({ status: "confirmed", inTransit: true })).toBe("in_transit");
    expect(salonOrderStatusLabel({ status: "confirmed", inTransit: true })).toBe("In Transit");
    expect(salonOrderTrack({ status: "confirmed", inTransit: false })).toBe("in_progress");
    expect(salonOrderStatusLabel({ status: "confirmed", inTransit: false })).toBe("In Progress");
    expect(salonOrderTrack({ status: "partially_delivered", inTransit: true })).toBe("in_progress");
    expect(salonOrderStatusLabel({ status: "partially_delivered", inTransit: true })).toBe("Part delivered");
    expect(salonOrderTrack({ status: "delivered", inTransit: true })).toBe("delivered");
    expect(salonOrderStatusLabel({ status: "delivered", inTransit: true })).toBe("Delivered");
  });
});

describe("office billing path stays deliverable", () => {
  it("marks delivered from the order page and does not issue an invoice before delivery", () => {
    const orderPage = page("../app/office/(shell)/orders/[id]/page.tsx");
    const composer = page("../app/office/(shell)/orders/[id]/invoice/page.tsx");
    const deliveries = page("../app/office/(shell)/deliveries/page.tsx");
    const form = page("../components/order-form.tsx");
    expect(orderPage).toContain("office_deliver");
    expect(orderPage).not.toContain("office_issue_order_invoice");
    expect(composer).not.toContain("office_issue_order_invoice");
    expect(deliveries).toContain("office_handover_dispatch_manifest");
    expect(deliveries).not.toContain("office_deliver");
    expect(form).not.toContain('["INST2"');
    expect(form).not.toContain('["INST4"');
  });
});