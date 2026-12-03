import { describe, expect, it } from "vitest";
import { cleanPakistaniBankNarration, parseCsvStatement, parsePaisa } from "./bank-parser";

describe("Bank Narration Cleaner for Pakistani Banks", () => {
  it("cleans Meezan Bank IBFT narration and extracts reference and counterparty", () => {
    const raw = "IBFT/9876543210/MEZN/GUL AHMED SALON";
    const res = cleanPakistaniBankNarration(raw);
    expect(res.channel).toBe("IBFT");
    expect(res.bank).toBe("Meezan Bank");
    expect(res.extractedReference).toBe("9876543210");
    expect(res.cleanDescription).toBe("GUL AHMED SALON");
  });

  it("cleans RAAST instant payment and extracts P2P transaction ID", () => {
    const raw = "RAAST/P2P/20261130RAAST001/PENG SALON DEFENCE";
    const res = cleanPakistaniBankNarration(raw);
    expect(res.channel).toBe("RAAST");
    expect(res.extractedReference).toBe("20261130RAAST001");
    expect(res.cleanDescription).toBe("PENG SALON DEFENCE");
  });

  it("identifies ATM Cash Deposit and extracts branch reference", () => {
    const raw = "ATM-CASH-DEP/BR0014/SEQ99182";
    const res = cleanPakistaniBankNarration(raw);
    expect(res.channel).toBe("ATM_DEPOSIT");
    expect(res.extractedReference).toBe("BR0014");
    expect(res.cleanDescription).toContain("SEQ99182");
  });

  it("identifies Bank Charges, FED, and SMS alerts", () => {
    const raw = "FED ON CASH WITHDRAWAL TAX";
    const res = cleanPakistaniBankNarration(raw);
    expect(res.channel).toBe("CHARGES");
  });
});

describe("Paisa Parser Precision", () => {
  it("converts PKR decimal strings to exact integer paisa without precision loss", () => {
    expect(parsePaisa("14000.00")).toBe(1400000);
    expect(parsePaisa("1400.50")).toBe(140050);
    expect(parsePaisa("850")).toBe(85000);
    expect(parsePaisa("-50.25")).toBe(-5025);
    expect(parsePaisa("1,250,000.00")).toBe(125000000);
    expect(parsePaisa(null)).toBe(0);
    expect(parsePaisa("")).toBe(0);
  });
});

describe("CSV Statement Parser", () => {
  it("parses multi-line CSV into typed statement records", () => {
    const csv = `Date,Description,Reference,Debit,Credit,Balance
2026-11-28,IBFT/TRF9901/MEZN/Toni and Guy Clifton,TRF9901,0,25000.00,125000.00
2026-11-28,ATM-CASH-DEP/0014/DEP8812,DEP8812,0,50000.00,175000.00
2026-11-28,SMS Alert Fee,SMS-01,15.00,0,174985.00`;

    const parsed = parseCsvStatement(csv);
    expect(parsed.length).toBe(3);

    // Line 1: IBFT
    expect(parsed[0].amountPaisa).toBe(2500000);
    expect(parsed[0].channel).toBe("IBFT");
    expect(parsed[0].cleanDescription).toBe("Toni and Guy Clifton");
    expect(parsed[0].reference).toBe("TRF9901");
    expect(parsed[0].dedupHash).toBeDefined();

    // Line 2: ATM Cash Deposit
    expect(parsed[1].amountPaisa).toBe(5000000);
    expect(parsed[1].channel).toBe("ATM_DEPOSIT");

    // Line 3: SMS Fee (Debit)
    expect(parsed[2].amountPaisa).toBe(-1500);
    expect(parsed[2].channel).toBe("CHARGES");
  });
});
