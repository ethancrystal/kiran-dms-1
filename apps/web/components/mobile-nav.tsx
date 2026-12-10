"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { OfficeRole } from "@/lib/office-nav";
import { OfficeNav } from "./office-nav";

// The mobile navigation drawer (MJ, 2026-12-10): shown at 62rem and below, with an accessible
// toggle, Escape and scrim-to-close, and a route change that closes it. The desktop sidebar stays
// above 62rem. The drawer carries the same OfficeNav (and its Ctrl+K palette) as the desktop one.

export function MobileNav({ role, vaultGrant }: { role: OfficeRole; vaultGrant: boolean }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    if (pathname) setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="mobile-nav">
      <button
        type="button"
        className="mobile-nav-toggle"
        aria-expanded={open}
        aria-controls="mobile-nav-drawer"
        aria-label="Open navigation"
        onClick={() => setOpen(true)}
      >
        <span aria-hidden="true">☰</span> Menu
      </button>
      {open && (
        <>
          <button type="button" className="mobile-nav-scrim" aria-label="Close navigation" onClick={() => setOpen(false)} />
          <div id="mobile-nav-drawer" role="dialog" aria-modal="true" aria-label="Navigation" className="mobile-nav-drawer">
            <div className="mobile-nav-head">
              <strong>Menu</strong>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close navigation">
                ×
              </button>
            </div>
            <OfficeNav role={role} vaultGrant={vaultGrant} />
          </div>
        </>
      )}
    </div>
  );
}
