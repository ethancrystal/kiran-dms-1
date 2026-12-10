"use client";
import { useCallback, useEffect, useState } from "react";
import { ListState } from "@/components/confirm-action";
import { rupees } from "@/lib/money";
import { db, rows, rpc } from "@/lib/rpc";

type ReturnRecord = {
  return_id: string;
  return_number: string;
  recorded_at: string;
  salon_id: string;
  salon_name: string;
  invoice_id: string | null;
  invoice_number: string | null;
  warehouse_name: string;
  status: "received" | "inspected" | "approved" | "rejected";
  reason: string;
  total_credit_paisa: number;
  credit_note_id: string | null;
  credit_note_number: string | null;
  photo_url: string | null;
  notes: string | null;
  line_count: number;
  recorded_by_name: string;
};

type ReturnLine = {
  line_id: string;
  line_no: number;
  sku_id: string;
  sku_code: string;
  sku_variant: string;
  product_name: string;
  qty: number;
  unit_price_paisa: number;
  line_total_paisa: number;
  condition: "good_condition" | "damaged" | "expired" | "wrong_item";
  resolution: "pending" | "restocked_warehouse" | "quarantined" | "written_off" | "rejected";
  notes: string | null;
};

type SalonOption = {
  id: string;
  name: string;
  area_name?: string;
};

type WarehouseOption = {
  id: string;
  name: string;
};

type SkuOption = {
  id: string;
  code: string;
  name: string;
  list_price_paisa: number;
};

