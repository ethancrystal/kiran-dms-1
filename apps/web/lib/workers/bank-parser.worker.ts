import { type ParsedStatementLine, parseCsvStatement } from "../bank-parser";

/**
 * Web Worker for off-thread bank statement CSV parsing.
 */
self.onmessage = (event: MessageEvent<{ csvText: string }>) => {
  const { csvText } = event.data;
  try {
    const lines: ParsedStatementLine[] = parseCsvStatement(csvText);
    self.postMessage({ ok: true, lines });
  } catch (err) {
    self.postMessage({ ok: false, error: (err as Error).message });
  }
};
