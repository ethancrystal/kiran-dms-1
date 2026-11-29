"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export type ShortcutItem = {
  keys: string[];
  description: string;
  category: "Navigation" | "Actions";
};

export const OFFICE_SHORTCUTS: ShortcutItem[] = [
  { keys: ["Alt", "1"], description: "Jump to Overview (/office)", category: "Navigation" },
  { keys: ["Alt", "2"], description: "Jump to Salons (/office/salons)", category: "Navigation" },
  { keys: ["Alt", "3"], description: "Jump to Orders & Demand (/office/orders)", category: "Navigation" },
  { keys: ["Alt", "4"], description: "Jump to Deliveries & Dispatch (/office/deliveries)", category: "Navigation" },
  { keys: ["Alt", "5"], description: "Jump to 72h Disputes & Returns (/office/disputes)", category: "Navigation" },
  { keys: ["Alt", "6"], description: "Jump to Bank Reconciliation (/office/reconciliation)", category: "Navigation" },
  { keys: ["Alt", "7"], description: "Jump to Monthly Statements (/office/statements)", category: "Navigation" },
  { keys: ["?"], description: "Show this Keyboard Shortcuts cheat sheet", category: "Actions" },
  { keys: ["Esc"], description: "Close active modal / overlay", category: "Actions" },
];

export function OfficeKeyboardShortcuts() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore shortcut triggers when user is typing inside input, textarea, or contentEditable
      const target = e.target as HTMLElement | null;
      const isInput = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);

      if (e.key === "Escape" && isOpen) {
        setIsOpen(false);
        return;
      }

      if (isInput) return;

      if (e.key === "?" && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setIsOpen((prev) => !prev);
        return;
      }

      if (e.altKey) {
        switch (e.key) {
          case "1":
            e.preventDefault();
            router.push("/office");
            break;
          case "2":
            e.preventDefault();
            router.push("/office/salons");
            break;
          case "3":
            e.preventDefault();
            router.push("/office/orders");
            break;
          case "4":
            e.preventDefault();
            router.push("/office/deliveries");
            break;
          case "5":
            e.preventDefault();
            router.push("/office/disputes");
            break;
          case "6":
            e.preventDefault();
            router.push("/office/reconciliation");
            break;
          case "7":
            e.preventDefault();
            router.push("/office/statements");
            break;
          default:
            break;
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [router, isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
    >
      <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-2xl border border-slate-300">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <h2 id="shortcuts-title" className="text-sm font-bold text-slate-900">
            Office Keyboard Shortcuts (ہاٹ کیز)
          </h2>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="text-slate-400 hover:text-slate-600 text-lg font-bold"
          >
            ×
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Navigation Shortcuts</h3>
            <div className="space-y-1.5">
              {OFFICE_SHORTCUTS.filter((s) => s.category === "Navigation").map((s) => (
                <div key={s.description} className="flex items-center justify-between text-xs py-1">
                  <span className="text-slate-700">{s.description}</span>
                  <div className="flex space-x-1">
                    {s.keys.map((k) => (
                      <kbd
                        key={k}
                        className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[11px] text-slate-800 shadow-sm"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Actions</h3>
            <div className="space-y-1.5">
              {OFFICE_SHORTCUTS.filter((s) => s.category === "Actions").map((s) => (
                <div key={s.description} className="flex items-center justify-between text-xs py-1">
                  <span className="text-slate-700">{s.description}</span>
                  <div className="flex space-x-1">
                    {s.keys.map((k) => (
                      <kbd
                        key={k}
                        className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 font-mono text-[11px] text-slate-800 shadow-sm"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 pt-3 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="px-3 py-1.5 text-xs font-semibold rounded bg-slate-900 text-white hover:bg-slate-800"
          >
            Got it (Esc)
          </button>
        </div>
      </div>
    </div>
  );
}