export default function ReturnsPage() {
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [selectedReturn, setSelectedReturn] = useState<ReturnRecord | null>(null);
  const [returnLines, setReturnLines] = useState<ReturnLine[]>([]);
  const [salons, setSalons] = useState<SalonOption[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [skus, setSkus] = useState<SkuOption[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadingLines, setLoadingLines] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showRecordModal, setShowRecordModal] = useState(false);
  const [selectedSalonId, setSelectedSalonId] = useState("");
  const [invoiceId, setInvoiceId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [reason, setReason] = useState("damaged_on_delivery");
  const [notes, setNotes] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [lines, setLines] = useState<Array<{ id: string; sku_id: string; qty: number; condition: string; notes: string }>>([
    { id: "line-init-1", sku_id: "", qty: 1, condition: "good_condition", notes: "" },
  ]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await rpc<ReturnRecord[]>("office_list_returns");
      setReturns(data ?? []);

      // Load reference data via RLS-scoped public tables
      const [salonRows, whRows, skuRows] = await Promise.all([
        rows<{ id: string; name: string | null; area: { name: string } | Array<{ name: string }> | null }>(
          db().from("salon").select("id, name, area(name)").order("name"),
        ),
        rows<WarehouseOption>(
          db().from("stock_location").select("id, name").eq("kind", "warehouse").eq("active", true).order("name"),
        ),
        rows<{
          id: string;
          code: string;
          variant: string;
          list_price_paisa: number | null;
          product: { name: string } | Array<{ name: string }> | null;
        }>(db().from("sku").select("id, code, variant, list_price_paisa, product(name)").eq("active", true).order("code")),
      ]);
      setSalons(
        salonRows.map((s) => {
          const areaName = Array.isArray(s.area) ? s.area[0]?.name : s.area?.name;
          return { id: s.id, name: s.name ?? "Unnamed salon", area_name: areaName };
        }),
      );
      setWarehouses(whRows);
      if (whRows.length > 0) {
        setWarehouseId((prev) => prev || whRows[0].id);
      }
      setSkus(
        skuRows.map((sk) => {
          const prodName = Array.isArray(sk.product) ? sk.product[0]?.name : sk.product?.name;
          return {
            id: sk.id,
            code: sk.code,
            name: prodName ? `${prodName} · ${sk.variant}` : sk.variant,
            list_price_paisa: sk.list_price_paisa ?? 0,
          };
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

  const loadReturnDetails = async (ret: ReturnRecord) => {
    setSelectedReturn(ret);
    setLoadingLines(true);
    try {
      const lineData = await rpc<ReturnLine[]>("office_list_return_lines", { p_return_id: ret.return_id });
      setReturnLines(lineData ?? []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingLines(false);
    }
  };

  const handleAddLine = () => {
    setLines([...lines, { id: crypto.randomUUID(), sku_id: "", qty: 1, condition: "good_condition", notes: "" }]);
  };

  const handleRemoveLine = (id: string) => {
    setLines(lines.filter((l) => l.id !== id));
  };

  const handleLineChange = (id: string, field: string, val: string | number) => {
    setLines(lines.map((l) => (l.id === id ? { ...l, [field]: val } : l)));
  };

  const handleRecordReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSalonId || !warehouseId) {
      setError("Please select a Salon and Warehouse.");
      return;
    }
    const validLines = lines.filter((l) => l.sku_id && l.qty > 0);
    if (validLines.length === 0) {
      setError("Please add at least one product line.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await rpc<{
        return_number: string;
        credit_note_number: string | null;
        total_credit_paisa: number;
      }>("office_record_return", {
        p_client_id: crypto.randomUUID(),
        p_salon_id: selectedSalonId,
        p_invoice_id: invoiceId.trim() || null,
        p_warehouse_id: warehouseId,
        p_reason: reason,
        p_notes: notes.trim() || null,
        p_photo_url: photoUrl.trim() || null,
        p_lines: validLines,
      });

      setNotice(
        `Wapsi / Return ${res.return_number} recorded successfully. Credit Note: ${res.credit_note_number || "None"} (${rupees(res.total_credit_paisa)})`,
      );
      setShowRecordModal(false);
      setLines([{ id: crypto.randomUUID(), sku_id: "", qty: 1, condition: "good_condition", notes: "" }]);
      setPhotoUrl("");
      setNotes("");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleInspectLine = async (lineId: string, action: "accept_restock" | "write_off" | "reject") => {
    setInspecting(true);
    setError(null);
    setNotice(null);
    try {
      await rpc("office_inspect_quarantine_return", {
        p_line_id: lineId,
        p_action: action,
        p_notes: `Inspected via Office Portal: ${action}`,
      });
      setNotice(`Quarantine inspection complete: ${action.replace("_", " ")}`);
      if (selectedReturn) {
        await loadReturnDetails(selectedReturn);
      }
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setInspecting(false);
    }
  };

  const quarantinePendingCount = returns.filter((r) => r.status === "received").length;
  const totalCreditedPaisa = returns.reduce((acc, r) => acc + (r.total_credit_paisa || 0), 0);

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
        <div>
          <h1>Returns & Quarantine Stock (واپسی مال اور معائنہ)</h1>
          <p className="muted">
            Manage goods returned from salons. Good items return to warehouse; damaged goods go to quarantine (CTL-12) for
            inspection before restock or write-off. Automatic Credit Notes issued (ORD-06).
          </p>
        </div>
        <button type="button" onClick={() => setShowRecordModal(true)} style={{ fontWeight: "bold" }}>
          + Record Goods Return (مال کی واپسی درج کریں)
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
            Total Returns (کل واپسی)
          </div>
          <strong style={{ fontSize: "1.3rem" }}>{returns.length}</strong>
        </div>
        <div style={{ padding: "1rem", background: "#fef3c7", borderRadius: "8px", border: "1px solid #fde68a" }}>
          <div className="muted" style={{ fontSize: "0.85rem", color: "#92400e" }}>
            Pending Inspection (معائنہ کا انتظار)
          </div>
          <strong style={{ fontSize: "1.3rem", color: "#b45309" }}>{quarantinePendingCount}</strong>
        </div>
        <div style={{ padding: "1rem", background: "#f0fdf4", borderRadius: "8px", border: "1px solid #bbf7d0" }}>
          <div className="muted" style={{ fontSize: "0.85rem", color: "#166534" }}>
            Total Credit Issued (جاری شدہ رقم)
          </div>
          <strong style={{ fontSize: "1.3rem", color: "#15803d" }}>{rupees(totalCreditedPaisa)}</strong>
        </div>
      </section>

      {/* Record Return Modal */}
      {showRecordModal && (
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
              padding: "1.5rem",
            }}
          >
            <h2>Record Goods Return (مال کی واپسی درج کریں)</h2>
            <form onSubmit={handleRecordReturn}>
              <div style={{ marginBottom: "1rem" }}>
                <label htmlFor="return-salon-id" style={{ display: "block", fontWeight: "bold", marginBottom: "0.25rem" }}>
                  Salon (کسٹمر / سیلون) *
                </label>
                <select
                  id="return-salon-id"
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

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
                <div>
                  <label htmlFor="return-warehouse-id" style={{ display: "block", fontWeight: "bold", marginBottom: "0.25rem" }}>
                    Warehouse (گودام) *
                  </label>
                  <select
                    id="return-warehouse-id"
                    value={warehouseId}
                    onChange={(e) => setWarehouseId(e.target.value)}
                    required
                    style={{ width: "100%", padding: "0.5rem" }}
                  >
                    <option value="">-- Select Warehouse --</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="return-invoice-id" style={{ display: "block", fontWeight: "bold", marginBottom: "0.25rem" }}>
                    Invoice ID (انوس نمبر - اختیاری)
                  </label>
                  <input
                    id="return-invoice-id"
                    type="text"
                    placeholder="Optional Invoice UUID"
                    value={invoiceId}
                    onChange={(e) => setInvoiceId(e.target.value)}
                    style={{ width: "100%", padding: "0.5rem" }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: "1rem" }}>
                <label htmlFor="return-reason-id" style={{ display: "block", fontWeight: "bold", marginBottom: "0.25rem" }}>
                  Return Reason (واپسی کی وجہ) *
                </label>
                <select
                  id="return-reason-id"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  style={{ width: "100%", padding: "0.5rem" }}
                >
                  <option value="damaged_on_delivery">Damaged on Delivery (ڈیلیوری پر ٹوٹا ہوا مال)</option>
                  <option value="expired_stock">Expired / Near Expiry (تاریخ ختم شدہ)</option>
                  <option value="wrong_item_sent">Wrong Item Sent (غلط مال بھیجا گیا)</option>
                  <option value="salon_rejected">Salon Rejected (سیلون نے لینے سے انکار کیا)</option>
                  <option value="quality_defect">Quality Defect (معیار کا مسئلہ)</option>
                  <option value="overstock_return">Overstock / Unsold (اضافی مال)</option>
                  <option value="other">Other (دیگر)</option>
                </select>
              </div>

              <div style={{ marginBottom: "1rem" }}>
                <label htmlFor="return-photo-url" style={{ display: "block", fontWeight: "bold", marginBottom: "0.25rem" }}>
                  Photo Evidence URL (خراب مال کی تصویر کا لنک - CTL-12)
                </label>
                <input
                  id="return-photo-url"
                  type="text"
                  placeholder="https://example.com/photos/damage.jpg (Mandatory for damaged items)"
                  value={photoUrl}
                  onChange={(e) => setPhotoUrl(e.target.value)}
                  style={{ width: "100%", padding: "0.5rem" }}
                />
              </div>

              <div style={{ marginBottom: "1rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
                  <span style={{ fontWeight: "bold" }}>Items to Return (مصنوعات کی تفصیل)</span>
                  <button type="button" onClick={handleAddLine} style={{ fontSize: "0.85rem" }}>
                    + Add Product Line
                  </button>
                </div>

                {lines.map((l) => (
                  <div
                    key={l.id}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "2fr 1fr 1.5fr auto",
                      gap: "0.5rem",
                      marginBottom: "0.5rem",
                      alignItems: "center",
                    }}
                  >
                    <select
                      aria-label="Select Product SKU"
                      value={l.sku_id}
                      onChange={(e) => handleLineChange(l.id, "sku_id", e.target.value)}
                      required
                      style={{ padding: "0.4rem" }}
                    >
                      <option value="">-- Select Product / SKU --</option>
                      {skus.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code} - {s.name} ({rupees(s.list_price_paisa)})
                        </option>
                      ))}
                    </select>
                    <input
                      aria-label="Return Quantity"
                      type="number"
                      min="1"
                      placeholder="Qty"
                      value={l.qty}
                      onChange={(e) => handleLineChange(l.id, "qty", Number.parseInt(e.target.value, 10) || 1)}
                      required
                      style={{ padding: "0.4rem" }}
                    />
                    <select
                      aria-label="Item Condition"
                      value={l.condition}
                      onChange={(e) => handleLineChange(l.id, "condition", e.target.value)}
                      style={{ padding: "0.4rem" }}
                    >
                      <option value="good_condition">Good (صحیح حالت)</option>
                      <option value="damaged">Damaged (ٹوٹا ہوا)</option>
                      <option value="expired">Expired (ختم شدہ)</option>
                      <option value="wrong_item">Wrong Item (غلط)</option>
                    </select>
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveLine(l.id)}
                        style={{ color: "#dc2626", background: "none", border: "none", cursor: "pointer" }}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div style={{ marginBottom: "1.5rem" }}>
                <label htmlFor="return-notes-id" style={{ display: "block", fontWeight: "bold", marginBottom: "0.25rem" }}>
                  Notes (وضاحت)
                </label>
                <textarea
                  id="return-notes-id"
                  rows={2}
                  placeholder="Additional remarks from rep or salon..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  style={{ width: "100%", padding: "0.5rem" }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                <button type="button" onClick={() => setShowRecordModal(false)} disabled={submitting}>
                  Cancel (منسوخ)
                </button>
                <button type="submit" disabled={submitting} style={{ fontWeight: "bold" }}>
                  {submitting ? "Recording..." : "Confirm & Issue Credit Note (تصدیق کریں)"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Main Returns List */}
      <section>
        <h2>Returns History (واپسی کا ریکارڈ)</h2>
        <ListState loading={loading} error={error} empty={returns.length === 0} emptyText="No returns recorded yet." />
        {!loading && returns.length > 0 && (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead>
                <tr style={{ borderBottom: "2px solid #e2e8f0", background: "#f8fafc" }}>
                  <th style={{ padding: "0.75rem" }}>Return #</th>
                  <th style={{ padding: "0.75rem" }}>Date</th>
                  <th style={{ padding: "0.75rem" }}>Salon</th>
                  <th style={{ padding: "0.75rem" }}>Reason</th>
                  <th style={{ padding: "0.75rem" }}>Status</th>
                  <th style={{ padding: "0.75rem" }}>Credit Note</th>
                  <th style={{ padding: "0.75rem" }}>Amount</th>
                  <th style={{ padding: "0.75rem" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {returns.map((r) => (
                  <tr key={r.return_id} style={{ borderBottom: "1px solid #e2e8f0" }}>
                    <td style={{ padding: "0.75rem", fontWeight: "bold" }}>{r.return_number}</td>
                    <td style={{ padding: "0.75rem" }}>{new Date(r.recorded_at).toLocaleDateString()}</td>
                    <td style={{ padding: "0.75rem" }}>
                      <div>{r.salon_name}</div>
                      {r.invoice_number && (
                        <div className="muted" style={{ fontSize: "0.8rem" }}>
                          Inv: {r.invoice_number}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: "0.75rem" }}>{r.reason.replace(/_/g, " ")}</td>
                    <td style={{ padding: "0.75rem" }}>
                      <span
                        style={{
                          padding: "0.25rem 0.5rem",
                          borderRadius: "4px",
                          fontSize: "0.8rem",
                          fontWeight: "bold",
                          background: r.status === "received" ? "#fef3c7" : "#dcfce7",
                          color: r.status === "received" ? "#92400e" : "#166534",
                        }}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td style={{ padding: "0.75rem" }}>
                      {r.credit_note_number ? (
                        <a href="/office/credit-notes" style={{ fontWeight: "bold", color: "#2563eb" }}>
                          {r.credit_note_number}
                        </a>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td style={{ padding: "0.75rem", fontWeight: "bold" }}>{rupees(r.total_credit_paisa)}</td>
                    <td style={{ padding: "0.75rem" }}>
                      <button
                        type="button"
                        onClick={() => loadReturnDetails(r)}
                        style={{ fontSize: "0.85rem", padding: "0.25rem 0.5rem" }}
                      >
                        View Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Detail / Inspection Modal */}
      {selectedReturn && (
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
              maxWidth: "700px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "1.5rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <h2>Return Details: {selectedReturn.return_number}</h2>
              <button
                type="button"
                onClick={() => setSelectedReturn(null)}
                style={{ background: "none", border: "none", fontSize: "1.2rem", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <div style={{ background: "#f8fafc", padding: "1rem", borderRadius: "6px", marginBottom: "1rem" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem", fontSize: "0.9rem" }}>
                <div>
                  <strong>Salon:</strong> {selectedReturn.salon_name}
                </div>
                <div>
                  <strong>Warehouse:</strong> {selectedReturn.warehouse_name}
                </div>
                <div>
                  <strong>Date:</strong> {new Date(selectedReturn.recorded_at).toLocaleString()}
                </div>
                <div>
                  <strong>Credit Note:</strong> {selectedReturn.credit_note_number || "None"}
                </div>
                <div>
                  <strong>Reason:</strong> {selectedReturn.reason.replace(/_/g, " ")}
                </div>
                <div>
                  <strong>Recorded by:</strong> {selectedReturn.recorded_by_name}
                </div>
              </div>
              {selectedReturn.photo_url && (
                <div style={{ marginTop: "0.5rem" }}>
                  <strong>Photo Evidence (CTL-12):</strong>{" "}
                  <a href={selectedReturn.photo_url} target="_blank" rel="noreferrer" style={{ color: "#2563eb" }}>
                    View Image
                  </a>
                </div>
              )}
            </div>

            <h3>Product Lines & Quarantine Resolution</h3>
            <ListState loading={loadingLines} error={null} empty={returnLines.length === 0} emptyText="No product lines found." />
            {!loadingLines && returnLines.length > 0 && (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "0.9rem" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid #e2e8f0", background: "#f1f5f9" }}>
                      <th style={{ padding: "0.5rem" }}>SKU</th>
                      <th style={{ padding: "0.5rem" }}>Qty</th>
                      <th style={{ padding: "0.5rem" }}>Price</th>
                      <th style={{ padding: "0.5rem" }}>Condition</th>
                      <th style={{ padding: "0.5rem" }}>Resolution</th>
                      <th style={{ padding: "0.5rem" }}>Inspection</th>
                    </tr>
                  </thead>
                  <tbody>
                    {returnLines.map((l) => (
                      <tr key={l.line_id} style={{ borderBottom: "1px solid #e2e8f0" }}>
                        <td style={{ padding: "0.5rem" }}>
                          <div>{l.sku_code}</div>
                          <div className="muted" style={{ fontSize: "0.8rem" }}>
                            {l.product_name} ({l.sku_variant})
                          </div>
                        </td>
                        <td style={{ padding: "0.5rem", fontWeight: "bold" }}>{l.qty}</td>
                        <td style={{ padding: "0.5rem" }}>{rupees(l.line_total_paisa)}</td>
                        <td style={{ padding: "0.5rem" }}>
                          <span
                            style={{
                              padding: "0.2rem 0.4rem",
                              borderRadius: "4px",
                              fontSize: "0.75rem",
                              background: l.condition === "good_condition" ? "#dcfce7" : "#fee2e2",
                              color: l.condition === "good_condition" ? "#166534" : "#991b1b",
                            }}
                          >
                            {l.condition.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td style={{ padding: "0.5rem" }}>{l.resolution.replace(/_/g, " ")}</td>
                        <td style={{ padding: "0.5rem" }}>
                          {l.resolution === "quarantined" ? (
                            <div style={{ display: "flex", gap: "0.25rem" }}>
                              <button
                                type="button"
                                onClick={() => handleInspectLine(l.line_id, "accept_restock")}
                                disabled={inspecting}
                                style={{
                                  fontSize: "0.75rem",
                                  padding: "0.2rem 0.4rem",
                                  background: "#10b981",
                                  color: "#fff",
                                  border: "none",
                                  borderRadius: "4px",
                                  cursor: "pointer",
                                }}
                                title="Accept & Restock to Warehouse"
                              >
                                Restock
                              </button>
                              <button
                                type="button"
                                onClick={() => handleInspectLine(l.line_id, "write_off")}
                                disabled={inspecting}
                                style={{
                                  fontSize: "0.75rem",
                                  padding: "0.2rem 0.4rem",
                                  background: "#ef4444",
                                  color: "#fff",
                                  border: "none",
                                  borderRadius: "4px",
                                  cursor: "pointer",
                                }}
                                title="Write Off Damaged Goods"
                              >
                                Write-off
                              </button>
                            </div>
                          ) : (
                            <span className="muted" style={{ fontSize: "0.8rem" }}>
                              Completed
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "1.5rem" }}>
              <button type="button" onClick={() => setSelectedReturn(null)}>
                Close (بند کریں)
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
