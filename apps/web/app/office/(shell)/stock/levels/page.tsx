"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ListState } from "@/components/confirm-action";
import { Notice } from "@/components/notice";
import { db, rows, rpc } from "@/lib/rpc";
import { label } from "@/lib/salons";
import { when } from "@/lib/time";

type Sku = { id: string; code: string; variant: string | null };
type Available = { sku_id: string; code: string; available: number };
type Low = { sku_id: string; code: string; on_hand: number; reorder_point: number };
type Rule = { sku_id: string; reorder_point: number; safety_stock_units?: number; target_qty?: number; lead_time_days?: number };
type Location = { id: string; kind: string; name: string };
type OnHand = { location_id: string; sku_id: string; on_hand: number };
type CountLine = { sku_id: string; expected: number; counted: number };
type StockCount = {
  id: string;
  location_id: string;
  kind: string;
  counted_by: string;
  lines: CountLine[];
  variance_units: number;
  created_at: string;
};
type Person = { id: string; full_name: string };

type StockHealth = {
  sku_id: string;
  code: string;
  product_name: string;
  brand_label: string;
  group_name: string;
  variant: string | null;
  unit: string;
  warehouse_on_hand: number;
  rep_bags_on_hand: number;
  quarantine_on_hand: number;
  total_on_hand: number;
  open_demand: number;
  available_to_order: number;
  reorder_point: number;
  safety_stock: number;
  target_stock: number;
  lead_time_days: number;
  method: string;
  last_computed_at: string | null;
  weekly_avg: number | null;
  cover_days: number | null;
  health_status: "stockout" | "critical" | "low_stock" | "healthy" | "overstocked";
  suggested_restock_qty: number;
  reasoning: string;
};

const SKU_LIMIT = 200;
const COUNT_LIST = 50;
// app.parse_lines refuses a counted quantity above this.
const MAX_COUNT = 100_000;
const skuText = (s: Sku | undefined) => (s ? `${s.code}${s.variant ? ` ${s.variant}` : ""}` : "Unknown SKU");
const wholeInRange = (text: string, max: number) => {
  const t = text.trim();
  const n = Number(t);
  return t !== "" && Number.isInteger(n) && n >= 0 && n <= max ? n : null;
};

