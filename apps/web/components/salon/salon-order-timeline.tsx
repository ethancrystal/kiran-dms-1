"use client";

import type { SalonOrderStep } from "@kiran/shared";
import { BilingualTooltip } from "./bilingual-tooltip";

export type SalonOrderTimelineProps = {
  steps?: SalonOrderStep[];
  currentStage?: "in_review" | "in_progress" | "in_transit" | "delivered";
  orderId?: string;
  className?: string;
};

const DEFAULT_STAGES: Array<{
  step_key: "in_review" | "in_progress" | "in_transit" | "delivered";
  label: string;
  label_ur: string;
  label_roman: string;
  description: string;
}> = [
  {
    step_key: "in_review",
    label: "In Review",
    label_ur: "زیرِ جائزہ",
    label_roman: "Jaanch mein",
    description: "Your order is in review with office",
  },
  {
    step_key: "in_progress",
    label: "In Progress",
    label_ur: "تیاری میں",
    label_roman: "Tayyari ho rahi hai",
    description: "We are in the process of sending this product to you",
  },
  {
    step_key: "in_transit",
    label: "In Transit",
    label_ur: "راستے میں",
    label_roman: "Raste mein hai",
    description: "Dispatched with courier/rep",
  },
  {
    step_key: "delivered",
    label: "Delivered",
    label_ur: "پہنچ گیا",
    label_roman: "Pohanch gaya",
    description: "Received & invoiced",
  },
];

export function SalonOrderTimeline({ steps, currentStage = "in_review", orderId, className = "" }: SalonOrderTimelineProps) {
  const stageOrder = ["in_review", "in_progress", "in_transit", "delivered"];
  const currentIdx = stageOrder.indexOf(currentStage);

  return (
    <div className={`rounded-lg border border-slate-200 bg-white p-4 shadow-sm ${className}`} data-testid="salon-order-timeline">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center space-x-2">
          <h3 className="text-sm font-semibold text-slate-800">
            Order Status Lifecycle {orderId && <span className="font-normal text-slate-500">#{orderId.slice(0, 8)}</span>}
          </h3>
          {currentStage !== "delivered" && (
            <span className="flex items-center text-[11px] text-blue-600 font-medium">
              <span className="relative flex h-2 w-2 mr-1">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500" />
              </span>
              Live Tracking
            </span>
          )}
        </div>
        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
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

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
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
              className={`p-3 rounded border text-left transition-all ${
                isCurrent
                  ? "border-blue-500 bg-blue-50/50 shadow-sm ring-1 ring-blue-500"
                  : isCompleted
                    ? "border-emerald-200 bg-emerald-50/30"
                    : "border-slate-100 bg-slate-50 text-slate-400"
              }`}
            >
              <div className="flex items-center space-x-2 mb-1">
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold ${
                    isCompleted
                      ? "bg-emerald-600 text-white"
                      : isCurrent
                        ? "bg-blue-600 text-white"
                        : "bg-slate-200 text-slate-500"
                  }`}
                >
                  {isCompleted ? "✓" : idx + 1}
                </span>
                <BilingualTooltip
                  en={stage.label}
                  ur={stage.label_ur}
                  urRoman={stage.label_roman}
                  className={`text-xs font-semibold ${
                    isCurrent ? "text-blue-900" : isCompleted ? "text-emerald-900" : "text-slate-500"
                  }`}
                />
              </div>
              <p className="text-[11px] text-slate-600 mt-1 leading-tight">{stage.description}</p>
            </div>
          );
        })}
      </div>

      {currentStage === "in_review" && (
        <div className="mt-3 p-2.5 rounded bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start space-x-2">
          <span className="font-bold">Notice:</span>
          <span>
            Your order is currently in review. The office has been notified and will verify pricing and delivery schedule shortly.
          </span>
        </div>
      )}

      {currentStage === "in_progress" && (
        <div className="mt-3 p-2.5 rounded bg-blue-50 border border-blue-200 text-xs text-blue-800 flex items-start space-x-2">
          <span className="font-bold">Status:</span>
          <span>We are in the process of sending this product to you.</span>
        </div>
      )}

      {currentStage === "in_transit" && (
        <div className="mt-3 p-2.5 rounded bg-purple-50 border border-purple-200 text-xs text-purple-800 flex items-start space-x-2">
          <span className="font-bold">In Transit:</span>
          <span>Your order is on the way with our field representative / courier.</span>
        </div>
      )}

      {currentStage === "delivered" && (
        <div className="mt-3 p-2.5 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start space-x-2">
          <span className="font-bold">Delivered:</span>
          <span>Your order has been delivered and invoiced by the office. No further action needed on your part.</span>
        </div>
      )}
    </div>
  );
}
