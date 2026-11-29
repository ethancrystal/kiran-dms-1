"use client";
import type { ProductDisputeRow } from "@kiran/shared";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Loading } from "@/components/page-state";
import { BilingualTooltip } from "@/components/salon/bilingual-tooltip";
import { fullDay } from "@/lib/documents";
import { rupees } from "@/lib/money";
import { rpc } from "@/lib/rpc";
import { when } from "@/lib/time";

type Row = {
  invoice_id: string;
  number: string;
  issued_at: string;
  total_paisa: number;
  paid_paisa: number;
  outstanding_paisa: number;
};

const SEVENTY_TWO_HOURS_MS = 72 * 60 * 60 * 1000;

// The salon's own issued invoices (P1-31, D-49), from app.salon_my_invoices, which finds the salon from this login's
// active membership and takes no salon id. Each opens as the invoice that was issued, with its payments up to date.
// Includes 72-hour product dispute submission status and tracking.
export function SalonInvoices() {
  const [list, setList] = useState<Row[] | null>(null);
  const [disputes, setDisputes] = useState<ProductDisputeRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const [invoices, disputeList] = await Promise.all([
          rpc<Row[]>("salon_my_invoices"),
          rpc<ProductDisputeRow[]>("salon_list_product_disputes").catch(() => []),
        ]);
        setList(invoices ?? []);
        setDisputes(disputeList ?? []);
      } catch (e) {
        setError((e as Error).message);
      }
    };
    void load();
  }, []);

  return (
    <section className="card" aria-labelledby="invoices-h">
      <h2 id="invoices-h">My invoices</h2>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!list && !error && <Loading />}
      {list && list.length === 0 && <p className="muted">You have no invoices yet. One is issued when a delivery is approved.</p>}
      {list && list.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Invoice</th>
              <th>Date</th>
              <th>Amount</th>
              <th>Paid</th>
              <th>Still to pay</th>
              <th>Dispute Status</th>
            </tr>
          </thead>
          <tbody>
            {list.map((i) => {
              const invoiceAgeMs = Date.now() - new Date(i.issued_at).getTime();
              const isEligibleForDispute = !Number.isNaN(invoiceAgeMs) && invoiceAgeMs <= SEVENTY_TWO_HOURS_MS;
              const matchingDispute = disputes?.find((d) => d.invoice_id === i.invoice_id);

              return (
                <tr key={i.invoice_id} data-testid="salon-invoice-row">
                  <td>
                    <Link href={`/salon/invoices/${i.invoice_id}`}>{i.number}</Link>
                  </td>
                  <td>{fullDay(i.issued_at.slice(0, 10))}</td>
                  <td>{rupees(i.total_paisa)}</td>
                  <td>{rupees(i.paid_paisa)}</td>
                  <td>{rupees(i.outstanding_paisa)}</td>
                  <td>
                    {matchingDispute ? (
                      <span
                        className={`badge ${
                          matchingDispute.status === "credit_approved"
                            ? "bg-emerald-100 text-emerald-800"
                            : matchingDispute.status === "rejected"
                              ? "bg-red-100 text-red-800"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        <BilingualTooltip
                          en={
                            matchingDispute.status === "credit_approved"
                              ? `Credit Note ${matchingDispute.credit_note_number ?? ""}`
                              : matchingDispute.status === "rejected"
                                ? "Dispute Rejected"
                                : "Dispute Under Review"
                          }
                          ur={
                            matchingDispute.status === "credit_approved"
                              ? "رقم واپس کر دی گئی"
                              : matchingDispute.status === "rejected"
                                ? "مسترد شدہ"
                                : "زیرِ جائزہ"
                          }
                          urRoman={
                            matchingDispute.status === "credit_approved"
                              ? "Credit Note jaari"
                              : matchingDispute.status === "rejected"
                                ? "Mustarad"
                                : "Jaanch mein"
                          }
                        />
                      </span>
                    ) : isEligibleForDispute ? (
                      <Link href={`/salon/invoices/${i.invoice_id}`} className="text-xs text-blue-600 hover:underline">
                        <BilingualTooltip en="Eligible (72h)" ur="تنازعہ ممکن ہے" urRoman="72 ghantay mein tanaza mumkin" />
                      </Link>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {/* Product Disputes History Table */}
      {disputes && disputes.length > 0 && (
        <div className="mt-6 border-t border-slate-200 pt-4">
          <h3 className="text-sm font-bold text-slate-800 mb-2">
            <BilingualTooltip en="Product Disputes & Claims" ur="سامان کے تنازعات" urRoman="Saman ke tanazaat" />
          </h3>
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-600">
                <th className="py-2">Dispute #</th>
                <th className="py-2">Invoice</th>
                <th className="py-2">Claim Total</th>
                <th className="py-2">Status</th>
                <th className="py-2">Resolution / Credit Note</th>
                <th className="py-2">Submitted</th>
              </tr>
            </thead>
            <tbody>
              {disputes.map((d) => (
                <tr key={d.id} className="border-b border-slate-100">
                  <td className="py-2 font-mono font-semibold">{d.dispute_number}</td>
                  <td className="py-2 font-mono">{d.invoice_number ?? d.invoice_id.slice(0, 8)}</td>
                  <td className="py-2 font-semibold text-slate-900">{rupees(d.total_disputed_paisa)}</td>
                  <td className="py-2">
                    <span
                      className={`badge ${
                        d.status === "credit_approved"
                          ? "bg-emerald-100 text-emerald-800"
                          : d.status === "rejected"
                            ? "bg-red-100 text-red-800"
                            : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      <BilingualTooltip
                        en={d.status.replace("_", " ").toUpperCase()}
                        ur={d.status === "credit_approved" ? "منظور شدہ" : d.status === "rejected" ? "مسترد شدہ" : "زیرِ جائزہ"}
                        urRoman={
                          d.status === "credit_approved" ? "Manzoor" : d.status === "rejected" ? "Mustarad" : "Jaanch mein"
                        }
                      />
                    </span>
                  </td>
                  <td className="py-2">
                    {d.credit_note_number ? (
                      <span className="text-emerald-700 font-semibold">
                        {d.credit_note_number} ({rupees(d.total_credited_paisa)})
                      </span>
                    ) : d.resolution_note ? (
                      <span className="text-slate-600 italic">{d.resolution_note}</span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-2 text-slate-500">{when(d.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