export default function StockLevels() {
  const [skus, setSkus] = useState<Sku[]>([]);
  const [names, setNames] = useState<Map<string, Sku>>(new Map());
  const [_available, setAvailable] = useState<Available[]>([]);
  const [_low, setLow] = useState<Low[]>([]);
  const [_rules, setRules] = useState<Rule[]>([]);
  const [healthList, setHealthList] = useState<StockHealth[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [counts, setCounts] = useState<StockCount[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [recomputing, setRecomputing] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<StockHealth | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [s, a, l, r, h, loc, c, p] = await Promise.all([
        rows<Sku>(db().from("sku").select("id, code, variant").eq("active", true).order("code").limit(SKU_LIMIT)),
        rpc<Available[]>("office_warehouse_availability"),
        rpc<Low[]>("low_stock"),
        rows<Rule>(db().from("reorder_rule").select("sku_id, reorder_point, safety_stock_units, target_qty, lead_time_days")),
        rpc<StockHealth[]>("office_stock_health", { p_history_days: 28 }),
        rows<Location>(
          db()
            .from("stock_location")
            .select("id, kind, name")
            .eq("active", true)
            .in("kind", ["warehouse", "rep_bag"])
            .order("kind")
            .order("name"),
        ),
        rows<StockCount>(
          db()
            .from("stock_count")
            .select("id, location_id, kind, counted_by, lines, variance_units, created_at")
            .order("created_at", { ascending: false })
            .limit(COUNT_LIST),
        ),
        rows<Person>(db().from("user_profile").select("id, full_name")),
      ]);

      const known = new Set(s.map((x) => x.id));
      const missing = [...new Set(c.flatMap((x) => x.lines.map((ln) => ln.sku_id)))].filter((id) => !known.has(id));
      const extra = missing.length ? await rows<Sku>(db().from("sku").select("id, code, variant").in("id", missing)) : [];
      setSkus(s);
      setNames(new Map([...s, ...extra].map((x) => [x.id, x])));
      setAvailable(a ?? []);
      setLow(l ?? []);
      setRules(r ?? []);
      setHealthList(h ?? []);
      setLocations(loc);
      setCounts(c);
      setPeople(p);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const done = async (m: string) => {
    setNotice(m);
    setEditingPolicy(null);
    await load();
  };

  const skuById = (id: string) => names.get(id);
  const locName = (id: string) => locations.find((l) => l.id === id)?.name ?? "Unknown location";
  const personName = (id: string) => people.find((p) => p.id === id)?.full_name ?? "Unknown";

  const handleComputeReorder = async () => {
    setRecomputing(true);
    setError(null);
    try {
      await rpc("office_compute_safety_stock_and_reorder", {
        p_history_days: 28,
        p_lead_time_days: 7,
        p_service_factor: 1.65,
        p_apply: true,
      });
      await done("Statistical safety stock & reorder policies updated from sales velocity and demand signals.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRecomputing(false);
    }
  };

  const stockoutCount = healthList.filter((h) => h.health_status === "stockout").length;
  const criticalCount = healthList.filter((h) => h.health_status === "critical").length;
  const lowCount = healthList.filter((h) => h.health_status === "low_stock").length;
  const healthyCount = healthList.filter((h) => h.health_status === "healthy").length;
  const overstockedCount = healthList.filter((h) => h.health_status === "overstocked").length;

  return (
    <>
      <div className="flex justify-between items-center mb-4">
        <div>
          <h1>Stock levels & Restock Suggestions</h1>
          <p className="muted">
            <Link href="/office/stock">Locations, opening stock, issues and returns are on Stock.</Link>
          </p>
        </div>
        <button type="button" className="button primary" disabled={recomputing || loading} onClick={handleComputeReorder}>
          {recomputing ? "Calculating…" : "⚡ Auto-Calculate Safety Stock & Reorder Rules"}
        </button>
      </div>

      {notice && <Notice>{notice}</Notice>}
      <ListState loading={loading} error={error} empty={false} emptyText="" />

      {!loading && !error && (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6" data-testid="stock-health-summary">
            <div className="card p-3 border-l-4 border-red-500 bg-red-50 dark:bg-red-950/20">
              <div className="text-xs font-semibold text-red-700 dark:text-red-400">Stock Khatam / Out of Stock</div>
              <div className="text-2xl font-bold text-red-900 dark:text-red-200">{stockoutCount}</div>
              <div className="text-xs text-muted">0 units on hand</div>
            </div>
            <div className="card p-3 border-l-4 border-orange-500 bg-orange-50 dark:bg-orange-950/20">
              <div className="text-xs font-semibold text-orange-700 dark:text-orange-400">Khatra / Critical</div>
              <div className="text-2xl font-bold text-orange-900 dark:text-orange-200">{criticalCount}</div>
              <div className="text-xs text-muted">Below safety buffer</div>
            </div>
            <div className="card p-3 border-l-4 border-yellow-500 bg-yellow-50 dark:bg-yellow-950/20">
              <div className="text-xs font-semibold text-yellow-700 dark:text-yellow-400">Thora Maal / Low Stock</div>
              <div className="text-2xl font-bold text-yellow-900 dark:text-yellow-200">{lowCount}</div>
              <div className="text-xs text-muted">Below reorder point</div>
            </div>
            <div className="card p-3 border-l-4 border-green-500 bg-green-50 dark:bg-green-950/20">
              <div className="text-xs font-semibold text-green-700 dark:text-green-400">Baraabar / Healthy</div>
              <div className="text-2xl font-bold text-green-900 dark:text-green-200">{healthyCount}</div>
              <div className="text-xs text-muted">Adequate inventory</div>
            </div>
            <div className="card p-3 border-l-4 border-blue-500 bg-blue-50 dark:bg-blue-950/20">
              <div className="text-xs font-semibold text-blue-700 dark:text-blue-400">Zyada Maal / Overstocked</div>
              <div className="text-2xl font-bold text-blue-900 dark:text-blue-200">{overstockedCount}</div>
              <div className="text-xs text-muted">&gt;90 days cover</div>
            </div>
          </div>

          {/* Policy Adjustment Modal */}
          {editingPolicy && <PolicyModal item={editingPolicy} onClose={() => setEditingPolicy(null)} onDone={done} />}

          {/* Stock Health & Restock Table */}
          <section aria-labelledby="health-h" className="mb-8">
            <div className="flex justify-between items-baseline mb-2">
              <h2 id="health-h">Stock Health & Restock Recommendations ({healthList.length})</h2>
              <span className="text-xs muted">Demand modeled over past 28 days</span>
            </div>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Product & SKU</th>
                    <th>Status</th>
                    <th>Warehouse</th>
                    <th>Rep Bags</th>
                    <th>Available to Order</th>
                    <th>Safety Buffer</th>
                    <th>Reorder Point</th>
                    <th>Cover Days</th>
                    <th>Restock Suggestion</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {healthList.map((item) => (
                    <tr key={item.sku_id} data-testid="stock-health-row">
                      <td data-label="Product & SKU">
                        <div className="font-medium">{item.product_name}</div>
                        <div className="text-xs muted">
                          {item.code} {item.variant ? `(${item.variant})` : ""}
                        </div>
                      </td>
                      <td data-label="Status">
                        <HealthBadge status={item.health_status} />
                      </td>
                      <td data-label="Warehouse" className="text-right font-mono">
                        {item.warehouse_on_hand}
                      </td>
                      <td data-label="Rep Bags" className="text-right font-mono text-muted">
                        {item.rep_bags_on_hand}
                      </td>
                      <td data-label="Available to Order" className="text-right font-mono font-semibold">
                        {item.available_to_order}
                      </td>
                      <td data-label="Safety Buffer" className="text-right font-mono text-muted">
                        {item.safety_stock}
                      </td>
                      <td data-label="Reorder Point" className="text-right font-mono">
                        {item.reorder_point}
                      </td>
                      <td data-label="Cover Days" className="text-right font-mono">
                        {item.cover_days !== null ? `${item.cover_days} d` : "—"}
                      </td>
                      <td data-label="Restock Suggestion">
                        {item.suggested_restock_qty > 0 ? (
                          <div className="text-sm font-semibold text-primary">
                            + {item.suggested_restock_qty} units
                            <div className="text-xs text-muted font-normal">{item.reasoning}</div>
                          </div>
                        ) : (
                          <span className="text-xs text-muted">No restock needed</span>
                        )}
                      </td>
                      <td data-label="Actions">
                        <button type="button" className="button link text-xs" onClick={() => setEditingPolicy(item)}>
                          Edit Policy
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Record Count Section */}
          <section aria-labelledby="count-h" className="mb-8">
            <h2 id="count-h">Record a stock count</h2>
            <p className="muted">Enter what you see. A count never changes stock; the database records the difference.</p>
            <CountForm locations={locations} skus={skus} onDone={done} />
          </section>

          {/* Recent Counts Section */}
          <section aria-labelledby="counts-h">
            <h2 id="counts-h">Counts and variance (newest {COUNT_LIST})</h2>
            {counts.length === 0 ? (
              <p className="muted">No count recorded yet.</p>
            ) : (
              <ul className="plain">
                {counts.map((c) => (
                  <li key={c.id} data-testid="stock-count">
                    <span className="badge">{label(c.kind)}</span> {locName(c.location_id)} · {personName(c.counted_by)} ·{" "}
                    <strong>variance {c.variance_units} units</strong>
                    <br />
                    <span className="muted">
                      {when(c.created_at)}
                      {c.lines.map((l) => ` · ${skuText(skuById(l.sku_id))}: expected ${l.expected}, counted ${l.counted}`)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}

function HealthBadge({ status }: { status: StockHealth["health_status"] }) {
  switch (status) {
    case "stockout":
      return (
        <span className="badge badge-error bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300">
          Stock Khatam / Out of Stock
        </span>
      );
    case "critical":
      return (
        <span className="badge badge-warning bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300">
          Khatra / Critical
        </span>
      );
    case "low_stock":
      return (
        <span className="badge badge-warning bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300">
          Thora Maal / Low Stock
        </span>
      );
    case "overstocked":
      return (
        <span className="badge badge-info bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300">
          Zyada Maal / Overstocked
        </span>
      );
    default:
      return (
        <span className="badge badge-success bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300">
          Baraabar / Healthy
        </span>
      );
  }
}

function PolicyModal({
  item,
  onClose,
  onDone,
}: {
  item: StockHealth;
  onClose: () => void;
  onDone: (m: string) => Promise<void>;
}) {
  const [reorderPoint, setReorderPoint] = useState(String(item.reorder_point));
  const [safetyStock, setSafetyStock] = useState(String(item.safety_stock));
  const [targetStock, setTargetStock] = useState(String(item.target_stock));
  const [leadTime, setLeadTime] = useState(String(item.lead_time_days));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const rPoint = wholeInRange(reorderPoint, 100_000);
    const sStock = wholeInRange(safetyStock, 100_000);
    const tStock = wholeInRange(targetStock, 100_000);
    const lTime = wholeInRange(leadTime, 180);

    if (rPoint === null || sStock === null || tStock === null || lTime === null || lTime < 1) {
      setError("Please provide valid positive numbers for all policy fields (lead time min 1 day).");
      return;
    }
    if (tStock < rPoint) {
      setError("Target stock cannot be less than reorder point.");
      return;
    }

    setBusy(true);
    try {
      await rpc("office_set_sku_safety_policy", {
        p_sku_id: item.sku_id,
        p_reorder_point: rPoint,
        p_safety_stock: sStock,
        p_lead_time_days: lTime,
        p_review_period_days: 7,
        p_target_qty: tStock,
        p_method: "manual",
      });
      await onDone(`Stock policy updated for ${item.code}.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white dark:bg-slate-900 rounded-lg max-w-md w-full p-6 shadow-xl">
        <h3 className="text-lg font-bold mb-1">Stock Policy: {item.product_name}</h3>
        <p className="text-xs text-muted mb-4">
          {item.code} {item.variant ? `(${item.variant})` : ""}
        </p>

        {error && (
          <p className="error mb-4" role="alert">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="policy-reorder-point" className="block text-xs font-medium mb-1">
              Reorder Point (Units)
              <span className="block text-muted text-[11px]">When stock hits this level, purchase alert is triggered</span>
            </label>
            <input
              id="policy-reorder-point"
              type="number"
              min="0"
              className="w-full"
              value={reorderPoint}
              onChange={(e) => setReorderPoint(e.target.value)}
              required
            />
          </div>

          <div>
            <label htmlFor="policy-safety-stock" className="block text-xs font-medium mb-1">
              Safety Stock Buffer (Units)
              <span className="block text-muted text-[11px]">Emergency cushion for supplier delays</span>
            </label>
            <input
              id="policy-safety-stock"
              type="number"
              min="0"
              className="w-full"
              value={safetyStock}
              onChange={(e) => setSafetyStock(e.target.value)}
              required
            />
          </div>

          <div>
            <label htmlFor="policy-target-stock" className="block text-xs font-medium mb-1">
              Target Stock (Units)
              <span className="block text-muted text-[11px]">Maximum desirable stock level</span>
            </label>
            <input
              id="policy-target-stock"
              type="number"
              min="0"
              className="w-full"
              value={targetStock}
              onChange={(e) => setTargetStock(e.target.value)}
              required
            />
          </div>

          <div>
            <label htmlFor="policy-lead-time" className="block text-xs font-medium mb-1">
              Lead Time (Days)
              <span className="block text-muted text-[11px]">Days taken by supplier to deliver goods</span>
            </label>
            <input
              id="policy-lead-time"
              type="number"
              min="1"
              max="180"
              className="w-full"
              value={leadTime}
              onChange={(e) => setLeadTime(e.target.value)}
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t">
            <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button primary" disabled={busy}>
              {busy ? "Saving…" : "Save Policy"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CountForm({ locations, skus, onDone }: { locations: Location[]; skus: Sku[]; onDone: (m: string) => Promise<void> }) {
  const [location, setLocation] = useState("");
  const [kind, setKind] = useState("stock_take");
  const [lineIds, setLineIds] = useState<string[]>([]);
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [extra, setExtra] = useState("");
  const [loadingLines, setLoadingLines] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const latest = useRef(0);
  const chosen = locations.find((l) => l.id === location);
  const kinds = chosen?.kind === "rep_bag" ? ["spot_check", "cycle_count", "stock_take"] : ["cycle_count", "stock_take"];

  const choose = async (id: string) => {
    const mine = ++latest.current;
    setLocation(id);
    setCounted({});
    setLineIds([]);
    setError(null);
    setKind(locations.find((l) => l.id === id)?.kind === "rep_bag" ? "spot_check" : "stock_take");
    if (!id) return;
    setLoadingLines(true);
    try {
      const held = await rpc<OnHand[]>("stock_on_hand", { p_location_id: id });
      if (mine === latest.current) setLineIds((held ?? []).map((h) => h.sku_id));
    } catch (err) {
      if (mine === latest.current) setError((err as Error).message);
    } finally {
      if (mine === latest.current) setLoadingLines(false);
    }
  };

  return (
    <form
      aria-label="Record a stock count"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const lines = lineIds.map((id) => ({ sku_id: id, qty: wholeInRange(counted[id] ?? "", MAX_COUNT) }));
        if (lines.some((l) => l.qty === null)) {
          setError(`Type the whole number you counted for every line, from 0 to ${MAX_COUNT}.`);
          return;
        }
        setBusy(true);
        try {
          const r = await rpc<{ variance_units: number }>("record_count", {
            p_client_id: key,
            p_location_id: location,
            p_kind: kind,
            p_counted: lines,
            p_counted_at_client: new Date().toISOString(),
          });
          setKey(crypto.randomUUID());
          await choose("");
          await onDone(`Count saved: variance ${r.variance_units} units.`);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label htmlFor="count-location">Location counted</label>
      <select id="count-location" value={location} onChange={(e) => void choose(e.target.value)} required>
        <option value="">Choose a location</option>
        {locations.map((l) => (
          <option key={l.id} value={l.id}>
            {label(l.kind)} · {l.name}
          </option>
        ))}
      </select>
      <label htmlFor="count-kind">Kind of count</label>
      <select id="count-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
        {kinds.map((k) => (
          <option key={k} value={k}>
            {label(k)}
          </option>
        ))}
      </select>
      {loadingLines && (
        <p className="muted" aria-busy="true">
          Loading the SKUs held here…
        </p>
      )}
      {location && !loadingLines && lineIds.length === 0 && <p className="muted">The database shows nothing held here.</p>}
      {lineIds.map((id) => {
        const s = skus.find((x) => x.id === id);
        return (
          <div key={id}>
            <label htmlFor={`count-${id}`}>Counted of {skuText(s)}</label>
            <input
              id={`count-${id}`}
              inputMode="numeric"
              value={counted[id] ?? ""}
              onChange={(e) => setCounted((all) => ({ ...all, [id]: e.target.value }))}
            />
          </div>
        );
      })}
      {location && (
        <div className="inline-form">
          <label htmlFor="count-extra">Also found here</label>
          <select id="count-extra" value={extra} onChange={(e) => setExtra(e.target.value)}>
            <option value="">Choose a SKU</option>
            {skus
              .filter((s) => !lineIds.includes(s.id))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {skuText(s)}
                </option>
              ))}
          </select>
          <button
            type="button"
            className="inline link"
            disabled={!extra}
            onClick={() => {
              setLineIds((all) => [...all, extra]);
              setExtra("");
            }}
          >
            Add the SKU
          </button>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="inline" disabled={busy || loadingLines}>
        {busy ? "Saving…" : "Save the count"}
      </button>
    </form>
  );
}
