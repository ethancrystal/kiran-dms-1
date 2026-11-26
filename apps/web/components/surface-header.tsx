"use client";

import { CurrentPage } from "@/components/page-title";

/**
 * One quiet header for the two client surfaces (rep PWA and salon portal). The office shell has its
 * own topbar; these pages otherwise had no context about which app they were in (audit F10/C12).
 */
export function SurfaceHeader({ hint }: { hint?: string }) {
  return (
    <header className="surface-header">
      <strong>Kiran DMS</strong>
      <CurrentPage />
      {hint ? <span className="muted small">{hint}</span> : null}
    </header>
  );
}
