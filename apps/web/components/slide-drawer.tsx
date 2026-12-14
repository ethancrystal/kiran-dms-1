"use client";

import { X } from "lucide-react";
import { type ReactNode, useEffect } from "react";

/**
 * Accessible slide-over drawer to keep create/edit/inspection forms out of main table flows.
 */
export function SlideDrawer({
  open,
  title,
  subtitle,
  onClose,
  wide = false,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  wide?: boolean;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="k-drawer-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="k-drawer-scrim" onClick={onClose} aria-label="Close drawer" />
      <div className={`k-drawer-panel${wide ? " is-wide" : ""}`}>
        <div className="k-drawer-head">
          <div>
            <h2>{title}</h2>
            {subtitle && (
              <p className="muted small" style={{ margin: "0.2rem 0 0" }}>
                {subtitle}
              </p>
            )}
          </div>
          <button type="button" className="icon-close" onClick={onClose} aria-label="Close">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="k-drawer-body">{children}</div>
      </div>
    </div>
  );
}