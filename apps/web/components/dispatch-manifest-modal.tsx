"use client";

import type { DispatchCourierCode, ReadyDispatchOrderRow } from "@kiran/shared";
import { useEffect, useState } from "react";
import { rupees } from "@/lib/money";
import { rpc } from "@/lib/rpc";

interface DispatchManifestModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (manifestId: string, manifestNumber: string) => void;
}

export function DispatchManifestModal({ open, onClose, onSuccess }: DispatchManifestModalProps) {
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orders, setOrders] = useState<ReadyDispatchOrderRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Form inputs
  const [courierCode, setCourierCode] = useState<DispatchCourierCode>("TCS");
  const [vehicleMode, setVehicleMode] = useState<"bike" | "van">("bike");
  const [consignmentNo, setConsignmentNo] = useState("");
  const [driverName, setDriverName] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    setError(null);
    setLoading(true);
    rpc("office_ready_dispatch_orders", {})
      .then((data) => {
        setOrders(data || []);
        // Select all by default for fast dispatch
        setSelectedIds(new Set((data || []).map((o) => o.id)));
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to load ready orders");
      })
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const toggleOrder = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    if (selectedIds.size === orders.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(orders.map((o) => o.id)));
    }
  };

  const selectedOrders = orders.filter((o) => selectedIds.has(o.id));
  const totalWeightKg = selectedOrders.reduce((acc, o) => acc + (o.estimated_weight_kg ?? (o.item_count * 0.4 || 1.2)), 0);
  const totalValuePaisa = selectedOrders.reduce((acc, o) => acc + (o.total_paisa || 0), 0);
  const isOverweightForBike = vehicleMode === "bike" && totalWeightKg > 15;

  const handleCreateManifest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.size === 0) {
      setError("Please select at least one order to include in the dispatch manifest.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const selectedOrderList = orders.filter((o) => selectedIds.has(o.id));
      const orderIds = selectedOrderList.map((o) => o.id);
      const boxCounts = selectedOrderList.map(() => 1);
      const weightsGrams = selectedOrderList.map((o) =>
        Math.round((o.estimated_weight_kg ?? (o.item_count * 0.4 || 1.2)) * 1000),
      );

      const res = await rpc("office_create_dispatch_manifest", {
        p_courier_code: courierCode,
        p_order_ids: orderIds,
        p_driver_name: driverName.trim() || null,
        p_driver_phone: driverPhone.trim() || null,
        p_consignment_id: consignmentNo.trim() || null,
        p_box_counts: boxCounts,
        p_weights_grams: weightsGrams,
      });

      onSuccess(res.id, res.manifest_number);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to create dispatch manifest");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl dark:bg-stone-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4 dark:border-stone-800">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
              Create Consolidated Dispatch Manifest
            </h2>
            <p className="text-sm text-stone-500 dark:text-stone-400">
              Bundle verified warehouse orders into an immutable courier handover manifest.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
          >
            ✕
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleCreateManifest} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-6 overflow-y-auto p-6">
            {error && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
                <strong>Error:</strong> {error}
              </div>
            )}

            {/* Courier & Vehicle Settings */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="courier-code-select"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300"
                >
                  Courier Partner
                </label>
                <select
                  id="courier-code-select"
                  value={courierCode}
                  onChange={(e) => setCourierCode(e.target.value as DispatchCourierCode)}
                  className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2.5 text-sm font-medium text-stone-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                >
                  <option value="TCS">TCS Express Logistics</option>
                  <option value="LEOPARDS">Leopards Courier Service</option>
                  <option value="TRAX">Trax Logistics (E-Commerce)</option>
                  <option value="OWN_VAN">Kiran In-House Delivery Van</option>
                  <option value="PICKUP">Direct Client / Salon Pickup</option>
                </select>
              </div>

              <div>
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                  Dispatch Transport Mode
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setVehicleMode("bike")}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium transition ${
                      vehicleMode === "bike"
                        ? "border-amber-500 bg-amber-50 text-amber-900 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-200"
                        : "border-stone-300 bg-stone-50 text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                    }`}
                  >
                    <span>🏍️</span> Motorbike (15 kg limit)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVehicleMode("van")}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium transition ${
                      vehicleMode === "van"
                        ? "border-indigo-500 bg-indigo-50 text-indigo-900 dark:border-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-200"
                        : "border-stone-300 bg-stone-50 text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                    }`}
                  >
                    <span>🚐</span> Van / Cargo Truck
                  </button>
                </div>
              </div>
            </div>

            {/* Advocate Alert: Bike Weight Threshold */}
            {isOverweightForBike && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                <div className="flex items-start gap-2.5">
                  <span className="text-xl">⚠️</span>
                  <div>
                    <strong className="font-semibold">Motorbike Cargo Limit Exceeded:</strong> Selected load is{" "}
                    <strong>{totalWeightKg.toFixed(1)} kg</strong> (exceeds the 15.0 kg safe rider payload limit).
                    <p className="mt-1 text-xs opacity-90">
                      Liquid shampoo and peroxide jugs risk leaking or unbalancing bike couriers. Please switch transport mode to{" "}
                      <strong>Van / Cargo</strong> or uncheck orders to split into two runs.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Consignment & Driver Details */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="consignment-no-input"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300"
                >
                  Consignment / Booking No
                </label>
                <input
                  id="consignment-no-input"
                  type="text"
                  placeholder="e.g. TCS-78192842"
                  value={consignmentNo}
                  onChange={(e) => setConsignmentNo(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                />
              </div>

              <div>
                <label
                  htmlFor="driver-name-input"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300"
                >
                  Driver / Rider Name
                </label>
                <input
                  id="driver-name-input"
                  type="text"
                  placeholder="e.g. Tariq Mehmood"
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                />
              </div>

              <div>
                <label
                  htmlFor="driver-phone-input"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300"
                >
                  Driver Mobile Phone
                </label>
                <input
                  id="driver-phone-input"
                  type="text"
                  placeholder="e.g. 0300-1234567"
                  value={driverPhone}
                  onChange={(e) => setDriverPhone(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                />
              </div>
            </div>

            {/* Ready Orders Selection */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                  Orders Awaiting Dispatch ({selectedOrders.length} of {orders.length} selected)
                </span>
                <button
                  type="button"
                  onClick={selectAll}
                  className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  {selectedIds.size === orders.length ? "Deselect All" : "Select All"}
                </button>
              </div>

              {loading ? (
                <div className="py-8 text-center text-sm text-stone-500">Loading verified warehouse orders...</div>
              ) : orders.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-300 p-8 text-center text-sm text-stone-500 dark:border-stone-700">
                  No orders currently waiting in warehouse dispatch queue.
                </div>
              ) : (
                <div className="max-h-56 divide-y divide-stone-100 overflow-y-auto rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
                  {orders.map((order) => {
                    const isSelected = selectedIds.has(order.id);
                    return (
                      <label
                        key={order.id}
                        className={`flex cursor-pointer items-center justify-between p-3 transition hover:bg-stone-50 dark:hover:bg-stone-800/50 ${
                          isSelected ? "bg-indigo-50/50 dark:bg-indigo-950/20" : ""
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleOrder(order.id)}
                            className="h-4 w-4 rounded border-stone-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <div>
                            <div className="font-semibold text-stone-900 dark:text-stone-100">
                              {order.order_number} <span className="font-normal text-stone-500">· {order.salon_name}</span>
                            </div>
                            <div className="text-xs text-stone-500 dark:text-stone-400">
                              {order.salon_address || "Standard Route"} · {order.item_count} item(s) · ~
                              {(order.estimated_weight_kg ?? (order.item_count * 0.4 || 1.2)).toFixed(1)} kg
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono text-sm font-semibold text-stone-900 dark:text-stone-100">
                            {rupees(order.total_paisa)}
                          </div>
                          <span className="text-[10px] uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                            Ready in Warehouse
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Manifest Notes */}
            <div>
              <label
                htmlFor="manifest-notes-textarea"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300"
              >
                Gate Pass / Warehouse Handover Notes
              </label>
              <textarea
                id="manifest-notes-textarea"
                rows={2}
                placeholder="e.g. 4 cartons checked at Gate 2, fragile shampoo boxes packed on top"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
              />
            </div>
          </div>

          {/* Footer Summary & Actions */}
          <div className="flex items-center justify-between border-t border-stone-200 bg-stone-50 px-6 py-4 dark:border-stone-800 dark:bg-stone-900/80">
            <div className="text-xs text-stone-600 dark:text-stone-400">
              Selected: <strong className="text-stone-900 dark:text-stone-100">{selectedOrders.length} orders</strong> · Est.
              Weight:{" "}
              <strong
                className={isOverweightForBike ? "text-amber-600 dark:text-amber-400" : "text-stone-900 dark:text-stone-100"}
              >
                {totalWeightKg.toFixed(1)} kg
              </strong>{" "}
              · Total Value: <strong className="text-stone-900 dark:text-stone-100">{rupees(totalValuePaisa)}</strong>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || selectedOrders.length === 0}
                className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-md transition hover:bg-indigo-500 disabled:opacity-50"
              >
                {submitting ? "Sealing Manifest..." : `Generate Manifest (${selectedOrders.length})`}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
