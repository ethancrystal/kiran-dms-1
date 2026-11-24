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
