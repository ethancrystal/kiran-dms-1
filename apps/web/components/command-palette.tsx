"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { type CommandItem, DEFAULT_OFFICE_COMMANDS, filterCommands } from "@/lib/command-palette";

export interface CommandPaletteProps {
  isOwner?: boolean;
}

export function CommandPalette({ isOwner = false }: CommandPaletteProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const filtered = filterCommands(DEFAULT_OFFICE_COMMANDS, query, isOwner);

  // Open/close keyboard listeners
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+K or Cmd+K toggles the palette
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isInput = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);

      // '?' opens palette when not inside an input
      if (!isInput && e.key === "?" && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setIsOpen(true);
        return;
      }

      // Alt+1..7 direct page jumps (retaining legacy shortcuts)
      if (e.altKey && !isOpen) {
        const altMap: Record<string, string> = {
          "1": "/office",
          "2": "/office/salons",
          "3": "/office/orders",
          "4": "/office/deliveries",
          "5": "/office/disputes",
          "6": "/office/reconciliation",
          "7": "/office/statements",
        };
        if (altMap[e.key]) {
          e.preventDefault();
          router.push(altMap[e.key]);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [router, isOpen]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Keyboard navigation inside open palette
  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      setIsOpen(false);
      return;
    }

    if (filtered.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filtered.length);
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      const target = filtered[activeIndex];
      if (target?.href) {
        setIsOpen(false);
        router.push(target.href);
      }
    }
  };

  const handleSelect = (item: CommandItem) => {
    if (item.href) {
      setIsOpen(false);
      router.push(item.href);
    }
  };

  return (
    <>
      {/* Quick Launch Trigger Button in UI */}
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="flex items-center space-x-2 px-3 py-1.5 text-xs text-slate-500 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md transition-colors"
        aria-label="Open Command Palette (Ctrl+K)"
        title="Press Ctrl+K or Cmd+K to search"
      >
        <span className="font-semibold text-slate-700">🔍 Search / Jump</span>
        <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-white border border-slate-300 rounded shadow-xs text-slate-600">
          Ctrl+K
        </kbd>
      </button>

      {/* Modal Dialog */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Universal Command Palette"
        >
          <button
            type="button"
            className="fixed inset-0 w-full h-full cursor-default bg-transparent"
            onClick={() => setIsOpen(false)}
            aria-label="Close command palette"
          />

          <div className="relative w-full max-w-xl rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden z-10 flex flex-col max-h-[75vh]">
            {/* Search Input Bar */}
            <div className="flex items-center px-4 py-3 border-b border-slate-200 bg-slate-50/50">
              <span className="text-slate-400 mr-3 text-sm">🔍</span>
              <input
                ref={inputRef}
                type="text"
                role="combobox"
                aria-expanded="true"
                aria-autocomplete="list"
                aria-controls={listboxId}
                aria-activedescendant={filtered[activeIndex]?.id}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleInputKeyDown}
                placeholder="Type a command, route, or keyword (e.g. Salons, Orders, Disputes, QR)..."
                className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-hidden"
              />
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-xs px-1.5 py-0.5 rounded border border-slate-300 bg-white text-slate-500 hover:text-slate-700 ml-2"
              >
                Esc
              </button>
            </div>

            {/* Filtered Commands Listbox */}
            <div id={listboxId} role="listbox" className="flex-1 overflow-y-auto p-2 divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No matching commands found for &ldquo;{query}&rdquo;
                </div>
              ) : (
                filtered.map((item, idx) => {
                  const isSelected = idx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      id={item.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handleSelect(item)}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg flex items-center justify-between text-xs transition-colors cursor-pointer ${
                        isSelected ? "bg-slate-900 text-white" : "text-slate-800 hover:bg-slate-100"
                      }`}
                    >
                      <div className="flex flex-col pr-3">
                        <div className="flex items-center space-x-2">
                          <span className={`font-semibold ${isSelected ? "text-white" : "text-slate-900"}`}>{item.title}</span>
                          {item.badge && (
                            <span
                              className={`px-1.5 py-0.2 rounded text-[10px] font-mono ${
                                isSelected ? "bg-slate-700 text-amber-300" : "bg-slate-100 text-slate-600 border border-slate-200"
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </div>
                        {item.description && (
                          <span className={`text-[11px] mt-0.5 ${isSelected ? "text-slate-300" : "text-slate-500"}`}>
                            {item.description}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center space-x-2 shrink-0">
                        <span
                          className={`text-[10px] uppercase font-semibold ${isSelected ? "text-slate-400" : "text-slate-400"}`}
                        >
                          {item.category}
                        </span>
                        {item.shortcut && (
                          <kbd
                            className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                              isSelected
                                ? "bg-slate-800 text-slate-200 border border-slate-700"
                                : "bg-slate-100 text-slate-600 border border-slate-300"
                            }`}
                          >
                            {item.shortcut}
                          </kbd>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Footer Navigation Hints */}
            <div className="px-4 py-2 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-[11px] text-slate-500">
              <div className="flex items-center space-x-3">
                <span>
                  <kbd className="font-mono bg-white px-1 py-0.5 border border-slate-200 rounded">↑</kbd>
                  <kbd className="font-mono bg-white px-1 py-0.5 border border-slate-200 rounded ml-1">↓</kbd> to navigate
                </span>
                <span>
                  <kbd className="font-mono bg-white px-1 py-0.5 border border-slate-200 rounded">↵</kbd> to open
                </span>
              </div>
              <span className="font-medium text-slate-600">Kiran DMS Command Palette</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
