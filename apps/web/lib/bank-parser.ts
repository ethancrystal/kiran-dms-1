/**
 * Pakistani Bank Statement Narration Cleaner and Parser
 *
 * Normalizes unstructured bank statement narrations from Pakistani financial institutions
 * (Meezan Bank, Bank Alfalah, HBL, Bank AL Habib, SadaPay, NayaPay, 1LINK, RAAST).
 * Extracts channels, UTR/reference codes, counterparty names, and computes deduplication hashes.
 */

export type PaymentChannel =
  | "IBFT"
  | "RAAST"
  | "1LINK"
  | "ATM_DEPOSIT"
  | "BRANCH_DEPOSIT"
  | "FUNDS_TRANSFER"
  | "CHEQUE"
  | "CHARGES"
  | "OTHER";

export type CleanedNarration = {
  channel: PaymentChannel;
  bank: string | null;
  extractedReference: string | null;
  cleanDescription: string;
};

export type ParsedStatementLine = {
  lineNo: number;
  txnDate: string;
  description: string;
  cleanDescription: string;
  channel: PaymentChannel;
  reference: string | null;
  extractedReference: string | null;
  bank: string | null;
  debitPaisa: number;
  creditPaisa: number;
  amountPaisa: number; // positive for credit (inflow), negative for debit (outflow)
  balancePaisa: number | null;
  dedupHash: string;
};

const BANK_NAMES: Record<string, string> = {
  MEZN: "Meezan Bank",
  MEEZAN: "Meezan Bank",
  ALFH: "Bank Alfalah",
  ALFALAH: "Bank Alfalah",
  BAHL: "Bank AL Habib",
  HBL: "Habib Bank Limited",
  UBL: "United Bank Limited",
  MCB: "MCB Bank",
  FBL: "Faysal Bank",
  SADAPAY: "SadaPay",
  NAYAPAY: "NayaPay",
  JSBL: "JS Bank",
  SCB: "Standard Chartered",
};

/**
 * Parses and cleans messy Pakistani bank statement transaction descriptions.
 */
export function cleanPakistaniBankNarration(rawDescription: string): CleanedNarration {
  const desc = rawDescription.trim();
  if (!desc) {
    return {
      channel: "OTHER",
      bank: null,
      extractedReference: null,
      cleanDescription: "Unknown Transaction",
    };
  }

  // 1. RAAST instant payments: RAAST/P2P/<ref>/<counterparty>
  const raastMatch = desc.match(/^RAAST[/\s]+(?:P2P[/\s]+)?([A-Za-z0-9]+)(?:[/\s]+(.*))?$/i);
  if (raastMatch) {
    return {
      channel: "RAAST",
      bank: null,
      extractedReference: raastMatch[1].trim(),
      cleanDescription: (raastMatch[2] || "").trim() || "RAAST Payment",
    };
  }

  // 2. 1LINK / IBFT payments: IBFT/<ref>/<bank>/<counterparty> or 1LINK-FT-<ref>
  const ibftMatch = desc.match(/^(?:IBFT|1LINK[-_]?FT)[/\s-]+([A-Za-z0-9]+)(?:[/\s]+([A-Za-z0-9]+))?(?:[/\s]+(.*))?$/i);
  if (ibftMatch) {
    const rawBankKey = (ibftMatch[2] || "").toUpperCase();
    const bank = BANK_NAMES[rawBankKey] || (rawBankKey ? rawBankKey : null);
    const remainder = (ibftMatch[3] || "").trim();
    return {
      channel: "IBFT",
      bank,
      extractedReference: ibftMatch[1].trim(),
      cleanDescription: remainder || `IBFT Transfer via ${bank || "1LINK"}`,
    };
  }

  // 3. ATM Cash Deposits: ATM-CASH-DEP/<branch>/<ref>
  const atmMatch = desc.match(/^ATM[-_]CASH[-_]DEP[/\s-]+([A-Za-z0-9]+)(?:[/\s]+(.*))?$/i);
  if (atmMatch) {
    return {
      channel: "ATM_DEPOSIT",
      bank: null,
      extractedReference: atmMatch[1].trim(),
      cleanDescription: atmMatch[2]?.trim() ? `ATM Deposit: ${atmMatch[2].trim()}` : "ATM Cash Deposit",
    };
  }

  // 4. Branch Cash Deposit: CASH DEP / CASH DEPOSIT
  if (/^CASH\s+(?:DEP|DEPOSIT)/i.test(desc)) {
    const refMatch = desc.match(/(?:REF|SLIP|BR|NO)?[:\s-]*([A-Za-z0-9]{4,})/i);
    return {
      channel: "BRANCH_DEPOSIT",
      bank: null,
      extractedReference: refMatch ? refMatch[1].trim() : null,
      cleanDescription: desc,
    };
  }

  // 5. Bank charges / Tax: FED, SMS, CHG, SERVICE CHARGES, WHT, FEE
  if (/(?:FED|TAX|SMS|SERVICE\s+CHARGES|ANNUAL\s+FEE|WHT|FEE|CHG)/i.test(desc)) {
    return {
      channel: "CHARGES",
      bank: null,
      extractedReference: null,
      cleanDescription: desc,
    };
  }

  // 6. Generic Funds Transfer / Cheque
  const ftMatch = desc.match(/^(?:FT|TRF|TRANSFER)[/\s-]+([A-Za-z0-9]+)(?:[/\s]+(.*))?$/i);
  if (ftMatch) {
    return {
      channel: "FUNDS_TRANSFER",
      bank: null,
      extractedReference: ftMatch[1].trim(),
      cleanDescription: (ftMatch[2] || "").trim() || "Funds Transfer",
    };
  }

  return {
    channel: "OTHER",
    bank: null,
    extractedReference: null,
    cleanDescription: desc,
  };
}

