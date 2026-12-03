"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

interface NavItem {
  href: string;
  label: string;
  labelUrdu: string;
  testId: string;
  icon: (active: boolean) => ReactNode;
  isActive: (path: string) => boolean;
}

const NAV_ITEMS: readonly NavItem[] = [
  {
    href: "/app",
    label: "Today",
    labelUrdu: "آج",
    testId: "rep-nav-today",
    isActive: (path) => path === "/app" || path === "/app/day",
    icon: (active) => (
      <svg
        className="rep-bottom-nav-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? "2.5" : "2"}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
        <line x1="16" x2="16" y1="2" y2="6" />
        <line x1="8" x2="8" y1="2" y2="6" />
        <line x1="3" x2="21" y1="10" y2="10" />
      </svg>
    ),
  },
  {
    href: "/app/route",
    label: "Route",
    labelUrdu: "راستہ",
    testId: "rep-nav-route",
    isActive: (path) => path.startsWith("/app/route"),
    icon: (active) => (
      <svg
        className="rep-bottom-nav-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? "2.5" : "2"}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="6" cy="19" r="3" />
        <path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15" />
        <circle cx="18" cy="5" r="3" />
      </svg>
    ),
  },
  {
    href: "/app/salons",
    label: "Salons",
    labelUrdu: "سیلون",
    testId: "rep-nav-salons",
    isActive: (path) => path.startsWith("/app/salons"),
    icon: (active) => (
      <svg
        className="rep-bottom-nav-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? "2.5" : "2"}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <polyline points="9 22 9 12 15 12 15 22" />
      </svg>
    ),
  },
  {
    href: "/app/order-notes",
    label: "Notes",
    labelUrdu: "نوٹس",
    testId: "rep-nav-notes",
    isActive: (path) => path.startsWith("/app/order-notes"),
    icon: (active) => (
      <svg
        className="rep-bottom-nav-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? "2.5" : "2"}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
        <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
        <path d="M9 12h6" />
        <path d="M9 16h6" />
      </svg>
    ),
  },
  {
    href: "/app/account",
    label: "More",
    labelUrdu: "مزید",
    testId: "rep-nav-more",
    isActive: (path) =>
      path.startsWith("/app/account") ||
      path.startsWith("/app/commission") ||
      path.startsWith("/app/stock") ||
      path.startsWith("/app/handovers") ||
      path.startsWith("/app/outbox") ||
      path.startsWith("/app/orders") ||
      path.startsWith("/app/deliveries") ||
      path.startsWith("/app/receipts") ||
      path.startsWith("/app/cards"),
    icon: (active) => (
      <svg
        className="rep-bottom-nav-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={active ? "2.5" : "2"}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="1.5" />
        <circle cx="19" cy="12" r="1.5" />
        <circle cx="5" cy="12" r="1.5" />
        <circle cx="12" cy="5" r="1.5" />
        <circle cx="19" cy="5" r="1.5" />
        <circle cx="5" cy="5" r="1.5" />
        <circle cx="12" cy="19" r="1.5" />
        <circle cx="19" cy="19" r="1.5" />
        <circle cx="5" cy="19" r="1.5" />
      </svg>
    ),
  },
];

export function RepBottomNav() {
  const pathname = usePathname();

  // Suppress on login or verify surfaces
  if (pathname === "/app/login" || pathname?.startsWith("/verify")) {
    return null;
  }

  return (
    <nav className="rep-bottom-nav" aria-label="Rep mobile navigation">
      {NAV_ITEMS.map((item) => {
        const active = item.isActive(pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            data-testid={item.testId}
            aria-current={active ? "page" : undefined}
            className={`rep-bottom-nav-item${active ? " active" : ""}`}
          >
            {item.icon(active)}
            <span className="rep-bottom-nav-label">
              <span>{item.label}</span>
              <span className="rep-bottom-nav-urdu" aria-hidden="true">
                {item.labelUrdu}
              </span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
