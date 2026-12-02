"use client";

import type { SalonOrderStep } from "@kiran/shared";
import { useState } from "react";
import { BilingualTooltip } from "./bilingual-tooltip";

export type SalonOrderTimelineProps = {
  steps?: SalonOrderStep[];
  currentStage?: "in_review" | "in_progress" | "in_transit" | "delivered";
  orderId?: string;
  courierName?: string;
  trackingNumber?: string;
  driverPhone?: string;
  estimatedDelivery?: string;
  className?: string;
};

const DEFAULT_STAGES: Array<{
  step_key: "in_review" | "in_progress" | "in_transit" | "delivered";
  label: string;
  label_ur: string;
  label_roman: string;
  description: string;
  icon: string;
}> = [
  {
    step_key: "in_review",
    label: "1. Order Submitted",
    label_ur: "آرڈر موصول / زیرِ جائزہ",
    label_roman: "Order jaanch mein hai",
    description: "Your replenishment request has been received and is being verified by Kiran Office.",
    icon: "📋",
  },
  {
    step_key: "in_progress",
    label: "2. Packed in Warehouse",
    label_ur: "گودام میں پیکنگ",
    label_roman: "Godam mein packing",
    description: "Cartons sealed with lot numbers and invoice",
    icon: "📦",
  },
  {
    step_key: "in_transit",
    label: "3. Out for Delivery",
    label_ur: "راستے میں ہے",
    label_roman: "Raste mein hai",
    description: "Handed to courier / field sales van",
    icon: "🚚",
  },
  {
    step_key: "delivered",
    label: "4. Delivered to Doorstep",
    label_ur: "سیلون پہنچ گیا",
    label_roman: "Pohanch gaya",
    description: "Received at salon and signed off",
    icon: "🏠",
  },
];