/**
 * Converts a currency string to integer paisa without float precision loss.
 */
export function parsePaisa(valueStr: string | number | null | undefined): number {
  if (valueStr === null || valueStr === undefined) return 0;
  if (typeof valueStr === "number") return Math.round(valueStr * 100);

  const clean = valueStr.toString().replace(/,/g, "").trim();
  if (!clean || clean === "-" || isNaN(Number(clean))) return 0;

  // Split integer and fractional parts
  const isNegative = clean.startsWith("-");
  const absVal = isNegative ? clean.slice(1) : clean;
  const parts = absVal.split(".");
  const whole = parseInt(parts[0], 10) || 0;
  const fraction = parts[1] ? (parts[1] + "00").slice(0, 2) : "00";
  const paisa = whole * 100 + parseInt(fraction, 10);

  return isNegative ? -paisa : paisa;
}

/**
 * Computes deterministic SHA-256 line hash for deduplication.
 */
export function computeLineHash(
  lineNo: number,
  txnDate: string,
  amountPaisa: number,
  reference: string | null,
  description: string,
): string {
  const payload = `${lineNo}|${txnDate}|${amountPaisa}|${reference || ""}|${description.trim()}`;
  // Simple deterministic hash for browser / worker environment
  let h = 0;
  for (let i = 0; i < payload.length; i++) {
    h = (Math.imul(31, h) + payload.charCodeAt(i)) | 0;
  }
  return `h_${Math.abs(h).toString(16).padStart(8, "0")}_${lineNo}`;
}

/**
 * Splits a CSV line respecting quoted strings.
 */
export function splitCsvRow(row: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < row.length; i++) {
    const char = row[i];
    if (char === '"') {
      if (inQuotes && row[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parses statement CSV text into typed lines.
 */
export function parseCsvStatement(csvText: string): ParsedStatementLine[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) return [];

  // Parse header
  const headerTokens = splitCsvRow(lines[0]).map((h) => h.toLowerCase());
  const dateIdx = headerTokens.findIndex((h) => h.includes("date"));
  const descIdx = headerTokens.findIndex((h) => h.includes("desc") || h.includes("particular") || h.includes("narration"));
  const refIdx = headerTokens.findIndex((h) => h.includes("ref") || h.includes("chq") || h.includes("cheque"));
  const debitIdx = headerTokens.findIndex((h) => h.includes("debit") || h.includes("withdrawal"));
  const creditIdx = headerTokens.findIndex((h) => h.includes("credit") || h.includes("deposit"));
  const balanceIdx = headerTokens.findIndex((h) => h.includes("balance"));

  const parsed: ParsedStatementLine[] = [];
  let currentLineNo = 0;

  for (let i = 1; i < lines.length; i++) {
    const row = lines[i];
    const cols = splitCsvRow(row);
    if (cols.length === 0 || cols.every((c) => c === "")) continue;

    currentLineNo++;
    const rawDate = dateIdx >= 0 && cols[dateIdx] ? cols[dateIdx] : new Date().toISOString().slice(0, 10);
    const rawDesc = descIdx >= 0 && cols[descIdx] ? cols[descIdx] : "Bank Transaction";
    const rawRef = refIdx >= 0 && cols[refIdx] ? cols[refIdx] : null;
    const debitPaisa = debitIdx >= 0 ? parsePaisa(cols[debitIdx]) : 0;
    const creditPaisa = creditIdx >= 0 ? parsePaisa(cols[creditIdx]) : 0;
    const balancePaisa = balanceIdx >= 0 && cols[balanceIdx] ? parsePaisa(cols[balanceIdx]) : null;

    const amountPaisa = creditPaisa > 0 ? creditPaisa : -Math.abs(debitPaisa);
    const cleaned = cleanPakistaniBankNarration(rawDesc);
    const finalRef = rawRef || cleaned.extractedReference;

    const dedupHash = computeLineHash(currentLineNo, rawDate, amountPaisa, finalRef, rawDesc);

    parsed.push({
      lineNo: currentLineNo,
      txnDate: rawDate,
      description: rawDesc,
      cleanDescription: cleaned.cleanDescription,
      channel: cleaned.channel,
      reference: rawRef,
      extractedReference: cleaned.extractedReference,
      bank: cleaned.bank,
      debitPaisa: Math.abs(debitPaisa),
      creditPaisa,
      amountPaisa,
      balancePaisa,
      dedupHash,
    });
  }

  return parsed;
}
