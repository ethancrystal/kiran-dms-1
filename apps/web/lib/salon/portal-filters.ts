import { KARACHI } from "../time";

export type SearchableCatalogueItem = {
  sku_id: string;
  brand_label: string;
  product_name: string;
  code: string;
  variant: string;
  in_stock: boolean;
  is_low_stock?: boolean;
};

export type SearchableOrderLine = {
  line_no: number;
  code: string;
  product_name: string;
  variant: string;
  qty: number;
  unit_price_paisa: number;
  line_total_paisa: number;
};

export type SearchableOrder = {
  order_id: string;
  created_at: string;
  status: string;
  plan: string;
  subtotal_paisa: number;
  discount_paisa: number;
  total_paisa: number;
  from_request: boolean;
  lines: SearchableOrderLine[];
  waiting_on: string | null;
};

export type OrderHistoryFilter = {
  query: string;
  fromDate: string;
  toDate: string;
};

const karachiDayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: KARACHI,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Converts an ISO timestamp into a `YYYY-MM-DD` date string in Asia/Karachi timezone. */
export function karachiDateKey(isoTimestamp: string): string | null {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return null;
  return karachiDayFormatter.format(date);
}

function tokenizeQuery(query: string): string[] {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * Filters salon catalogue SKUs by availability tab (`all` vs `low_stock`)
 * and case-insensitive token search against product code or name.
 */
export function filterCatalogueItems<T extends SearchableCatalogueItem>(
  catalogue: readonly T[],
  query: string,
  stockFilter: "all" | "low_stock",
): T[] {
  const tokens = tokenizeQuery(query);
  return catalogue.filter((item) => {
    if (stockFilter === "low_stock" && !(item.in_stock && Boolean(item.is_low_stock))) {
      return false;
    }
    if (tokens.length === 0) return true;
    const haystack = `${item.code} ${item.brand_label} ${item.product_name} ${item.variant}`.toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

function searchableOrderStatusText(status: string): string {
  const clean = status.replace(/_/g, " ");
  if (status === "draft") return "draft in review";
  if (status === "confirmed") return "confirmed in progress";
  if (status === "partially_delivered") return "partially delivered in transit";
  return clean;
}

/**
 * Sorts salon orders newest-first and filters by Karachi date range (inclusive)
 * plus free-text search across order number, status, plan, and line product codes/names.
 */
export function filterOrderHistory<T extends SearchableOrder>(orders: readonly T[], filter: OrderHistoryFilter): T[] {
  const tokens = tokenizeQuery(filter.query);
  const fromDate = filter.fromDate.trim();
  const toDate = filter.toDate.trim();

  if (fromDate && toDate && fromDate > toDate) {
    return [];
  }

  return [...orders]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .filter((order) => {
      if (fromDate || toDate) {
        const key = karachiDateKey(order.created_at);
        if (!key) return false;
        if (fromDate && key < fromDate) return false;
        if (toDate && key > toDate) return false;
      }
      if (tokens.length === 0) return true;

      const linesText = order.lines.map((line) => `${line.code} ${line.product_name} ${line.variant}`).join(" ");
      const haystack = [
        order.order_id,
        `#${order.order_id.slice(0, 8)}`,
        order.order_id.slice(0, 8),
        order.plan.replace(/_/g, " "),
        searchableOrderStatusText(order.status),
        linesText,
      ]
        .join(" ")
        .toLowerCase();

      return tokens.every((token) => haystack.includes(token));
    });
}

/** Computes exact integer paisa totals for filtered order history (excluding cancelled orders). */
export function orderHistorySummary(orders: readonly SearchableOrder[]): { count: number; totalPaisa: number } {
  let totalPaisa = 0;
  for (const order of orders) {
    if (order.status !== "cancelled") {
      totalPaisa += Number(order.total_paisa);
    }
  }
  return { count: orders.length, totalPaisa };
}