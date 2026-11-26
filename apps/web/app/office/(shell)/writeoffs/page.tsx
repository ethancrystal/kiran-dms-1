"use client";
import { useCallback, useEffect, useState } from "react";
import { ListState } from "@/components/confirm-action";
import { rupees, toPaisa } from "@/lib/money";
import { writeoffFieldError } from "@/lib/office-money-forms";
import { db, rows, rpc } from "@/lib/rpc";
import { when } from "@/lib/time";

type Salon = { id: string; name: string | null };
type Installment = {
  installment_id: string;
  invoice_number: string;
  seq: number;
  of_count: number;
  due_on: string;
  remaining_paisa: number;
};
type Writeoff = {
  writeoff_id: string;
  number: string;
  salon_id: string;
  salon_name: string | null;
  invoice_number: string;
  installment_seq: number;
  amount_paisa: number;
  reason: string;
  approved_by_name: string;
  created_at: string;
};

// Receivable write-offs. app.owner_writeoff_receivable records the amount against one installment
// in a single step and currently requires the owner (assert_owner). A manager who submits is
// refused in the database's own words. Maker != checker is not part of this function.
export default function Writeoffs() {
  const [list, setList] = useState<Writeoff[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setList((await rpc<Writeoff[]>("office_writeoffs")) ?? []);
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
      <h1>Write-offs</h1>
      <p className="muted">
        Write off an installment that will not be collected. The database accepts this from the owner, in one step, and refuses
        anyone else. The amount cannot exceed what that installment still owes.
      </p>
      {notice && <output className="ok">{notice}</output>}
      <WriteoffForm
        onDone={async (number) => {
          setNotice(`Recorded write-off ${number}.`);
          await load();
        }}
      />
      <h2>Recent write-offs</h2>
      <ListState loading={loading} error={error} empty={list.length === 0} emptyText="No write-offs yet." />
      {!loading && !error && list.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Number</th>
              <th>Salon</th>
              <th>Installment</th>
              <th>Amount</th>
              <th>Reason</th>
              <th>Recorded</th>
            </tr>
          </thead>
          <tbody>
            {list.map((w) => (
              <tr key={w.writeoff_id}>
                <td data-label="Number">{w.number}</td>
                <td data-label="Salon">{w.salon_name ?? "Unnamed salon"}</td>
                <td data-label="Installment">
                  {w.invoice_number} · {w.installment_seq}
                </td>
                <td data-label="Amount">{rupees(w.amount_paisa)}</td>
                <td data-label="Reason">{w.reason}</td>
                <td data-label="Recorded">
                  {when(w.created_at)} <span className="muted">by {w.approved_by_name}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function WriteoffForm({ onDone }: { onDone: (number: string) => Promise<void> }) {
  const [query, setQuery] = useState("");
  const [salons, setSalons] = useState<Salon[]>([]);
  const [salonId, setSalonId] = useState("");
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [installmentId, setInstallmentId] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clientId, setClientId] = useState(() => crypto.randomUUID());

  const chosen = installments.find((i) => i.installment_id === installmentId);

  const findSalons = async () => {
    setError(null);
    const term = query.trim();
    if (term.length < 2) {
      setError("Type at least 2 letters of the salon name.");
      return;
    }
    const escaped = term.replace(/[%_\\]/g, "\\$&");
    try {
      const found = await rows<Salon>(
        db().from("salon").select("id, name").ilike("name", `%${escaped}%`).order("name").limit(20),
      );
      setSalons(found);
      if (found.length === 0) setError("No salon matches that name.");
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const chooseSalon = async (id: string) => {
    setSalonId(id);
    setInstallmentId("");
    setInstallments([]);
    setError(null);
    try {
      setInstallments((await rpc<Installment[]>("office_salon_open_installments", { p_salon_id: id })) ?? []);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const problem = writeoffFieldError({
          installmentId,
          amount,
          reason,
          remainingPaisa: chosen ? Number(chosen.remaining_paisa) : undefined,
        });
        if (problem) {
          setError(problem);
          return;
        }
        setBusy(true);
        try {
          const paisa = toPaisa(amount);
          if (paisa === null) throw new Error("Enter the amount in rupees, for example 1500 or 1500.50.");
          const row = await rpc<{ number: string }>("owner_writeoff_receivable", {
            p_client_id: clientId,
            p_installment_id: installmentId,
            p_amount_paisa: paisa,
            p_reason: reason.trim(),
          });
          setAmount("");
          setReason("");
          setClientId(crypto.randomUUID());
          if (salonId) await chooseSalon(salonId);
          await onDone(row.number);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Write off an installment</h2>
      <label htmlFor="writeoff-salon-q">Salon name</label>
      <input id="writeoff-salon-q" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={80} />
      <button
        type="button"
        onClick={() => {
          void findSalons();
        }}
      >
        Find salon
      </button>
      {salons.length > 0 && (
        <label htmlFor="writeoff-salon">
          Matching salons
          <select
            id="writeoff-salon"
            value={salonId}
            onChange={(e) => {
              const id = e.target.value;
              if (!id) {
                setSalonId("");
                setInstallmentId("");
                setInstallments([]);
                return;
              }
              void chooseSalon(id);
            }}
          >
            <option value="">Choose a salon</option>
            {salons.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name ?? "Unnamed salon"}
              </option>
            ))}
          </select>
        </label>
      )}
      {salonId && (
        <label htmlFor="writeoff-inst">
          Open installment
          <select id="writeoff-inst" value={installmentId} onChange={(e) => setInstallmentId(e.target.value)}>
            <option value="">{installments.length === 0 ? "Nothing is still owed" : "Choose an installment"}</option>
            {installments.map((i) => (
              <option key={i.installment_id} value={i.installment_id}>
                {i.invoice_number} · {i.seq} of {i.of_count} · due {i.due_on} · {rupees(i.remaining_paisa)} left
              </option>
            ))}
          </select>
        </label>
      )}
      <label htmlFor="writeoff-amount">Amount (Rs)</label>
      <input
        id="writeoff-amount"
        inputMode="decimal"
        autoComplete="off"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        maxLength={12}
        required
      />
      <label htmlFor="writeoff-reason">Reason</label>
      <input id="writeoff-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} required />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? "Recording…" : "Record write-off"}
      </button>
    </form>
  );
}
