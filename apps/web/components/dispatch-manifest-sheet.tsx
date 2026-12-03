"use client";

import type { DispatchManifestDetail } from "@kiran/shared";
import { useMemo } from "react";
import { QrCodeView } from "@/components/qr-code-view";
import { rupees } from "@/lib/money";

export interface DispatchManifestSheetProps {
  manifest: DispatchManifestDetail;
  onClose?: () => void;
  onSeal?: (manifestId: string) => Promise<void>;
  onHandover?: (manifestId: string) => Promise<void>;
}

const MOTORBIKE_WEIGHT_LIMIT_GRAMS = 15_000; // 15 kg max payload for 70cc/125cc motorbike boxes

export function DispatchManifestSheet({ manifest, onClose, onSeal, onHandover }: DispatchManifestSheetProps) {
  const isOverweightForBike = manifest.total_weight_grams > MOTORBIKE_WEIGHT_LIMIT_GRAMS;
  const isBikeCandidate = manifest.courier_code !== "OWN_VAN";

  const verifyUrl = useMemo(() => {
    return `https://kiran-dms.pk/verify/manifest?num=${encodeURIComponent(manifest.manifest_number)}&hash=${manifest.manifest_sha256 ?? ""}`;
  }, [manifest.manifest_number, manifest.manifest_sha256]);

  return (
    <article
      className="dispatch-manifest-sheet max-w-4xl mx-auto bg-white p-6 border border-zinc-200 rounded-lg shadow-sm print:shadow-none print:border-none print:p-0 text-zinc-900"
      data-testid="dispatch-manifest-sheet"
    >
      {/* Action Toolbar (Hidden in Print) */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-6 border-b border-zinc-200 print:hidden">
        <div className="flex items-center gap-2">
          <span className="text-xs uppercase font-semibold tracking-wider text-zinc-500">Manifest Handover Sheet</span>
          <span
            className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
              manifest.status === "in_transit"
                ? "bg-emerald-100 text-emerald-800"
                : manifest.status === "sealed"
                  ? "bg-blue-100 text-blue-800"
                  : "bg-amber-100 text-amber-800"
            }`}
          >
            {manifest.status.replace("_", " ")}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {manifest.status === "draft" && onSeal && (
            <button
              type="button"
              onClick={() => onSeal(manifest.id)}
              className="px-3 py-1.5 text-xs font-semibold rounded bg-blue-600 text-white hover:bg-blue-700 transition"
            >
              Seal Manifest
            </button>
          )}

          {(manifest.status === "draft" || manifest.status === "sealed") && onHandover && (
            <button
              type="button"
              onClick={() => onHandover(manifest.id)}
              className="px-3 py-1.5 text-xs font-semibold rounded bg-emerald-600 text-white hover:bg-emerald-700 transition"
            >
              Dispatch to Courier
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 text-xs font-semibold rounded bg-zinc-800 text-white hover:bg-zinc-900 transition flex items-center gap-1.5"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"
              />
            </svg>
            Print Sheet (A4 / Thermal)
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-semibold rounded bg-zinc-100 text-zinc-700 hover:bg-zinc-200 transition"
            >
              Close
            </button>
          )}
        </div>
      </div>

      {/* Motorbike Courier Weight Warning Banner */}
      {isOverweightForBike && isBikeCandidate && (
        <div className="mb-4 p-3.5 bg-amber-50 border-l-4 border-amber-500 rounded text-amber-900 text-sm flex items-start gap-3 print:bg-white print:border-amber-600">
          <span className="text-xl leading-none">⚠️</span>
          <div>
            <div className="font-bold">وزن کی وارننگ: کل وزن 15 کلو سے زیادہ ہے (Motorbike Weight Alert)</div>
            <div className="text-xs mt-0.5 text-amber-800">
              Total weight {(manifest.total_weight_grams / 1000).toFixed(1)} kg exceeds standard 15 kg courier motorbike box
              capacity. Recommend dispatching via Van or splitting into two runs.
            </div>
          </div>
        </div>
      )}

      {/* Manifest Header */}
      <header className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-4 mb-4 border-b-2 border-zinc-900">
        <div>
          <div className="text-xl font-black tracking-tight text-zinc-900 uppercase">Kiran Company</div>
          <div className="text-xs text-zinc-600 font-medium">Hair Care & Professional Styling Distribution — Karachi</div>
          <div className="mt-2 text-xs text-zinc-500">
            <strong>Warehouse Dispatch Center:</strong> Plot 14-C, Korangi Industrial Area, Karachi
          </div>
          <div className="text-xs text-zinc-500">
            <strong>Dispatcher Hotline:</strong> +92 300 1234567
          </div>
        </div>

        <div className="flex flex-col md:items-end justify-between">
          <div className="text-right">
            <h1 className="text-2xl font-black font-mono tracking-tight text-zinc-900">{manifest.manifest_number}</h1>
            <div className="text-xs font-semibold uppercase text-zinc-600">Batch Dispatch Manifest · ڈسپیچ مینی فیسٹ</div>
            <div className="text-xs text-zinc-500 mt-1">
              <strong>Date:</strong> {new Date(manifest.created_at).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })} PKT
            </div>
          </div>

          <div className="mt-2 md:mt-0 flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <div className="text-[10px] uppercase font-bold text-zinc-400">Cryptographic Seal</div>
              <div className="text-xs font-mono text-zinc-600">
                {manifest.manifest_sha256 ? `${manifest.manifest_sha256.slice(0, 16)}...` : "PENDING SEAL"}
              </div>
            </div>
            <QrCodeView value={verifyUrl} size={64} quietZone={1} className="border border-zinc-200" />
          </div>
        </div>
      </header>

      {/* Courier & Logistic Handover Metadata */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-zinc-50 rounded-md mb-5 border border-zinc-200 text-xs print:bg-transparent">
        <div>
          <span className="text-zinc-500 block uppercase font-medium text-[10px]">Courier Service</span>
          <span className="font-bold text-sm text-zinc-900">{manifest.courier_code}</span>
        </div>
        <div>
          <span className="text-zinc-500 block uppercase font-medium text-[10px]">Consignment / Tracking #</span>
          <span className="font-mono font-semibold text-zinc-900">{manifest.courier_consignment_id || "—"}</span>
        </div>
        <div>
          <span className="text-zinc-500 block uppercase font-medium text-[10px]">Driver / Rider Name</span>
          <span className="font-semibold text-zinc-900">{manifest.courier_driver_name || "Assigned on gate"}</span>
          {manifest.courier_driver_cnic_last4 && (
            <span className="text-zinc-500 block text-[10px]">CNIC: ****-{manifest.courier_driver_cnic_last4}</span>
          )}
        </div>
        <div>
          <span className="text-zinc-500 block uppercase font-medium text-[10px]">Driver Phone</span>
          <span className="font-mono text-zinc-900">{manifest.courier_driver_phone || "—"}</span>
        </div>
      </section>

      {/* Manifest Summary Tally */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-3 bg-zinc-900 text-white rounded-md mb-5 text-sm print:bg-zinc-100 print:text-zinc-900 print:border print:border-zinc-400">
        <div>
          <span className="text-xs uppercase text-zinc-400 print:text-zinc-600 block">Total Orders</span>
          <span className="text-lg font-black">{manifest.total_orders} parcels</span>
        </div>
        <div>
          <span className="text-xs uppercase text-zinc-400 print:text-zinc-600 block">Total Weight</span>
          <span className="text-lg font-black">{(manifest.total_weight_grams / 1000).toFixed(2)} kg</span>
        </div>
        <div>
          <span className="text-xs uppercase text-zinc-400 print:text-zinc-600 block">Declared Value</span>
          <span className="text-lg font-black">{rupees(manifest.total_value_paisa)}</span>
        </div>
        <div className="text-right">
          <span className="text-xs uppercase text-zinc-400 print:text-zinc-600 block">urdu summary</span>
          <span className="text-sm font-semibold">
            کل پارسل: {manifest.total_orders} | وزن: {(manifest.total_weight_grams / 1000).toFixed(1)} کلو
          </span>
        </div>
      </div>

      {/* Manifest Order Line Items Table */}
      <section className="mb-6">
        <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-600 mb-2">Manifested Orders & Delivery Addresses</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse border border-zinc-200">
            <thead>
              <tr className="bg-zinc-100 text-zinc-700 uppercase font-bold text-[10px] border-b border-zinc-200">
                <th className="p-2 border-r border-zinc-200 w-8 text-center">#</th>
                <th className="p-2 border-r border-zinc-200 w-28">Order Ref</th>
                <th className="p-2 border-r border-zinc-200">Salon Name & Destination</th>
                <th className="p-2 border-r border-zinc-200 w-28">Phone</th>
                <th className="p-2 border-r border-zinc-200 w-16 text-center">Boxes</th>
                <th className="p-2 border-r border-zinc-200 w-20 text-right">Weight</th>
                <th className="p-2 border-r border-zinc-200 w-24 text-right">Declared (Rs)</th>
                <th className="p-2 w-20 text-center">Check</th>
              </tr>
            </thead>
            <tbody>
              {manifest.orders.map((ord, idx) => (
                <tr key={ord.order_id} className="border-b border-zinc-200 hover:bg-zinc-50">
                  <td className="p-2 border-r border-zinc-200 text-center font-mono text-zinc-500">{idx + 1}</td>
                  <td className="p-2 border-r border-zinc-200 font-mono font-bold text-zinc-900">{ord.order_number}</td>
                  <td className="p-2 border-r border-zinc-200">
                    <div className="font-bold text-zinc-900">{ord.salon_name}</div>
                    <div className="text-[11px] text-zinc-600 leading-tight">{ord.salon_address || "Address on file"}</div>
                  </td>
                  <td className="p-2 border-r border-zinc-200 font-mono text-zinc-600">{ord.salon_phone || "—"}</td>
                  <td className="p-2 border-r border-zinc-200 text-center font-bold">{ord.box_count}</td>
                  <td className="p-2 border-r border-zinc-200 text-right font-mono">
                    {ord.weight_grams ? `${(ord.weight_grams / 1000).toFixed(2)} kg` : "—"}
                  </td>
                  <td className="p-2 border-r border-zinc-200 text-right font-mono font-semibold text-zinc-900">
                    {rupees(ord.order_total_paisa)}
                  </td>
                  <td className="p-2 text-center">
                    <div className="w-4 h-4 border border-zinc-400 rounded-sm mx-auto" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Custody Transfer Signatures Block */}
      <footer className="mt-8 pt-4 border-t-2 border-zinc-900 grid grid-cols-2 gap-8 text-xs">
        <div>
          <div className="font-bold uppercase text-[10px] text-zinc-500 mb-6">Dispatched By (Warehouse Custodian):</div>
          <div className="border-b border-zinc-400 pb-1 mb-1 font-mono text-zinc-600">Signature: __________________________</div>
          <div className="flex justify-between text-zinc-500 text-[10px]">
            <span>Name: ________________________</span>
            <span>Date: ____________</span>
          </div>
        </div>

        <div>
          <div className="font-bold uppercase text-[10px] text-zinc-500 mb-6">Received By (Courier Driver / Rider):</div>
          <div className="border-b border-zinc-400 pb-1 mb-1 font-mono text-zinc-600">Signature: __________________________</div>
          <div className="flex justify-between text-zinc-500 text-[10px]">
            <span>Rider CNIC: ___________________</span>
            <span>Date: ____________</span>
          </div>
        </div>
      </footer>
    </article>
  );
}
