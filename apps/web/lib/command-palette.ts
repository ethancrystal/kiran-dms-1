/**
 * Command Palette Core Engine & Filter Utilities.
 * Powers the universal Ctrl+K / Cmd+K spotlight search across Kiran DMS.
 */

export type CommandItem = {
  id: string;
  title: string;
  description?: string;
  category: "Quick Actions" | "Navigation" | "Governance & Settings";
  href?: string;
  shortcut?: string;
  badge?: string;
  keywords?: readonly string[];
  ownerOnly?: boolean;
};

export const DEFAULT_OFFICE_COMMANDS: readonly CommandItem[] = [
  // Quick Actions (Top priority)
  {
    id: "action-verify-qr",
    title: "Verify Cash Receipt QR",
    description: "Scan or enter signature from rep digital receipt",
    category: "Quick Actions",
    href: "/verify/receipt",
    badge: "Public / Rep",
    keywords: ["qr", "receipt", "verify", "cash", "payment", "raseed", "scan"],
  },
  {
    id: "action-lost-demand",
    title: "Lost Demand & Stock Shortfall",
    description: "Inspect missed sales and stockout replenishment needs",
    category: "Quick Actions",
    href: "/office/demand",
    badge: "P1-17",
    keywords: ["demand", "shortfall", "lost", "stockout", "out of stock", "replenish", "talab"],
  },
  {
    id: "action-72h-disputes",
    title: "72-Hour Product Disputes",
    description: "Review damaged bottles and salon return claims",
    category: "Quick Actions",
    href: "/office/disputes",
    shortcut: "Alt+5",
    badge: "72h SLA",
    keywords: ["dispute", "damaged", "bottle", "leaking", "return", "claim", "tanaza"],
  },
  {
    id: "action-bank-recon",
    title: "Bank Statement Reconciliation",
    description: "Match UTR deposits and upload bank statement CSV",
    category: "Quick Actions",
    href: "/office/reconciliation",
    shortcut: "Alt+6",
    keywords: ["bank", "reconciliation", "statement", "csv", "utr", "deposit", "match"],
  },
  {
    id: "action-delivery-approvals",
    title: "Delivery Approvals & Dispatch",
    description: "Authorize shipments and courier handovers",
    category: "Quick Actions",
    href: "/office/deliveries",
    shortcut: "Alt+4",
    keywords: ["delivery", "dispatch", "courier", "approve", "tcs", "leopards", "van"],
  },
  {
    id: "action-monthly-statements",
    title: "Monthly Salon Statements",
    description: "Generate and review 30-day billing statements",
    category: "Quick Actions",
    href: "/office/statements",
    shortcut: "Alt+7",
    keywords: ["statements", "monthly", "ledger", "bills", "hisab"],
  },
  {
    id: "action-escalations",
    title: "Overdue Timers & Escalations",
    description: "Track unpaid invoices and grace period expirations",
    category: "Quick Actions",
    href: "/office/escalations",
    badge: "Risk",
    keywords: ["overdue", "escalation", "timer", "aging", "delay", "wajibul-ada"],
  },

  // Navigation: Core Operations
  {
    id: "nav-overview",
    title: "Overview Dashboard",
    description: "Daily KPIs, collections summary, and quick status",
    category: "Navigation",
    href: "/office",
    shortcut: "Alt+1",
    keywords: ["home", "dashboard", "overview", "kpi", "sales"],
  },
  {
    id: "nav-salons",
    title: "Salon Directory",
    description: "Browse registered salons, credit limits, and balances",
    category: "Navigation",
    href: "/office/salons",
    shortcut: "Alt+2",
    keywords: ["salons", "customers", "parlors", "parlour", "directory"],
  },
  {
    id: "nav-salon-approvals",
    title: "Salon Onboarding Approvals",
    description: "Approve newly registered salon accounts",
    category: "Navigation",
    href: "/office/salons/approvals",
    keywords: ["salon approval", "new salon", "onboard", "verify salon"],
  },
  {
    id: "nav-orders",
    title: "Sales Orders",
    description: "View, filter, and track order fulfillment lifecycle",
    category: "Navigation",
    href: "/office/orders",
    shortcut: "Alt+3",
    keywords: ["orders", "sales orders", "intake", "fulfillment"],
  },
  {
    id: "nav-products",
    title: "Products & SKU Catalog",
    description: "Manage product descriptions, sizes, and price tiers",
    category: "Navigation",
    href: "/office/products",
    keywords: ["products", "sku", "catalog", "hair care", "shampoo", "wax", "keratin"],
  },
  {
    id: "nav-stock",
    title: "Stock & Warehouse Inventory",
    description: "View warehouse inventory counts and lot balances",
    category: "Navigation",
    href: "/office/stock",
    keywords: ["stock", "inventory", "warehouse", "units", "godam"],
  },
  {
    id: "nav-receivables",
    title: "Accounts Receivable",
    description: "Aging debt buckets and outstanding balances",
    category: "Navigation",
    href: "/office/receivables",
    keywords: ["receivables", "debt", "balance", "aging", "overdue", "outstanding"],
  },
  {
    id: "nav-invoices",
    title: "Invoices & Receipts",
    description: "View tax invoices, payments, and generated slips",
    category: "Navigation",
    href: "/office/invoices",
    keywords: ["invoices", "receipts", "billing", "tax invoice", "raseed"],
  },
  {
    id: "nav-team",
    title: "Team & Sales Reps",
    description: "Sales representatives, managers, and assigned territories",
    category: "Navigation",
    href: "/office/team",
    keywords: ["team", "reps", "sales reps", "agents", "staff"],
  },

  // Governance & Owner Powers
  {
    id: "gov-audit",
    title: "Audit Continuity Trail",
    description: "Cryptographic sha256 hash-chained immutable audit events",
    category: "Governance & Settings",
    href: "/office/audit",
    badge: "Owner",
    ownerOnly: true,
    keywords: ["audit", "merkle", "hash", "tamper", "security", "chain", "log"],
  },
  {
    id: "gov-settings",
    title: "System Settings",
    description: "Office configuration, governance policies, and MFA keys",
    category: "Governance & Settings",
    href: "/office/settings",
    badge: "Owner",
    ownerOnly: true,
    keywords: ["settings", "governance", "owner", "config", "mfa"],
  },
  {
    id: "gov-writeoffs",
    title: "Bad Debt Write-offs",
    description: "Dual-key write-off approvals for uncollectible debt",
    category: "Governance & Settings",
    href: "/office/writeoffs",
    badge: "Owner",
    ownerOnly: true,
    keywords: ["writeoff", "write-off", "bad debt", "forgiveness"],
  },
];

/**
 * Filter and score commands based on search query.
 * Case-insensitive, matches title, description, and keywords.
 */
export function filterCommands(commands: readonly CommandItem[], query: string, isOwner = false): CommandItem[] {
  const clean = query.trim().toLowerCase();

  return commands.filter((cmd) => {
    if (cmd.ownerOnly && !isOwner) return false;
    if (!clean) return true;

    // Direct title prefix or substring
    if (cmd.title.toLowerCase().includes(clean)) return true;
    if (cmd.description?.toLowerCase().includes(clean)) return true;
    if (cmd.category.toLowerCase().includes(clean)) return true;
    if (cmd.keywords?.some((k) => k.toLowerCase().includes(clean))) return true;

    return false;
  });
}
