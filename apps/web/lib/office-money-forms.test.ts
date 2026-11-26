import { describe, expect, it } from "vitest";
import { depositFieldError, karachiDate, writeoffFieldError } from "./office-money-forms";

const deposit = {
  amount: "1500",
  bankName: "HBL",
  reference: "SLIP-1",
  depositedOn: "2026-11-25",
  note: "",
  today: "2026-11-25",
};

describe("karachiDate", () => {
  it("uses the Karachi calendar date, not the UTC date", () => {
    // 2026-11-25 20:30 UTC is 2026-11-26 01:30 in Karachi.
    expect(karachiDate(new Date("2026-11-25T20:30:00Z"))).toBe("2026-11-26");
  });
});

describe("depositFieldError", () => {
  it("accepts a complete deposit", () => {
    expect(depositFieldError(deposit)).toBeNull();
  });

  it("refuses a future date and a short reference", () => {
    expect(depositFieldError({ ...deposit, depositedOn: "2026-11-26" })).toMatch(/future/);
    expect(depositFieldError({ ...deposit, reference: "ab" })).toMatch(/reference/);
  });
});

describe("writeoffFieldError", () => {
  const writeoff = {
    installmentId: "11111111-1111-1111-1111-111111111111",
    amount: "500",
    reason: "salon closed",
    remainingPaisa: 50_000,
  };

  it("accepts a write-off within the remaining balance", () => {
    expect(writeoffFieldError(writeoff)).toBeNull();
  });

  it("refuses an amount above the remaining balance and a short reason", () => {
    expect(writeoffFieldError({ ...writeoff, amount: "600" })).toMatch(/remaining/);
    expect(writeoffFieldError({ ...writeoff, reason: "no" })).toMatch(/reason/);
  });
});