export function SalonOrderTimeline({
  steps,
  currentStage = "in_review",
  orderId,
  courierName = "Kiran Logistics / Courier",
  trackingNumber,
  driverPhone,
  estimatedDelivery,
  className = "",
}: SalonOrderTimelineProps) {
  const [copied, setCopied] = useState(false);
  const stageOrder = ["in_review", "in_progress", "in_transit", "delivered"];
  const currentIdx = stageOrder.indexOf(currentStage);

  const displayOrderNum = orderId ? orderId.slice(0, 8).toUpperCase() : "ORDER";
  const displayTracking = trackingNumber ? trackingNumber.trim() : null;

  const copyTracking = () => {
    if (displayTracking) {
      navigator.clipboard?.writeText(displayTracking);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const whatsappInquiryUrl = `https://wa.me/?text=${encodeURIComponent(
    `As-salamu alaykum Kiran DMS Support,\nI am inquiring about the delivery status of Order #${displayOrderNum}.\nPlease share tracking updates.\nThank you!`,
  )}`;

  return (
    <div className={`rounded-xl border border-slate-200 bg-white p-5 shadow-xs ${className}`} data-testid="salon-order-timeline">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-100">
        <div className="flex items-center space-x-2">
          <span className="text-base">📦</span>
          <h3 className="text-sm font-bold text-slate-900">
            Where Is My Stock? (آرڈر کی صورتحال)
            {orderId && <span className="font-mono font-normal text-slate-500 ml-1.5">#{displayOrderNum}</span>}
          </h3>
          {currentStage !== "delivered" && (
            <span className="inline-flex items-center text-[11px] text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full font-medium">
              <span className="relative flex h-2 w-2 mr-1.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-600" />
              </span>
              Live Tracking
            </span>
          )}
        </div>

        <div className="flex items-center space-x-2">
          <a
            href={whatsappInquiryUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center space-x-1 px-2.5 py-1 text-xs font-semibold rounded bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors"
          >
            <span>💬</span>
            <span>WhatsApp Support</span>
          </a>
          <span
            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
              currentStage === "in_review"
                ? "bg-amber-100 text-amber-800"
                : currentStage === "in_progress"
                  ? "bg-blue-100 text-blue-800"
                  : currentStage === "in_transit"
                    ? "bg-purple-100 text-purple-800"
                    : "bg-emerald-100 text-emerald-800"
            }`}
          >
            {DEFAULT_STAGES.find((s) => s.step_key === currentStage)?.label ?? currentStage}
          </span>
        </div>
      </div>

      {/* 4-Stage Progress Visual Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
        {DEFAULT_STAGES.map((stage, idx) => {
          const stepData = steps?.find((s) => s.step_key === stage.step_key);
          const isCompleted =
            idx < currentIdx || stepData?.status === "completed" || (currentStage === "delivered" && idx === currentIdx);
          const isCurrent =
            (idx === currentIdx && currentStage !== "delivered") ||
            (stepData?.status === "current" && currentStage !== "delivered");

          return (
            <div
              key={stage.step_key}
              className={`p-3 rounded-lg border text-left transition-all ${
                isCurrent
                  ? "border-blue-500 bg-blue-50/60 shadow-xs ring-1 ring-blue-500"
                  : isCompleted
                    ? "border-emerald-200 bg-emerald-50/30"
                    : "border-slate-100 bg-slate-50/50 text-slate-400"
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-base">{stage.icon}</span>
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                    isCompleted
                      ? "bg-emerald-600 text-white"
                      : isCurrent
                        ? "bg-blue-600 text-white"
                        : "bg-slate-200 text-slate-500"
                  }`}
                >
                  {isCompleted ? "✓" : idx + 1}
                </span>
              </div>

              <div className="flex flex-col">
                <BilingualTooltip
                  en={stage.label}
                  ur={stage.label_ur}
                  urRoman={stage.label_roman}
                  className={`text-xs font-bold ${
                    isCurrent ? "text-blue-950" : isCompleted ? "text-emerald-950" : "text-slate-500"
                  }`}
                />
                <span className="text-[10px] text-slate-500 font-serif mt-0.5">
                  {stage.label_ur} · <span className="italic">{stage.label_roman}</span>
                </span>
              </div>

              <p className="text-[11px] text-slate-600 mt-1.5 leading-tight">{stage.description}</p>
            </div>
          );
        })}
      </div>

      {/* Transit Dispatch Information Card */}
      {(currentStage === "in_progress" || currentStage === "in_transit") && (
        <div className="mt-4 p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-4">
            <div>
              <span className="text-slate-500 block text-[10px] uppercase font-semibold">Courier / Dispatcher</span>
              <span className="font-semibold text-slate-900">{courierName}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-[10px] uppercase font-semibold">Tracking #</span>
              {displayTracking ? (
                <div className="flex items-center space-x-1.5">
                  <span className="font-mono font-bold text-slate-800">{displayTracking}</span>
                  <button
                    type="button"
                    onClick={copyTracking}
                    className="text-[10px] text-blue-600 hover:text-blue-800 font-semibold underline"
                  >
                    {copied ? "Copied!" : "Copy"}
                  </button>
                </div>
              ) : (
                <span className="font-medium text-slate-500 italic">Pending Assignment</span>
              )}
            </div>
            {driverPhone && (
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-semibold">Driver Contact</span>
                <a href={`tel:${driverPhone}`} className="font-semibold text-blue-600 hover:underline">
                  {driverPhone}
                </a>
              </div>
            )}
          </div>

          <div className="text-right">
            <span className="text-slate-500 block text-[10px] uppercase font-semibold">Estimated Delivery</span>
            <span className="font-semibold text-slate-900">{estimatedDelivery || "Within 24 to 48 Hours"}</span>
          </div>
        </div>
      )}

      {/* Contextual Status Alerts */}
      {currentStage === "in_review" && (
        <div className="mt-3 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start space-x-2">
          <span className="text-sm">⏳</span>
          <div>
            <strong className="font-semibold">Order In Review (آرڈر زیرِ جائزہ ہے):</strong>
            <p className="mt-0.5 text-amber-800">
              Your replenishment request has been received. The office is verifying current warehouse stock and delivery schedule.
            </p>
          </div>
        </div>
      )}

      {currentStage === "delivered" && (
        <div className="mt-3 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start space-x-2">
          <span className="text-sm">✅</span>
          <div>
            <strong className="font-semibold">Delivered & Invoiced (پہنچ گیا اور انوائس تیار ہے):</strong>
            <p className="mt-0.5 text-emerald-800">
              Your parcel was delivered. In case of any cracked or leaking bottle, you have 72 hours to file a claim via the
              Damaged Bottle button.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
