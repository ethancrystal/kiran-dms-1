"use client";
import type { DemandReason, DemandSignalRow, DemandSource, LostDemandReport, OwnerStockoutNotification } from "@kiran/shared";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Loading } from "@/components/page-state";
import { rupees } from "@/lib/money";
import { db, mySession, rows, rpc } from "@/lib/rpc";
import { when } from "@/lib/time";

type TerritoryOption = {
  id: string;
  name: string;
};

type ProductGroupOption = {
  id: string;
  name: string;
};

const REASON_LABELS: Record<DemandReason, { title: string; desc: string; badge: string }> = {
  out_of_stock: { title: "Out of Stock", desc: "Warehouse stockout", badge: "badge-warn" },
  not_in_bag: { title: "Not in Bag", desc: "Rep ran out on route", badge: "badge-info" },
  not_in_catalogue: { title: "Not in Catalogue", desc: "Unlisted brand requested", badge: "badge-purple" },
  price: { title: "Price Resistance", desc: "Salon refused listed price", badge: "badge-amber" },
  supply_short: { title: "Supply Shortage", desc: "Supplier shipment delayed", badge: "badge-danger" },
  other: { title: "Other Reason", desc: "Special condition", badge: "badge-neutral" },
};

const SOURCE_LABELS: Record<DemandSource, string> = {
  visit_tap: "In-Visit Rep Tap",
  order_shortfall: "Order Placement Shortfall",
  delivery_shortfall: "Dispatch Delivery Shortfall",
  bag_load_shortfall: "Morning Bag Load Shortfall",
  agent_purchase_shortfall: "Agent Purchase Shortfall",
  catalogue_attempt: "Catalogue Availability Attempt",
};

