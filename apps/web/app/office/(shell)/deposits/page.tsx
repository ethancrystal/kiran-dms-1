"use client";
import { useCallback, useEffect, useState } from "react";
import { ListState } from "@/components/confirm-action";
import { rupees, toPaisa } from "@/lib/money";
import { depositFieldError, karachiDate } from "@/lib/office-money-forms";
import { rpc } from "@/lib/rpc";
import { when } from "@/lib/time";

type Cash = { balance_paisa: number };
type Deposit = {
  deposit_id: string;
  amount_paisa: number;
  bank_name: string;
  reference: string;
  deposited_on: string;
  note: string | null;
  recorded_by_name: string;
  created_at: string;
};

// Bank deposits (PAY-c, CTL-04). app.office_record_bank_deposit moves the amount from office cash
// to bank cash in one step, refuses more than the office holds, and replays the same client id.
// This page shows the database's list and its refusal, and does not invent a success.
export default function BankDeposits() {
  const [office, setOffice] = useState<Cash | null>(null);
  const [list, setList] = useState<Deposit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cash, deposits] = await Promise.all([rpc<Cash[]>("office_cash_position"), rpc<Deposit[]>("office_bank_deposits")]);
      setOffice(cash?.[0] ?? null);
      setList(deposits ?? []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <h1>Bank deposits</h1>
      <p className="muted">
        Record cash the office has paid into the bank. The amount leaves office cash and is kept as a bank deposit. A deposit
        larger than the cash on hand is refused.
      </p>
      {office && (
        <p>
          Office cash on hand: <strong>{rupees(office.balance_paisa)}</strong>
        </p>
      )}
      {notice && <output className="ok">{notice}</output>}
      <DepositForm
        onDone={async (reference) => {
          setNotice(`Recorded the deposit ${reference}.`);
          await load();
        }}
      />
      <h2>Recent deposits</h2>
      <ListState loading={loading} error={error} empty={list.length === 0} emptyText="No bank deposits yet." />
      {!loading && !error && list.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Amount</th>
              <th>Bank</th>
              <th>Reference</th>
              <th>Recorded</th>
            </tr>
          </thead>
          <tbody>
            {list.map((d) => (
              <tr key={d.deposit_id}>
                <td data-label="Date">{d.deposited_on}</td>
                <td data-label="Amount">{rupees(d.amount_paisa)}</td>
                <td data-label="Bank">{d.bank_name}</td>
                <td data-label="Reference">
                  {d.reference}
                  {d.note ? <span className="muted"> · {d.note}</span> : null}
                </td>
                <td data-label="Recorded">
                  {when(d.created_at)} <span className="muted">by {d.recorded_by_name}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function DepositForm({ onDone }: { onDone: (reference: string) => Promise<void> }) {
  const [amount, setAmount] = useState("");
  const [bankName, setBankName] = useState("");
  const [reference, setReference] = useState("");
  const [depositedOn, setDepositedOn] = useState(() => karachiDate());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clientId, setClientId] = useState(() => crypto.randomUUID());

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const fields = { amount, bankName, reference, depositedOn, note, today: karachiDate() };
        const problem = depositFieldError(fields);
        if (problem) {
          setError(problem);
          return;
        }
        setBusy(true);
        try {
          const paisa = toPaisa(amount);
          if (paisa === null) throw new Error("Enter the amount in rupees, for example 1500 or 1500.50.");
          await rpc("office_record_bank_deposit", {
            p_client_id: clientId,
            p_amount_paisa: paisa,
            p_bank_name: bankName.trim(),
            p_reference: reference.trim(),
            p_deposited_on: depositedOn,
            p_note: note.trim() || null,
          });
          const recorded = reference.trim();
          setAmount("");
          setBankName("");
          setReference("");
          setNote("");
          setDepositedOn(karachiDate());
          setClientId(crypto.randomUUID());
          await onDone(recorded);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Record a deposit</h2>
      <label htmlFor="deposit-amount">Amount (Rs)</label>
      <input
        id="deposit-amount"
        inputMode="decimal"
        autoComplete="off"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        maxLength={12}
        required
      />
      <label htmlFor="deposit-bank">Bank name</label>
      <input id="deposit-bank" value={bankName} onChange={(e) => setBankName(e.target.value)} maxLength={80} required />
      <label htmlFor="deposit-ref">Slip or bank reference</label>
      <input id="deposit-ref" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} required />
      <label htmlFor="deposit-on">Deposited on</label>
      <input id="deposit-on" type="date" value={depositedOn} onChange={(e) => setDepositedOn(e.target.value)} required />
      <label htmlFor="deposit-note">Note (optional)</label>
      <input id="deposit-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? "Recording…" : "Record deposit"}
      </button>
    </form>
  );
}
