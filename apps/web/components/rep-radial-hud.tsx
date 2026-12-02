"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export type RadialAction = {
  id: string;
  label: string;
  labelUrdu: string;
  href: string;
  icon: string;
  color: string;
};

export const RADIAL_ACTIONS: readonly RadialAction[] = [
  {
    id: "action-cash",
    label: "Cash",
    labelUrdu: "نقد وصولی",
    href: "/app/handovers",
    icon: "💵",
    color: "bg-emerald-600 hover:bg-emerald-700 text-white",
  },
  {
    id: "action-order",
    label: "Order",
    labelUrdu: "نیا آرڈر",
    href: "/app/orders",
    icon: "📦",
    color: "bg-amber-600 hover:bg-amber-700 text-white",
  },
  {
    id: "action-qr",
    label: "Receipt QR",
    labelUrdu: "رسید کیو آر",
    href: "/app/receipts",
    icon: "📱",
    color: "bg-indigo-600 hover:bg-indigo-700 text-white",
  },
  {
    id: "action-salons",
    label: "Salons",
    labelUrdu: "سیلون لسٹ",
    href: "/app/salons",
    icon: "📍",
    color: "bg-sky-600 hover:bg-sky-700 text-white",
  },
  {
    id: "action-notes",
    label: "Notes",
    labelUrdu: "فیلڈ نوٹس",
    href: "/app/order-notes",
    icon: "📝",
    color: "bg-purple-600 hover:bg-purple-700 text-white",
  },
  {
    id: "action-outbox",
    label: "Sync",
    labelUrdu: "آؤٹ باکس",
    href: "/app/outbox",
    icon: "⚡",
    color: "bg-slate-700 hover:bg-slate-800 text-white",
  },
];

export function RepRadialHud() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);

  // Suppress on login page or verify portal
  if (pathname === "/app/login" || pathname?.startsWith("/verify")) {
    return null;
  }

  const triggerHaptic = () => {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(40);
      }
    } catch {
      // Haptics optional on unsupported devices
    }
  };

  const handleToggle = () => {
    triggerHaptic();
    setIsOpen((prev) => !prev);
  };

  return (
    <aside className="fixed bottom-20 right-4 z-40 select-none print:hidden" aria-label="Motorbike Quick Action Wheel">
      {/* Backdrop overlay when open */}
      {isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 w-full h-full bg-black/40 backdrop-blur-2xs cursor-default -z-10"
          aria-label="Close action wheel"
        />
      )}

      {/* Expanded Quick Action Items */}
      {isOpen && (
        <div
          role="menu"
          aria-label="Rep Quick Actions"
          className="absolute bottom-16 right-0 mb-3 flex flex-col items-end space-y-2.5 animate-in fade-in slide-in-from-bottom-4 duration-150"
        >
          {RADIAL_ACTIONS.map((action) => (
            <Link
              key={action.id}
              href={action.href}
              onClick={() => {
                triggerHaptic();
                setIsOpen(false);
              }}
              role="menuitem"
              className="flex items-center space-x-2.5 group"
            >
              <span className="px-2.5 py-1 text-xs font-semibold rounded-md shadow-md bg-white border border-slate-200 text-slate-800 flex items-center space-x-1.5 whitespace-nowrap">
                <span>{action.label}</span>
                <span className="text-[10px] text-slate-500 font-serif border-l border-slate-200 pl-1.5">{action.labelUrdu}</span>
              </span>
              <div
                className={`w-12 h-12 rounded-full shadow-lg flex items-center justify-center text-lg transition-transform active:scale-95 ${action.color}`}
              >
                {action.icon}
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Primary Floating Action Trigger (FAB) */}
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label="Open 1-Thumb Motorbike Quick Actions"
        className={`w-14 h-14 rounded-full shadow-2xl flex items-center justify-center font-bold text-white transition-all duration-200 active:scale-90 border-2 border-white/80 ${
          isOpen
            ? "bg-slate-900 rotate-45 text-2xl"
            : "bg-linear-to-tr from-amber-600 to-amber-500 text-xl hover:from-amber-700 hover:to-amber-600 ring-4 ring-amber-500/20"
        }`}
      >
        {isOpen ? "✕" : "⚡"}
      </button>
    </aside>
  );
}