export default function LostDemandPage() {
  const [report, setReport] = useState<LostDemandReport | null>(null);
  const [signals, setSignals] = useState<DemandSignalRow[]>([]);
  const [territories, setTerritories] = useState<TerritoryOption[]>([]);
  const [productGroups, setProductGroups] = useState<ProductGroupOption[]>([]);

  // Filter states
  const [presetDays, setPresetDays] = useState<number>(28);
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [selectedTerritoryId, setSelectedTerritoryId] = useState<string>("");
  const [selectedProductGroupId, setSelectedProductGroupId] = useState<string>("");
  const [selectedReason, setSelectedReason] = useState<string>("");
  const [selectedSource, setSelectedSource] = useState<string>("");

  const [activeTab, setActiveTab] = useState<"overview" | "top_skus" | "signals" | "territories">("overview");
  const [loading, setLoading] = useState(true);
  const [loadingSignals, setLoadingSignals] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [stockoutUnread, setStockoutUnread] = useState<number | null>(null);
  const [stockoutAlerts, setStockoutAlerts] = useState<OwnerStockoutNotification[]>([]);
  const [alertsError, setAlertsError] = useState<string | null>(null);

  const loadStockoutAlerts = useCallback(async () => {
    try {
      const session = await mySession();
      const owner = session?.role === "owner";
      setIsOwner(owner);
      if (!owner) return;
      const [count, alerts] = await Promise.all([
        rpc<number>("owner_unread_stockout_count"),
        rpc<OwnerStockoutNotification[]>("owner_stockout_notifications", { p_limit: 50 }),
      ]);
      setStockoutUnread(Number(count));
      setStockoutAlerts(alerts ?? []);
      setAlertsError(null);
    } catch (err) {
      setAlertsError((err as Error).message);
    }
  }, []);

  // Initialize dates
  useEffect(() => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - presetDays);
    setFromDate(start.toISOString().split("T")[0]);
    setToDate(end.toISOString().split("T")[0]);
  }, [presetDays]);

  const loadData = useCallback(async () => {
    if (!fromDate || !toDate) return;
    setLoading(true);
    setError(null);
    try {
      const [repData, rawTerritories, rawGroups] = await Promise.all([
        rpc<LostDemandReport>("office_lost_demand_report", {
          p_from: fromDate,
          p_to: toDate,
          p_territory_id: selectedTerritoryId ? selectedTerritoryId : null,
          p_product_group_id: selectedProductGroupId ? selectedProductGroupId : null,
        }),
        rows<TerritoryOption>(db().from("territory").select("id, name").order("name")),
        rows<ProductGroupOption>(db().from("product_group").select("id, name").eq("active", true).order("name")),
      ]);

      setReport(repData);
      setTerritories(rawTerritories ?? []);
      setProductGroups(rawGroups ?? []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, selectedTerritoryId, selectedProductGroupId]);

  const loadSignalsFeed = useCallback(async () => {
    setLoadingSignals(true);
    try {
      const data = await rpc<DemandSignalRow[]>("office_list_demand_signals", {
        p_limit: 100,
        p_offset: 0,
        p_reason: selectedReason ? (selectedReason as DemandReason) : null,
        p_source: selectedSource ? (selectedSource as DemandSource) : null,
      });
      setSignals(data ?? []);
    } catch (err) {
      console.error("Failed to load demand signals feed", err);
    } finally {
      setLoadingSignals(false);
    }
  }, [selectedReason, selectedSource]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    void loadStockoutAlerts();
  }, [loadStockoutAlerts]);

  useEffect(() => {
    if (activeTab === "signals") {
      void loadSignalsFeed();
    }
  }, [activeTab, loadSignalsFeed]);

  const handlePresetChange = (days: number) => {
    setPresetDays(days);
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    setFromDate(start.toISOString().split("T")[0]);
    setToDate(end.toISOString().split("T")[0]);
  };

  return (
    <div className="space-y-6">
      <header className="page-header flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Lost Demand & Shortfall Intelligence</h1>
          <p className="text-sm text-gray-500">
            Unconstrained demand analytics (DEM-01 to DEM-03). Capture missed sales and stockout shortfalls to optimize
            purchasing.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/office/stock/levels" className="btn btn-secondary text-sm">
            Stock Levels
          </Link>
          <Link href="/office/products" className="btn btn-secondary text-sm">
            Catalogue
          </Link>
        </div>
      </header>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-md text-sm" role="alert">
          {error}
        </div>
      )}
      {isOwner && (
        <section className="card space-y-3" aria-labelledby="stockout-alerts-heading">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 id="stockout-alerts-heading">Stockout alerts</h2>
              <p className="muted">
                {stockoutUnread === null ? "Loading…" : `${stockoutUnread} unread in-app alert${stockoutUnread === 1 ? "" : "s"}`}
              </p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => void loadStockoutAlerts()}>
              Refresh alerts
            </button>
          </div>
          {alertsError && (
            <p className="error" role="alert">
              {alertsError}
            </p>
          )}
          {stockoutAlerts.length === 0 && !alertsError && <p className="muted">No stockout alerts recorded.</p>}
          <ul className="plain">
            {stockoutAlerts.map((alert) => (
              <li key={alert.notification_id} className="border-t py-3">
                <p>
                  <strong>
                    {alert.requested_qty} × {alert.sku_code}
                  </strong>{" "}
                  · {alert.brand_label} {alert.product_name}
                  {alert.product_group ? ` · ${alert.product_group}` : ""}
                </p>
                <p className="muted">
                  {alert.channel.replaceAll("_", " ")} · {alert.actor_name}
                  {alert.salon_name ? ` · ${alert.salon_name}` : ""} · {when(alert.created_at)}
                </p>
                {alert.read_at ? (
                  <span className="badge">Read</span>
                ) : (
                  <button
                    type="button"
                    className="inline"
                    onClick={async () => {
                      try {
                        await rpc("owner_mark_stockout_read", { p_notification_id: alert.notification_id });
                        await loadStockoutAlerts();
                      } catch (err) {
                        setAlertsError((err as Error).message);
                      }
                    }}
                  >
                    Mark read
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Filter Toolbar */}
      <section className="card p-4 bg-white border rounded-lg shadow-sm space-y-4" aria-label="Filters">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold uppercase text-gray-500">Preset Range:</span>
          <button
            type="button"
            className={`btn text-xs ${presetDays === 7 ? "btn-primary" : "btn-secondary"}`}
            onClick={() => handlePresetChange(7)}
          >
            Last 7 Days
          </button>
          <button
            type="button"
            className={`btn text-xs ${presetDays === 28 ? "btn-primary" : "btn-secondary"}`}
            onClick={() => handlePresetChange(28)}
          >
            Last 28 Days
          </button>
          <button
            type="button"
            className={`btn text-xs ${presetDays === 90 ? "btn-primary" : "btn-secondary"}`}
            onClick={() => handlePresetChange(90)}
          >
            Last Quarter (90d)
          </button>

          <div className="flex items-center gap-2 ml-auto">
            <label htmlFor="from_date" className="text-xs text-gray-500">
              From:
            </label>
            <input
              id="from_date"
              type="date"
              className="input input-sm text-xs border rounded p-1"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
            <label htmlFor="to_date" className="text-xs text-gray-500">
              To:
            </label>
            <input
              id="to_date"
              type="date"
              className="input input-sm text-xs border rounded p-1"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t">
          <div>
            <label htmlFor="territory_filter" className="block text-xs font-medium text-gray-700 mb-1">
              Territory
            </label>
            <select
              id="territory_filter"
              className="select select-sm w-full border rounded p-1.5 text-xs"
              value={selectedTerritoryId}
              onChange={(e) => setSelectedTerritoryId(e.target.value)}
            >
              <option value="">All Territories</option>
              {territories.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="group_filter" className="block text-xs font-medium text-gray-700 mb-1">
              Product Group
            </label>
            <select
              id="group_filter"
              className="select select-sm w-full border rounded p-1.5 text-xs"
              value={selectedProductGroupId}
              onChange={(e) => setSelectedProductGroupId(e.target.value)}
            >
              <option value="">All Product Groups</option>
              {productGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              className="btn btn-secondary w-full text-xs"
              onClick={() => {
                setSelectedTerritoryId("");
                setSelectedProductGroupId("");
                handlePresetChange(28);
              }}
            >
              Reset Filters
            </button>
          </div>
        </div>
      </section>

      {/* KPI Cards */}
      {loading ? (
        <Loading />
      ) : report ? (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-label="KPI summary">
          <div className="card p-4 bg-white border rounded-lg shadow-sm">
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Total Lost Demand Signals</div>
            <div className="text-2xl font-bold mt-1 text-gray-900">{report.total_signals.toLocaleString()}</div>
            <p className="text-xs text-gray-500 mt-1">Recorded unfulfilled sales instances</p>
          </div>

          <div className="card p-4 bg-white border rounded-lg shadow-sm">
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Total Lost Units</div>
            <div className="text-2xl font-bold mt-1 text-amber-600">{report.total_lost_units.toLocaleString()}</div>
            <p className="text-xs text-gray-500 mt-1">Units requested but unfulfilled</p>
          </div>

          <div className="card p-4 bg-white border rounded-lg shadow-sm">
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Estimated Lost Revenue</div>
            <div className="text-2xl font-bold mt-1 text-rose-600">Rs. {rupees(report.total_estimated_lost_paisa)}</div>
            <p className="text-xs text-gray-500 mt-1">Valued at standard catalogue list prices</p>
          </div>

          <div className="card p-4 bg-white border rounded-lg shadow-sm">
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Avg Lost Value / Signal</div>
            <div className="text-2xl font-bold mt-1 text-indigo-600">
              Rs.{" "}
              {report.total_signals > 0 ? rupees(Math.round(report.total_estimated_lost_paisa / report.total_signals)) : "0.00"}
            </div>
            <p className="text-xs text-gray-500 mt-1">Impact per missed opportunity</p>
          </div>
        </section>
      ) : null}

      {/* View Tabs */}
      <div className="border-b border-gray-200">
        <nav className="flex space-x-6 text-sm font-medium" aria-label="Demand Views">
          <button
            type="button"
            className={`py-3 border-b-2 ${activeTab === "overview" ? "border-indigo-600 text-indigo-600" : "border-transparent text-gray-500 hover:text-gray-700"}`}
            onClick={() => setActiveTab("overview")}
          >
            Overview & Breakdown
          </button>
          <button
            type="button"
            className={`py-3 border-b-2 ${activeTab === "top_skus" ? "border-indigo-600 text-indigo-600" : "border-transparent text-gray-500 hover:text-gray-700"}`}
            onClick={() => setActiveTab("top_skus")}
          >
            Top 10 Missing SKUs ({report?.top_skus?.length ?? 0})
          </button>
          <button
            type="button"
            className={`py-3 border-b-2 ${activeTab === "territories" ? "border-indigo-600 text-indigo-600" : "border-transparent text-gray-500 hover:text-gray-700"}`}
            onClick={() => setActiveTab("territories")}
          >
            Territory Analysis
          </button>
          <button
            type="button"
            className={`py-3 border-b-2 ${activeTab === "signals" ? "border-indigo-600 text-indigo-600" : "border-transparent text-gray-500 hover:text-gray-700"}`}
            onClick={() => setActiveTab("signals")}
          >
            Raw Signals Feed
          </button>
        </nav>
      </div>

      {/* TAB 1: Overview & Breakdown */}
      {activeTab === "overview" && report && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Breakdown By Reason */}
            <div className="card p-5 bg-white border rounded-lg shadow-sm">
              <h3 className="text-base font-semibold text-gray-900 mb-1">Breakdown By Lost Reason</h3>
              <p className="text-xs text-gray-500 mb-4">Why customers could not receive requested products</p>

              {report.by_reason && report.by_reason.length > 0 ? (
                <div className="space-y-3">
                  {report.by_reason.map((r) => {
                    const meta = REASON_LABELS[r.reason] || { title: r.reason, desc: "", badge: "badge-neutral" };
                    const pct = report.total_lost_units > 0 ? Math.round((r.lost_units / report.total_lost_units) * 100) : 0;
                    return (
                      <div key={r.reason} className="p-3 bg-gray-50 rounded border">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-sm text-gray-800">{meta.title}</span>
                          <span className="text-xs font-semibold text-gray-600">
                            {r.lost_units.toLocaleString()} units ({pct}%)
                          </span>
                        </div>
                        <div className="w-full bg-gray-200 rounded-full h-2 mt-2">
                          <div className="bg-amber-500 h-2 rounded-full" style={{ width: `${pct}%` }}></div>
                        </div>
                        <div className="flex justify-between items-center mt-2 text-xs text-gray-500">
                          <span>{r.signal_count} signals</span>
                          <span className="font-medium text-rose-600">Est. Rs. {rupees(r.est_lost_paisa)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-gray-500 italic py-4">No lost demand recorded for the selected period.</p>
              )}
            </div>

            {/* Breakdown By Source */}
            <div className="card p-5 bg-white border rounded-lg shadow-sm">
              <h3 className="text-base font-semibold text-gray-900 mb-1">Breakdown By Signal Source</h3>
              <p className="text-xs text-gray-500 mb-4">Where in the lifecycle the stock shortfall was captured</p>

              {report.by_source && report.by_source.length > 0 ? (
                <div className="space-y-3">
                  {report.by_source.map((s) => {
                    const labelStr = SOURCE_LABELS[s.source] || s.source;
                    const pct = report.total_lost_units > 0 ? Math.round((s.lost_units / report.total_lost_units) * 100) : 0;
                    return (
                      <div key={s.source} className="p-3 bg-gray-50 rounded border">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-sm text-gray-800">{labelStr}</span>
                          <span className="text-xs font-semibold text-gray-600">
                            {s.lost_units.toLocaleString()} units ({pct}%)
                          </span>
                        </div>
                        <div className="w-full bg-gray-200 rounded-full h-2 mt-2">
                          <div className="bg-indigo-500 h-2 rounded-full" style={{ width: `${pct}%` }}></div>
                        </div>
                        <div className="flex justify-between items-center mt-2 text-xs text-gray-500">
                          <span>{s.signal_count} signals</span>
                          <span className="font-medium text-rose-600">Est. Rs. {rupees(s.est_lost_paisa)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-gray-500 italic py-4">No signals recorded.</p>
              )}
            </div>
          </div>

          {/* Weekly Trend Section */}
          <div className="card p-5 bg-white border rounded-lg shadow-sm">
            <h3 className="text-base font-semibold text-gray-900 mb-1">Weekly Demand Trend</h3>
            <p className="text-xs text-gray-500 mb-4">Tracking lost volume week-by-week</p>

            {report.weekly_trend && report.weekly_trend.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200 text-sm">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-2 text-left font-semibold text-gray-600">Week Starting</th>
                      <th className="px-4 py-2 text-right font-semibold text-gray-600">Signals Count</th>
                      <th className="px-4 py-2 text-right font-semibold text-gray-600">Lost Units</th>
                      <th className="px-4 py-2 text-right font-semibold text-gray-600">Est. Lost Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {report.weekly_trend.map((w) => (
                      <tr key={w.week_start} className="hover:bg-gray-50">
                        <td className="px-4 py-2 font-mono text-xs">{w.week_start}</td>
                        <td className="px-4 py-2 text-right">{w.signal_count}</td>
                        <td className="px-4 py-2 text-right font-semibold text-amber-600">{w.lost_units.toLocaleString()}</td>
                        <td className="px-4 py-2 text-right text-rose-600">Rs. {rupees(w.est_lost_paisa)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-gray-500 italic py-2">No weekly trend data available.</p>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Top 10 Missing SKUs */}
      {activeTab === "top_skus" && report && (
        <div className="card p-5 bg-white border rounded-lg shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-gray-900">Priority Restock & Procurement Targets</h3>
              <p className="text-xs text-gray-500">Products with highest unfulfilled demand in the selected window</p>
            </div>
            <Link href="/office/stock/levels" className="btn btn-primary text-xs">
              Go to Safety Stock & Reorder Rules →
            </Link>
          </div>

          {report.top_skus && report.top_skus.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-gray-600">Rank</th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-600">SKU Code</th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-600">Product & Variant</th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-600">Group</th>
                    <th className="px-3 py-2 text-right font-semibold text-gray-600">Signals</th>
                    <th className="px-3 py-2 text-right font-semibold text-gray-600">Lost Units</th>
                    <th className="px-3 py-2 text-right font-semibold text-gray-600">List Price</th>
                    <th className="px-3 py-2 text-right font-semibold text-gray-600">Est. Lost Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {report.top_skus.map((sku, idx) => (
                    <tr key={sku.sku_id} className="hover:bg-gray-50">
                      <td className="px-3 py-2.5 font-bold text-gray-500 text-xs">#{idx + 1}</td>
                      <td className="px-3 py-2.5 font-mono text-xs font-semibold text-indigo-700">{sku.sku_code}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-gray-900">{sku.product_name}</div>
                        {sku.variant && <div className="text-xs text-gray-500">{sku.variant}</div>}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-gray-600">{sku.product_group_name}</td>
                      <td className="px-3 py-2.5 text-right font-medium">{sku.signal_count}</td>
                      <td className="px-3 py-2.5 text-right font-bold text-amber-600">{sku.lost_units.toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-right text-xs">Rs. {rupees(sku.list_price_paisa)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold text-rose-600">Rs. {rupees(sku.est_lost_paisa)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-gray-500 italic py-4">No top missing SKU data recorded.</p>
          )}
        </div>
      )}

      {/* TAB 3: Territory Analysis */}
      {activeTab === "territories" && report && (
        <div className="card p-5 bg-white border rounded-lg shadow-sm space-y-4">
          <div>
            <h3 className="text-base font-semibold text-gray-900">Territory Lost Demand Breakdown</h3>
            <p className="text-xs text-gray-500">Distribution of stock shortages across geographic zones</p>
          </div>

          {report.by_territory && report.by_territory.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-2 text-left font-semibold text-gray-600">Territory</th>
                    <th className="px-4 py-2 text-right font-semibold text-gray-600">Signals Count</th>
                    <th className="px-4 py-2 text-right font-semibold text-gray-600">Lost Units</th>
                    <th className="px-4 py-2 text-right font-semibold text-gray-600">% of Total Units</th>
                    <th className="px-4 py-2 text-right font-semibold text-gray-600">Est. Lost Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {report.by_territory.map((t) => {
                    const pct = report.total_lost_units > 0 ? Math.round((t.lost_units / report.total_lost_units) * 100) : 0;
                    return (
                      <tr key={t.territory_id} className="hover:bg-gray-50">
                        <td className="px-4 py-2.5 font-medium text-gray-900">{t.territory_name}</td>
                        <td className="px-4 py-2.5 text-right">{t.signal_count}</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-amber-600">{t.lost_units.toLocaleString()}</td>
                        <td className="px-4 py-2.5 text-right text-xs text-gray-500">{pct}%</td>
                        <td className="px-4 py-2.5 text-right text-rose-600 font-medium">Rs. {rupees(t.est_lost_paisa)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-gray-500 italic py-4">No territory breakdown available.</p>
          )}
        </div>
      )}

      {/* TAB 4: Raw Demand Signals Feed */}
      {activeTab === "signals" && (
        <div className="card p-5 bg-white border rounded-lg shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-gray-900">Live Demand Signal Audit Feed</h3>
              <p className="text-xs text-gray-500">
                Chronological feed of individual demand signals captured by field reps & systems
              </p>
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Filter by reason"
                className="select select-sm border rounded p-1 text-xs"
                value={selectedReason}
                onChange={(e) => setSelectedReason(e.target.value)}
              >
                <option value="">All Reasons</option>
                {Object.keys(REASON_LABELS).map((k) => (
                  <option key={k} value={k}>
                    {REASON_LABELS[k as DemandReason].title}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by source"
                className="select select-sm border rounded p-1 text-xs"
                value={selectedSource}
                onChange={(e) => setSelectedSource(e.target.value)}
              >
                <option value="">All Sources</option>
                {Object.keys(SOURCE_LABELS).map((k) => (
                  <option key={k} value={k}>
                    {SOURCE_LABELS[k as DemandSource]}
                  </option>
                ))}
              </select>

              <button type="button" className="btn btn-secondary text-xs" onClick={() => void loadSignalsFeed()}>
                Refresh Feed
              </button>
            </div>
          </div>

          {loadingSignals ? (
            <Loading />
          ) : signals && signals.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-gray-600">Captured At</th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-600">Salon / Territory</th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-600">Item Requested</th>
                    <th className="px-3 py-2 text-right font-semibold text-gray-600">Qty</th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-600">Reason</th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-600">Source</th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-600">Captured By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {signals.map((s) => {
                    const rMeta = REASON_LABELS[s.reason] || { title: s.reason };
                    const sLabel = SOURCE_LABELS[s.source] || s.source;
                    return (
                      <tr key={s.id} className="hover:bg-gray-50">
                        <td className="px-3 py-2 font-mono text-xs text-gray-500">
                          {when(s.captured_at_client || s.created_at)}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-gray-900">{s.salon_name || "Route / Bag Issue"}</div>
                          {s.territory_name && <div className="text-xs text-gray-500">{s.territory_name}</div>}
                        </td>
                        <td className="px-3 py-2">
                          {s.sku_code ? (
                            <div>
                              <span className="font-mono text-xs font-semibold text-indigo-700">{s.sku_code}</span>
                              <span className="text-gray-800 ml-1.5">{s.product_name}</span>
                              {s.variant && <span className="text-xs text-gray-500 ml-1">({s.variant})</span>}
                            </div>
                          ) : (
                            <div className="text-purple-700 font-medium text-xs">
                              Group: {s.product_group_name || "Unlisted Brand"}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-bold text-amber-600">{s.qty}</td>
                        <td className="px-3 py-2 text-xs">
                          <span className="inline-block px-2 py-0.5 rounded bg-gray-100 font-medium text-gray-700">
                            {rMeta.title}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-xs text-gray-600">{sLabel}</td>
                        <td className="px-3 py-2 text-xs text-gray-500">{s.captured_by_name}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-gray-500 italic py-4">No demand signals found matching the current filters.</p>
          )}
        </div>
      )}
    </div>
  );
}
