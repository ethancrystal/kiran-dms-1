"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { getHubForPath, type OfficeRole } from "@/lib/office-nav";

/**
 * Contextual sub-navigation strip for the 7 Office hubs.
 * Preserves every legacy route URL while grouping related operations visually.
 */
export function HubTabs({ role, vaultGrant }: { role: OfficeRole; vaultGrant: boolean }) {
  const pathname = usePathname();
  const hub = getHubForPath(pathname, role, vaultGrant);

  if (!hub || hub.tabs.length <= 1) {
    return null;
  }

  return (
    <nav className="k-hub-tabs no-print" aria-label={`${hub.title} sections`}>
      {hub.tabs.map((tab) => {
        const active =
          pathname === tab.href ||
          (tab.href !== "/office" && tab.match?.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) ||
          (tab.href !== "/office" && !tab.match && pathname.startsWith(`${tab.href}/`));

        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`k-hub-tab${active ? " is-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}