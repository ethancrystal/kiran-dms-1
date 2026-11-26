"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { titleFor } from "@/lib/page-titles";

/** Sets the browser-tab title on every navigation (audit F10). */
export function PageTitle() {
  const pathname = usePathname();
  useEffect(() => {
    document.title = titleFor(pathname);
  }, [pathname]);
  return null;
}

/** The current page name, for the shell header (audit F10/C12). */
export function CurrentPage() {
  const pathname = usePathname();
  const full = titleFor(pathname);
  const name = full.endsWith(" · Kiran DMS") ? full.slice(0, -" · Kiran DMS".length) : full;
  return <span className="page-title">{name}</span>;
}
