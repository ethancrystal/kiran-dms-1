// Checks for the office bank-deposit and receivable write-off forms.
// The database still decides. These checks only stop a blank or mistyped field
// before the round trip, using the same bounds as app.office_record_bank_deposit
// and app.owner_writeoff_receivable.

import { toPaisa } from "./money";

const DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

export type DepositFields = {
  amount: string;
  bankName: string;
  reference: string;
  depositedOn: string;
  note: string;
  /** Karachi calendar date, YYYY-MM-DD. The database refuses a later date. */
  today: string;
};

export type WriteoffFields = {
  installmentId: string;
  amount: string;
  reason: string;
  /** Remaining paisa of the chosen installment, when the page has loaded it. */
  remainingPaisa?: number;
};

/** Karachi calendar date as YYYY-MM-DD. */
export function karachiDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Null when the deposit fields are acceptable to send. */
export function depositFieldError(fields: DepositFields): string | null {
  const paisa = toPaisa(fields.amount);
  if (paisa === null || paisa <= 0) return "Enter the amount in rupees, for example 1500 or 1500.50.";
  const bank = fields.bankName.trim();
  if (bank.length < 2 || bank.length > 80) return "Enter a bank name (2 to 80 characters).";
  const reference = fields.reference.trim();
  if (reference.length < 3 || reference.length > 80) return "Enter a deposit slip or bank reference (3 to 80 characters).";
  if (!DATE.test(fields.depositedOn)) return "Enter the deposit date.";
  if (fields.depositedOn > fields.today) return "The deposit date cannot be in the future.";
  const note = fields.note.trim();
  if (note.length > 300) return "The note must be 300 characters or fewer.";
  return null;
}

/** Null when the write-off fields are acceptable to send. */
export function writeoffFieldError(fields: WriteoffFields): string | null {
  if (!fields.installmentId) return "Choose the installment to write off.";
  const paisa = toPaisa(fields.amount);
  if (paisa === null || paisa <= 0) return "Enter the amount in rupees, for example 1500 or 1500.50.";
  if (fields.remainingPaisa !== undefined && paisa > fields.remainingPaisa) {
    return "The write-off is larger than the remaining balance of this installment.";
  }
  const reason = fields.reason.trim();
  if (reason.length < 5 || reason.length > 300) return "Enter a reason of 5 to 300 characters.";
  return null;
}
