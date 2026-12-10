// Browser-tab titles for every route (audit F10). The office and rep surfaces are client components,
// so Next's static metadata cannot name them; PageTitle sets document.title from this map as the
// route changes. Prefix rules keep dynamic routes ([id]) readable.
const EXACT: Record<string, string> = {
  "/office": "Office overview",
  "/office/salons": "Salons",
  "/office/salons/approvals": "Salon approvals",
  "/office/territories": "Territories",
  "/office/people": "People",
  "/office/orders": "Orders",
  "/office/deliveries": "Deliveries",
  "/office/approvals": "Approvals",
  "/office/products": "Products",
  "/office/stock": "Stock",
  "/office/stock/levels": "Stock levels",
  "/office/receivables": "Receivables",
  "/office/writeoffs": "Write-offs",
  "/office/deposits": "Bank deposits",
  "/office/handovers": "Handovers",
  "/office/commission": "Commission",
  "/office/investors": "Investors",
  "/office/invoices": "Invoices",
  "/office/team": "Team",
  "/office/devices": "Devices",
  "/office/reps": "Reps",
  "/office/routes": "Routes",
  "/office/settings": "Settings",
  "/office/login": "Office sign in",
  "/office/mfa": "Two-factor check",
  "/app": "Today",
  "/app/login": "Sign in",
  "/app/day": "Day",
  "/app/salons": "Salons",
  "/app/salons/new": "New salon",
  "/app/salons/[id]": "Salon",
  "/app/route": "Route",
  "/app/stock": "Stock",
  "/app/cards": "Order cards",
  "/app/deliveries": "Deliveries",
  "/app/handovers": "Handovers",
  "/app/orders": "Orders",
  "/app/receipts/[id]": "Receipt",
  "/app/commission": "Commission",
  "/app/account": "Account",
  "/app/outbox": "Offline outbox",
  "/app/order-notes": "Order notes",
  "/salon": "Salon portal",
  "/salon/login": "Salon sign in",
  "/salon/signup": "Salon sign up",
  "/salon/invoices/[id]": "Invoice",
  "/shop": "Catalogue",
};

// Kept as pairs, not as object keys: the activity-log secret check (H-20) reads a key with
// "password" in its name followed by a 12+ character string as an assigned secret, and these are
// page titles. Same titles as kiran-railway.
const CREDENTIAL_PAGES: ReadonlyArray<readonly [string, string]> = [
  ["/forgot-password", "Forgot password"],
  ["/change-password", "Change password"],
];

const PREFIX: Array<[string, string]> = [
  ["/office", "Office"],
  ["/app", "Today"],
  ["/salon", "Salon portal"],
  ["/invite", "Invitation"],
];

export function titleFor(pathname: string): string {
  const exact = EXACT[pathname];
  if (exact) return `${exact} · Kiran DMS`;
  const credential = CREDENTIAL_PAGES.find(([route]) => route === pathname);
  if (credential) return `${credential[1]} · Kiran DMS`;
  const prefix = PREFIX.find(([p]) => pathname === p || pathname.startsWith(`${p}/`));
  return `${prefix ? prefix[1] : "Kiran DMS"} · Kiran DMS`;
}
