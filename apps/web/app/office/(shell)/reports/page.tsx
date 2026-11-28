"use client";
import { useCallback, useEffect, useState } from "react";
import { Notice } from "@/components/notice";
import { Loading } from "@/components/page-state";
import { rpc } from "@/lib/rpc";

type FunnelStage = {
  stage: string;
  label: string;
  count: number;
};

type PipelineFunnelData = {
  total_salons: number;
  stages: FunnelStage[];
  conversion_rate_pct: number;
};

type ExportPackResponse = {
  export_type: string;
  from_date: string;
  to_date: string;
  row_count: number;
  records: Array<Record<string, string | number | boolean | null>>;
};

export default function ReportsAndAccountantPackPage() {
  const [activeTab, setActiveTab] = useState<"accountant_pack" | "pipeline_funnel">("accountant_pack");
  const [exportType, setExportType] = useState<
    "sales_register" | "receipts_register" | "aged_receivables" | "inventory_valuation"
  >("sales_register");

  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  });
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [exportData, setExportData] = useState<ExportPackResponse | null>(null);
  const [funnelData, setFunnelData] = useState<PipelineFunnelData | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Load Data
  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (activeTab === "accountant_pack") {
        const res = await rpc<ExportPackResponse>("office_accountant_export_pack", {
          p_export_type: exportType,
          p_from: fromDate,
          p_to: toDate,
        });
        setExportData(res);
      } else if (activeTab === "pipeline_funnel") {
        const res = await rpc<PipelineFunnelData>("office_pipeline_funnel");
        setFunnelData(res);
      }
    } catch (err: unknown) {
      setError((err as Error).message || "Failed to load report data");
    } finally {
      setLoading(false);
    }
  }, [activeTab, exportType, fromDate, toDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Export handlers
  const handleDownloadCsv = () => {
    if (!exportData || exportData.records.length === 0) return;
    const headers = Object.keys(exportData.records[0]);
    const csvRows = [
      headers.join(","),
      ...exportData.records.map((row) =>
        headers
          .map((h) => {
            const val = row[h];
            if (val === null || val === undefined) return '""';
            const str = String(val).replace(/"/g, '""');
            return `"${str}"`;
          })
          .join(","),
      ),
    ];
    const csvContent = csvRows.join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `kiran_${exportType}_${fromDate}_to_${toDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setNotice(`Exported ${exportData.row_count} records to CSV!`);
  };

  const handleDownloadJson = () => {
    if (!exportData || exportData.records.length === 0) return;
    const jsonContent = JSON.stringify(exportData, null, 2);
    const blob = new Blob([jsonContent], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `kiran_${exportType}_${fromDate}_to_${toDate}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setNotice(`Exported ${exportData.row_count} records to JSON!`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Reports & Analytics</h1>
          <p className="text-sm text-slate-500">
            Accountant export pack (CSV/JSON) and salon pipeline conversion funnel (RPT-03, RPT-05).
          </p>
        </div>

        {activeTab === "accountant_pack" && exportData && exportData.records.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow hover:bg-emerald-500"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
            >
              Export JSON
            </button>
          </div>
        )}
      </div>

      {notice && <Notice tone="success">{notice}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <nav className="-mb-px flex space-x-6">
          <button
            type="button"
            onClick={() => setActiveTab("accountant_pack")}
            className={`pb-3 text-sm font-medium ${
              activeTab === "accountant_pack"
                ? "border-b-2 border-indigo-600 text-indigo-600"
                : "text-slate-500 hover:border-slate-300 hover:text-slate-700"
            }`}
          >
            Accountant Export Pack (RPT-05)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("pipeline_funnel")}
            className={`pb-3 text-sm font-medium ${
              activeTab === "pipeline_funnel"
                ? "border-b-2 border-indigo-600 text-indigo-600"
                : "text-slate-500 hover:border-slate-300 hover:text-slate-700"
            }`}
          >
            Pipeline Funnel & Conversion (RPT-03)
          </button>
        </nav>
      </div>

      {activeTab === "accountant_pack" ? (
        <div className="space-y-4">
          {/* Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">Register:</span>
              <button
                type="button"
                onClick={() => setExportType("sales_register")}
                className={`rounded-lg px-3 py-1 text-xs font-medium ${
                  exportType === "sales_register"
                    ? "bg-indigo-600 text-white shadow"
                    : "bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                Sales Register
              </button>
              <button
                type="button"
                onClick={() => setExportType("receipts_register")}
                className={`rounded-lg px-3 py-1 text-xs font-medium ${
                  exportType === "receipts_register"
                    ? "bg-indigo-600 text-white shadow"
                    : "bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                Receipts Register
              </button>
              <button
                type="button"
                onClick={() => setExportType("aged_receivables")}
                className={`rounded-lg px-3 py-1 text-xs font-medium ${
                  exportType === "aged_receivables"
                    ? "bg-indigo-600 text-white shadow"
                    : "bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                Aged Receivables
              </button>
              <button
                type="button"
                onClick={() => setExportType("inventory_valuation")}
                className={`rounded-lg px-3 py-1 text-xs font-medium ${
                  exportType === "inventory_valuation"
                    ? "bg-indigo-600 text-white shadow"
                    : "bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                Inventory Valuation
              </button>
            </div>

            {exportType !== "inventory_valuation" && (
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <label htmlFor="fromDate" className="text-xs font-medium text-slate-600">
                    From:
                  </label>
                  <input
                    id="fromDate"
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <label htmlFor="toDate" className="text-xs font-medium text-slate-600">
                    To:
                  </label>
                  <input
                    id="toDate"
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {loading ? (
            <Loading />
          ) : exportData && exportData.records.length > 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Showing {exportData.row_count} records ({exportData.from_date} to {exportData.to_date})
                </span>
              </div>
              <div className="overflow-x-auto max-h-[600px]">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold sticky top-0 z-10">
                    <tr>
                      {Object.keys(exportData.records[0]).map((col) => (
                        <th key={col} className="px-4 py-2.5 whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {exportData.records.map((row, rIdx) => {
                      const rowKey = String(
                        row["Invoice Number"] || row["Receipt Number"] || row["SKU"] || row["Salon Name"] || rIdx,
                      );
                      return (
                        <tr key={rowKey} className="hover:bg-slate-50/80">
                          {Object.keys(exportData.records[0]).map((col) => (
                            <td key={`${col}-${rowKey}`} className="px-4 py-2 whitespace-nowrap text-slate-800">
                              {row[col] === null || row[col] === undefined ? "—" : String(row[col])}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">
              No records found for the selected register and date range.
            </div>
          )}
        </div>
      ) : activeTab === "pipeline_funnel" ? (
        loading ? (
          <Loading />
        ) : funnelData ? (
          <div className="space-y-6">
            {/* Summary Top Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Total Salons in Territory Network
                </div>
                <div className="mt-2 text-3xl font-extrabold text-slate-900">{funnelData.total_salons}</div>
                <div className="mt-1 text-xs text-slate-500">Across all areas and stages</div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Overall Client Conversion Rate
                </div>
                <div className="mt-2 text-3xl font-extrabold text-emerald-600">{funnelData.conversion_rate_pct}%</div>
                <div className="mt-1 text-xs text-slate-500">Proportion of salons converted to active regular or new clients</div>
              </div>
            </div>

            {/* Funnel Stage Visualization */}
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="text-base font-bold text-slate-900">Salon Pipeline Funnel Progression (doc 04 §4)</h3>
              <p className="mt-1 text-xs text-slate-500">Stage breakdown from initial discovery lead to active client status.</p>

              <div className="mt-6 space-y-4">
                {funnelData.stages.map((st) => {
                  const pctOfTotal = funnelData.total_salons > 0 ? Math.round((st.count / funnelData.total_salons) * 100) : 0;
                  return (
                    <div key={st.stage} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-800">{st.label}</span>
                        <span className="font-mono text-slate-600">
                          {st.count} salons ({pctOfTotal}%)
                        </span>
                      </div>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-3 rounded-full transition-all ${
                            st.stage === "active_regular" || st.stage === "active_new"
                              ? "bg-emerald-600"
                              : st.stage === "at_risk"
                                ? "bg-amber-500"
                                : st.stage === "dormant"
                                  ? "bg-rose-500"
                                  : "bg-indigo-600"
                          }`}
                          style={{ width: `${Math.max(pctOfTotal, st.count > 0 ? 3 : 0)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null
      ) : null}
    </div>
  );
}
