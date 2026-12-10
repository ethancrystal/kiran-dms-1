"use client";
import { useCallback, useEffect, useState } from "react";
import { ListState } from "@/components/confirm-action";
import { rupees } from "@/lib/money";
import { db, rows, rpc } from "@/lib/rpc";

type CreditNoteRecord = {
  credit_note_id: string;
  credit_note_number: string;
  issued_at: string;
  salon_id: string;
  salon_name: string;
  invoice_id: string | null;
  invoice_number: string | null;
  return_id: string | null;
  return_number: string | null;
  amount_paisa: number;
  reason: string;
  issued_by_name: string;
};

type CreditNoteDoc = {
  credit_note_id: string;
  number: string;
  issued_at: string;
  invoice_number: string | null;
  amount_paisa: number;
  reason: string;
  issued_by: string;
  salon: {
    id: string;
    name: string;
    address: string | null;
    area: string | null;
  };
  lines: Array<{
    line_no: number;
    sku_code: string;
    product_name: string;
    variant: string;
    qty: number;
    unit_price_paisa: number;
    line_total_paisa: number;
    condition: string;
  }>;
};

type SalonOption = {
  id: string;
  name: string;
  area_name?: string;
};

export default function CreditNotesPage() {
  const [creditNotes, setCreditNotes] = useState<CreditNoteRecord[]>([]);
  const [salons, setSalons] = useState<SalonOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Issue Direct Credit Note Modal
  const [showDirectModal, setShowDirectModal] = useState(false);
  const [selectedSalonId, setSelectedSalonId] = useState("");
  const [invoiceId, setInvoiceId] = useState("");
  const [amountRupees, setAmountRupees] = useState("");
  const [reason, setReason] = useState("");

  // Document View Modal
  const [selectedDoc, setSelectedDoc] = useState<CreditNoteDoc | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await rpc<CreditNoteRecord[]>("office_list_credit_notes");
      setCreditNotes(data ?? []);

      const salonRows = await rows<{
        id: string;
        name: string | null;
        area: { name: string } | Array<{ name: string }> | null;
      }>(db().from("salon").select("id, name, area(name)").order("name"));
      setSalons(
        salonRows.map((s) => {
          const areaName = Array.isArray(s.area) ? s.area[0]?.name : s.area?.name;
          return { id: s.id, name: s.name ?? "Unnamed salon", area_name: areaName };
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleIssueDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = Number.parseFloat(amountRupees);
    if (!selectedSalonId || Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      setError("Please select a Salon and specify a valid amount in Rupees.");
      return;
    }
    if (!reason || reason.trim().length < 3) {
      setError("Reason must be at least 3 characters.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const amountPaisa = Math.round(parsedAmount * 100);
      const res = await rpc<{
        credit_note_id: string;
        credit_note_number: string;
        amount_paisa: number;
        status: string;
      }>("office_issue_direct_credit_note", {
        p_client_id: crypto.randomUUID(),
        p_salon_id: selectedSalonId,
        p_invoice_id: invoiceId.trim() || null,
        p_amount_paisa: amountPaisa,
        p_reason: reason.trim(),
      });

      setNotice(
        `Direct Credit Note ${res.credit_note_number} (${rupees(res.amount_paisa)}) issued successfully and applied to open installments.`,
      );
      setShowDirectModal(false);
      setSelectedSalonId("");
      setInvoiceId("");
      setAmountRupees("");
      setReason("");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewDoc = async (cnId: string) => {
    setLoadingDoc(true);
    setError(null);
    try {
      const doc = await rpc<CreditNoteDoc>("credit_note_document", {
        p_credit_note_id: cnId,
      });
      setSelectedDoc(doc);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingDoc(false);
    }
  };

  const totalAmountPaisa = creditNotes.reduce((acc, c) => acc + (c.amount_paisa || 0), 0);
  const returnsCreditNotesCount = creditNotes.filter((c) => c.return_id).length;
  const directCreditNotesCount = creditNotes.filter((c) => !c.return_id).length;

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
        <div>
          <h1>Credit Notes (کریڈٹ نوٹس / ادھار کٹوتی)</h1>
          <p className="muted">
            All credit notes issued against customer returns (ORD-06) and direct billing/price adjustments. Credits automatically
            offset open salon installments.
          </p>
        </div>
        <button type="button" onClick={() => setShowDirectModal(true)} style={{ fontWeight: "bold" }}>
          + Issue Direct Credit Note (براہ راست کریڈٹ جاری کریں)
        </button>
      </div>

      {notice && <output className="ok">{notice}</output>}
      {error && <output className="error">{error}</output>}

      <section
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "1rem",
          marginBottom: "1.5rem",
        }}
      >
        <div style={{ padding: "1rem", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
          <div className="muted" style={{ fontSize: "0.85rem" }}>
            Total Credit Notes (کل کریڈٹ نوٹس)
          </div>
          <strong style={{ fontSize: "1.3rem" }}>{creditNotes.length}</strong>
        </div>
        <div style={{ padding: "1rem", background: "#f0fdf4", borderRadius: "8px", border: "1px solid #bbf7d0" }}>
          <div className="muted" style={{ fontSize: "0.85rem", color: "#166534" }}>
            Total Amount Credited (کل کٹوتی رقم)
          </div>
          <strong style={{ fontSize: "1.3rem", color: "#15803d" }}>{rupees(totalAmountPaisa)}</strong>
        </div>
        <div style={{ padding: "1rem", background: "#eff6ff", borderRadius: "8px", border: "1px solid #bfdbfe" }}>
          <div className="muted" style={{ fontSize: "0.85rem", color: "#1e40af" }}>
            Returns vs Commercial (واپسی بمقابلہ تجارتی)
          </div>
          <strong style={{ fontSize: "1.1rem", color: "#1d4ed8" }}>
            {returnsCreditNotesCount} Return / {directCreditNotesCount} Direct
          </strong>
        </div>
      </section>

      {/* Direct Credit Note Modal */}
      {showDirectModal && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "1rem",
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: "8px",
              maxWidth: "550px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "1.5rem",
            }}
          >
            <h2>Issue Direct Credit Note (براہ راست کریڈٹ نوٹ)</h2>
            <p className="muted" style={{ fontSize: "0.9rem", marginBottom: "1rem" }}>
              Issue a commercial credit note for price corrections, bulk discount adjustments, or goodwill concessions.
            </p>
            <form onSubmit={handleIssueDirect}>
              <div style={{ marginBottom: "1rem" }}>
                <label htmlFor="direct-salon-id" style={{ display: "block", fontWeight: "bold", marginBottom: "0.25rem" }}>
                  Salon (سیلون / کسٹمر) *
                </label>
                <select
                  id="direct-salon-id"
                  value={selectedSalonId}
                  onChange={(e) => setSelectedSalonId(e.target.value)}
                  required
                  style={{ width: "100%", padding: "0.5rem" }}
                >
                  <option value="">-- Select Salon --</option>
                  {salons.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} {s.area_name ? `(${s.area_name})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ marginBottom: "1rem" }}>
                <label htmlFor="direct-amount-pkr" style={{ display: "block", fontWeight: "bold", marginBottom: "0.25rem" }}>
                  Credit Amount in PKR (کریڈٹ رقم روپے میں) *
                </label>
                <input
                  id="direct-amount-pkr"
                  type="number"
                  step="0.01"
                  min="1"
                  placeholder="e.g. 5000"
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  required
                  style={{ width: "100%", padding: "0.5rem" }}
                />
              </div>

              <div style={{ marginBottom: "1rem" }}>
                <label htmlFor="direct-invoice-id" style={{ display: "block", fontWeight: "bold", marginBottom: "0.25rem" }}>
                  Specific Invoice UUID (انوس نمبر - اختیاری)
                </label>
                <input
                  id="direct-invoice-id"
                  type="text"
                  placeholder="Optional Invoice ID to target specific installments"
                  value={invoiceId}
                  onChange={(e) => setInvoiceId(e.target.value)}
                  style={{ width: "100%", padding: "0.5rem" }}
                />
              </div>

              <div style={{ marginBottom: "1.5rem" }}>
                <label htmlFor="direct-reason" style={{ display: "block", fontWeight: "bold", marginBottom: "0.25rem" }}>
                  Reason (کریڈٹ کی وجہ) *
                </label>
                <textarea
                  id="direct-reason"
                  rows={2}
                  placeholder="e.g. Commercial discount, agreed price dispute settlement, volume rebate"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required
                  style={{ width: "100%", padding: "0.5rem" }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                <button type="button" onClick={() => setShowDirectModal(false)} disabled={submitting}>
                  Cancel (منسوخ)
                </button>
                <button type="submit" disabled={submitting} style={{ fontWeight: "bold" }}>
                  {submitting ? "Issuing..." : "Issue Credit Note (جاری کریں)"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Credit Note Document Modal */}
      {selectedDoc && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "1rem",
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: "8px",
              maxWidth: "650px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "2rem",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)",
            }}
          >
            <div style={{ borderBottom: "2px solid #0f172a", paddingBottom: "1rem", marginBottom: "1.5rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <h1 style={{ margin: 0, fontSize: "1.5rem", color: "#0f172a" }}>KIRAN DISTRIBUTIONS</h1>
                  <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
                    Official Credit Voucher / کریڈٹ واؤچر
                  </p>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: "1.2rem", fontWeight: "bold", color: "#166534" }}>{selectedDoc.number}</div>
                  <div className="muted" style={{ fontSize: "0.8rem" }}>
                    Date: {new Date(selectedDoc.issued_at).toLocaleDateString()}
                  </div>
                </div>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "1rem",
                background: "#f8fafc",
                padding: "1rem",
                borderRadius: "6px",
                marginBottom: "1.5rem",
                fontSize: "0.9rem",
              }}
            >
              <div>
                <strong style={{ color: "#475569" }}>Credit Issued To (سیلون):</strong>
                <div style={{ fontWeight: "bold", fontSize: "1rem", marginTop: "0.2rem" }}>{selectedDoc.salon.name}</div>
                <div className="muted">{selectedDoc.salon.address || "No address provided"}</div>
                {selectedDoc.salon.area && <div className="muted">Area: {selectedDoc.salon.area}</div>}
              </div>
              <div>
                <strong style={{ color: "#475569" }}>Reference Details:</strong>
                <div style={{ marginTop: "0.2rem" }}>
                  <strong>Invoice Ref:</strong> {selectedDoc.invoice_number || "Direct Adjustment"}
                </div>
                <div>
                  <strong>Issued By:</strong> {selectedDoc.issued_by}
                </div>
                <div>
                  <strong>Reason:</strong> {selectedDoc.reason}
                </div>
              </div>
            </div>

            {selectedDoc.lines && selectedDoc.lines.length > 0 && (
              <div style={{ marginBottom: "1.5rem" }}>
                <h3 style={{ fontSize: "1rem", marginBottom: "0.5rem" }}>Returned Item Breakdown (تفصیل اشیاء)</h3>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
                  <thead>
                    <tr style={{ background: "#f1f5f9", borderBottom: "1px solid #cbd5e1", textAlign: "left" }}>
                      <th style={{ padding: "0.5rem" }}>#</th>
                      <th style={{ padding: "0.5rem" }}>Item & Variant</th>
                      <th style={{ padding: "0.5rem" }}>Qty</th>
                      <th style={{ padding: "0.5rem" }}>Unit Price</th>
                      <th style={{ padding: "0.5rem" }}>Total Credit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedDoc.lines.map((l) => (
                      <tr key={l.line_no} style={{ borderBottom: "1px solid #e2e8f0" }}>
                        <td style={{ padding: "0.5rem" }}>{l.line_no}</td>
                        <td style={{ padding: "0.5rem" }}>
                          {l.product_name} ({l.variant})
                        </td>
                        <td style={{ padding: "0.5rem", fontWeight: "bold" }}>{l.qty}</td>
                        <td style={{ padding: "0.5rem" }}>{rupees(l.unit_price_paisa)}</td>
                        <td style={{ padding: "0.5rem", fontWeight: "bold" }}>{rupees(l.line_total_paisa)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "1rem",
                background: "#f0fdf4",
                border: "1px solid #bbf7d0",
                borderRadius: "6px",
                marginBottom: "1.5rem",
              }}
            >
              <div style={{ fontWeight: "bold", fontSize: "1.1rem", color: "#166534" }}>
                Total Credited Amount (کل منظور شدہ رقم):
              </div>
              <div style={{ fontWeight: "bold", fontSize: "1.4rem", color: "#15803d" }}>{rupees(selectedDoc.amount_paisa)}</div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "2rem",
                marginTop: "2.5rem",
                paddingTop: "1.5rem",
                borderTop: "1px dashed #cbd5e1",
                fontSize: "0.85rem",
                textAlign: "center",
              }}
            >
              <div>
                <div style={{ borderBottom: "1px solid #94a3b8", height: "30px", marginBottom: "0.5rem" }} />
                <div>Salon Representative Signature</div>
                <div className="muted">(وصول کنندہ کے دستخط)</div>
              </div>
              <div>
                <div style={{ borderBottom: "1px solid #94a3b8", height: "30px", marginBottom: "0.5rem" }} />
                <div>Authorized Officer / Accounts Signature</div>
                <div className="muted">(مجاز افسر کے دستخط)</div>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "2rem" }}>
              <button
                type="button"
                onClick={() => {
                  window.print();
                }}
                style={{ padding: "0.5rem 1rem", background: "#0f172a", color: "#fff", borderRadius: "4px" }}
              >
                Print Voucher (پرنٹ کریں)
              </button>
              <button
                type="button"
                onClick={() => setSelectedDoc(null)}
                style={{ padding: "0.5rem 1rem", border: "1px solid #cbd5e1", borderRadius: "4px" }}
              >
                Close (بند کریں)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Credit Notes Table */}
      <section>
        <h2>Credit Notes Register (کریڈٹ نوٹ رجسٹر)</h2>
        <ListState loading={loading} error={error} empty={creditNotes.length === 0} emptyText="No credit notes issued yet." />
        {!loading && creditNotes.length > 0 && (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead>
                <tr style={{ borderBottom: "2px solid #e2e8f0", background: "#f8fafc" }}>
                  <th style={{ padding: "0.75rem" }}>Credit Note #</th>
                  <th style={{ padding: "0.75rem" }}>Date</th>
                  <th style={{ padding: "0.75rem" }}>Salon</th>
                  <th style={{ padding: "0.75rem" }}>Source / Type</th>
                  <th style={{ padding: "0.75rem" }}>Reason</th>
                  <th style={{ padding: "0.75rem" }}>Amount</th>
                  <th style={{ padding: "0.75rem" }}>Issued By</th>
                  <th style={{ padding: "0.75rem" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {creditNotes.map((c) => (
                  <tr key={c.credit_note_id} style={{ borderBottom: "1px solid #e2e8f0" }}>
                    <td style={{ padding: "0.75rem", fontWeight: "bold", color: "#166534" }}>{c.credit_note_number}</td>
                    <td style={{ padding: "0.75rem" }}>{new Date(c.issued_at).toLocaleDateString()}</td>
                    <td style={{ padding: "0.75rem", fontWeight: "500" }}>{c.salon_name}</td>
                    <td style={{ padding: "0.75rem" }}>
                      {c.return_number ? (
                        <span
                          style={{
                            padding: "0.2rem 0.5rem",
                            borderRadius: "4px",
                            fontSize: "0.8rem",
                            background: "#dbeafe",
                            color: "#1e40af",
                          }}
                        >
                          Return: {c.return_number}
                        </span>
                      ) : (
                        <span
                          style={{
                            padding: "0.2rem 0.5rem",
                            borderRadius: "4px",
                            fontSize: "0.8rem",
                            background: "#f3e8ff",
                            color: "#6b21a8",
                          }}
                        >
                          Direct Commercial
                        </span>
                      )}
                    </td>
                    <td style={{ padding: "0.75rem", fontSize: "0.9rem" }}>{c.reason}</td>
                    <td style={{ padding: "0.75rem", fontWeight: "bold", color: "#15803d" }}>{rupees(c.amount_paisa)}</td>
                    <td style={{ padding: "0.75rem", fontSize: "0.85rem" }}>{c.issued_by_name}</td>
                    <td style={{ padding: "0.75rem" }}>
                      <button
                        type="button"
                        onClick={() => handleViewDoc(c.credit_note_id)}
                        disabled={loadingDoc}
                        style={{ fontSize: "0.85rem", padding: "0.25rem 0.5rem" }}
                      >
                        View Voucher
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
