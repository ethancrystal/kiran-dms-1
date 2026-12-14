// The office sidebar (frontend plan section 4). Only pages that exist and work are listed; a group with
// no page yet (Controls, Reports) is left out until it has one. Hiding an item is
// convenience, never a control: RLS and the app.* functions decide every read and write (doc 06 section 2).
//
// `ownerOnly` hides an item from the manager. Settings is the one owner-only page (FLOW-14); Team is
// governance, but a manager reads it without controls (H-15).

export type OfficeRole = "owner" | "manager";

export type NavItem = { href: string; label: string; ownerOnly?: boolean; grantOnly?: boolean; also?: readonly string[] };
export type NavGroup = { title: string; items: readonly NavItem[] };

export const OFFICE_NAV: readonly NavGroup[] = [
  { title: "Overview", items: [{ href: "/office", label: "Overview" }] },
  {
    title: "Customers and Salons",
    items: [
      { href: "/office/salons", label: "Salons" },
      { href: "/office/salons/approvals", label: "Salon approvals" },
      { href: "/office/territories", label: "Territories" },
      { href: "/office/people", label: "People" },
    ],
  },
  {
    title: "Orders and Deliveries",
    items: [
      { href: "/office/orders", label: "Orders" },
      { href: "/office/deliveries", label: "Delivery approvals" },
      { href: "/office/disputes", label: "Product disputes" },
      { href: "/office/approvals", label: "Approvals" },
    ],
  },
  {
    title: "Inventory and Stock",
    items: [
      { href: "/office/products", label: "Products" },
      { href: "/office/stock", label: "Stock" },
      { href: "/office/stock/levels", label: "Stock levels" },
      { href: "/office/demand", label: "Lost demand" },
      { href: "/office/returns", label: "Returns & Quarantine" },
    ],
  },
  {
    title: "Money and Collections",
    items: [
      { href: "/office/receivables", label: "Receivables" },
      { href: "/office/escalations", label: "Overdue timers" },
      { href: "/office/credit-rules", label: "Credit rules" },
      { href: "/office/credit-notes", label: "Credit notes" },
      { href: "/office/statements", label: "Monthly statements" },
      { href: "/office/reconciliation", label: "Bank reconciliation" },
      { href: "/office/writeoffs", label: "Write-offs" },
      { href: "/office/deposits", label: "Bank deposits" },
      { href: "/office/handovers", label: "Cash handover" },
      { href: "/office/commission", label: "Commission" },
      { href: "/office/investors", label: "Investors" },
      { href: "/office/invoices", label: "Invoices", also: ["/office/receipts"] },
    ],
  },
  {
    title: "Field Team",
    items: [
      { href: "/office/team", label: "Team" },
      { href: "/office/devices", label: "Devices" },
      { href: "/office/reps", label: "Rep performance" },
      { href: "/office/scorecards", label: "Scorecards & Onboarding" },
      { href: "/office/routes", label: "Routes" },
    ],
  },
  {
    title: "Administration",
    items: [
      { href: "/office/reports", label: "Reports & Accountant pack" },
      { href: "/office/account", label: "My account" },
      { href: "/office/settings", label: "Settings", ownerOnly: true },
      { href: "/office/digest", label: "Daily checks", ownerOnly: true },
    ],
  },
  {
    title: "Classified",
    // The supplier vault (P1-05). A grantOnly item shows to the owner and to a manager who holds the
    // vault grant; the vault_api functions refuse everyone else whatever the sidebar shows.
    items: [{ href: "/office/vault/suppliers", label: "Supplier vault", grantOnly: true }],
  },
];

/** The groups this role sees; a group left with no item is dropped. */
export const navFor = (role: OfficeRole, vaultGrant = false): NavGroup[] =>
  OFFICE_NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => (role === "owner" || !i.ownerOnly) && (vaultGrant || !i.grantOnly)),
  })).filter((g) => g.items.length > 0);

const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/**
 * The one item a path belongs to: the home only on /office itself, otherwise the longest match, so
 * /office/salons/approvals lights Salon approvals and not Salons, and /office/reps/abc Rep performance.
 */
export function currentHref(pathname: string, groups: readonly NavGroup[]): string | null {
  const items = groups.flatMap((g) => g.items).filter((i) => i.href !== "/office");
  const hits = items.flatMap((i) =>
    [i.href, ...(i.also ?? [])].filter((base) => under(pathname, base)).map((base) => ({ href: i.href, length: base.length })),
  );
  if (hits.length > 0) return hits.reduce((a, b) => (b.length > a.length ? b : a)).href;
  return pathname === "/office" ? "/office" : null;
}

export type HubTab = { href: string; label: string; match?: readonly string[] };
export type Hub = { id: string; title: string; tabs: HubTab[] };

/** The 7 hubs, built from routes that exist in this tree (no dead tabs). */
const HUBS: readonly Hub[] = [
  { id: "overview", title: "Overview", tabs: [{ href: "/office", label: "Overview" }] },
  {
    id: "salons",
    title: "Salons & Territories",
    tabs: [
      { href: "/office/salons", label: "Salons" },
      { href: "/office/territories", label: "Territories" },
      { href: "/office/people", label: "People" },
    ],
  },
  {
    id: "orders",
    title: "Orders & Dispatch",
    tabs: [
      { href: "/office/orders", label: "Orders" },
      { href: "/office/deliveries", label: "Deliveries" },
      { href: "/office/disputes", label: "Disputes" },
      { href: "/office/approvals", label: "Approvals" },
    ],
  },
  {
    id: "inventory",
    title: "Inventory & Stock",
    tabs: [
      { href: "/office/products", label: "Products" },
      { href: "/office/stock", label: "Stock" },
      { href: "/office/stock/levels", label: "Stock levels" },
      { href: "/office/returns", label: "Returns" },
    ],
  },
  {
    id: "money",
    title: "Money",
    tabs: [
      { href: "/office/receivables", label: "Receivables" },
      { href: "/office/credit-notes", label: "Credit notes" },
      { href: "/office/statements", label: "Statements" },
    ],
  },
  {
    id: "settings",
    title: "Settings",
    tabs: [
      { href: "/office/settings", label: "Settings" },
      { href: "/office/team", label: "Team" },
    ],
  },
];

/** The hub a path belongs to, so HubTabs can render its sub-tabs (or null for single-tab hubs). */
export function getHubForPath(pathname: string, _role: OfficeRole = "owner", _vaultGrant = false): Hub | null {
  for (const hub of HUBS) {
    for (const tab of hub.tabs) {
      if (pathname === tab.href) return hub;
      if (tab.match?.some((prefix) => under(pathname, prefix))) return hub;
      if (!tab.match && under(pathname, tab.href)) return hub;
    }
  }
  return null;
}