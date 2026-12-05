"use client";

import { BrandLogo } from "@/components/brand-logo";
import { CurrentPage } from "@/components/page-title";

/**
 * One quiet header for the client, auth, and standalone surfaces. Links the Kiran DMS logo back
 * to the home gateway (/).
 */
export function SurfaceHeader({ hint }: { hint?: string }) {
  return (
    <header className="surface-header">
      <BrandLogo />
      <CurrentPage />
      {hint ? <span className="muted small">{hint}</span> : null}
    </header>
  );
}
