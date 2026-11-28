"use client";
import { useCallback, useEffect, useState } from "react";
import { Notice } from "@/components/notice";
import { Loading } from "@/components/page-state";
import { rupees } from "@/lib/money";
import { rpc } from "@/lib/rpc";
import { when } from "@/lib/time";

type RepOption = {
  id: string;
  full_name: string;
  phone: string;
  role: string;
};

type ScorecardData = {
  rep_id: string;
  rep_name: string;
  period: "daily" | "weekly" | "monthly";
  start_date: string;
  end_date: string;
  visits_count: number;
  unique_salons_visited: number;
  orders_count: number;
  booked_paisa: number;
  delivered_orders_count: number;
  delivered_paisa: number;
  strike_rate_pct: number;
  collections_count: number;
  collected_paisa: number;
  new_salons_activated: number;
};

type MilestoneItem = {
  code: string;
  title: string;
  completed: boolean;
  completed_at: string | null;
  completed_by: string | null;
  evidence: string | null;
};

type OnboardingProgress = {
  rep_id: string;
  total_milestones: number;
  completed_milestones: number;
  progress_pct: number;
  milestones: MilestoneItem[];
};

type CommissionStatement = {
  id: string;
  statement_no: string;
  rep_id: string;
  rep_name: string;
  period_month: string;
  invoiced_sales_paisa: number;
  base_commission_paisa: number;
  new_salons_activated: number;
  new_salon_bonus_paisa: number;
  total_earned_paisa: number;
  commission_paid_paisa: number;
  net_payable_paisa: number;
  generated_at: string;
};

type LiveVisit = {
  visit_id: string;
  rep_id: string;
  rep_name: string;
  salon_id: string;
  salon_name: string;
  address: string | null;
  lat: number;
  lng: number;
  arrived_at: string;
  outcome: string;
  notes: string | null;
  has_order: boolean;
  order_total_paisa: number;
  has_payment: boolean;
  payment_amount_paisa: number;
};

export default function RepScorecardsAndOnboardingPage() {
  const [reps, setReps] = useState<RepOption[]>([]);
  const [selectedRepId, setSelectedRepId] = useState<string>("");
  const [period, setPeriod] = useState<"daily" | "weekly" | "monthly">("monthly");
  const [tab, setTab] = useState<"scorecard" | "onboarding" | "live_visits" | "commission">("scorecard");

  const [scorecard, setScorecard] = useState<ScorecardData | null>(null);
  const [onboarding, setOnboarding] = useState<OnboardingProgress | null>(null);
  const [commissionStatements, setCommissionStatements] = useState<CommissionStatement[]>([]);
  const [liveVisits, setLiveVisits] = useState<LiveVisit[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Modal for recording milestone
  const [showMilestoneModal, setShowMilestoneModal] = useState(false);
  const [selectedMilestoneCode, setSelectedMilestoneCode] = useState("profile_completed");
  const [milestoneEvidence, setMilestoneEvidence] = useState("");
  const [submittingMilestone, setSubmittingMilestone] = useState(false);

  // Modal for generating commission statement
  const [showCommissionModal, setShowCommissionModal] = useState(false);
  const [commissionMonth, setCommissionMonth] = useState(() => `${new Date().toISOString().slice(0, 7)}-01`);
  const [newSalonBonusPkr, setNewSalonBonusPkr] = useState("5000");
  const [generatingCommission, setGeneratingCommission] = useState(false);

  // Fetch Reps
  useEffect(() => {
    async function loadReps() {
      try {
        const team = await rpc<RepOption[]>("office_commission_reps");
        setReps(team);
        if (team.length > 0 && !selectedRepId) {
          setSelectedRepId(team[0].id);
        }
      } catch (err: unknown) {
        setError((err as Error).message || "Failed to load reps");
      }
    }
    loadReps();
  }, [selectedRepId]);

  // Load active tab data
  const loadData = useCallback(async () => {
    if (!selectedRepId && tab !== "live_visits" && tab !== "commission") return;
    setLoading(true);
    setError(null);
    try {
      if (tab === "scorecard" && selectedRepId) {
        const data = await rpc<ScorecardData>("office_rep_scorecard", {
          p_rep_id: selectedRepId,
          p_period: period,
        });
        setScorecard(data);
      } else if (tab === "onboarding" && selectedRepId) {
        const data = await rpc<OnboardingProgress>("office_rep_onboarding_progress", {
          p_rep_id: selectedRepId,
        });
        setOnboarding(data);
      } else if (tab === "live_visits") {
        const data = await rpc<LiveVisit[]>("office_live_rep_visits_today");
        setLiveVisits(data);
      } else if (tab === "commission") {
        const data = await rpc<CommissionStatement[]>("office_get_commission_statements");
        setCommissionStatements(data);
      }
    } catch (err: unknown) {
      setError((err as Error).message || "Failed to fetch data");
    } finally {
      setLoading(false);
    }
  }, [selectedRepId, period, tab]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRecordMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepId) return;
    setSubmittingMilestone(true);
    setError(null);
    try {
      await rpc("record_rep_onboarding_milestone", {
        p_rep_id: selectedRepId,
        p_milestone_code: selectedMilestoneCode,
        p_evidence: milestoneEvidence || null,
      });
      setNotice(`Recorded onboarding milestone successfully!`);
      setShowMilestoneModal(false);
      setMilestoneEvidence("");
      loadData();
    } catch (err: unknown) {
      setError((err as Error).message || "Failed to record milestone");
    } finally {
      setSubmittingMilestone(false);
    }
  };

  const handleGenerateCommission = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneratingCommission(true);
    setError(null);
    try {
      const bonusPaisa = Math.round(Number(newSalonBonusPkr || 0) * 100);
      const res = await rpc<{ period_month: string; generated_statements_count: number }>(
        "office_generate_commission_statements",
        {
          p_month: commissionMonth,
          p_new_salon_bonus_paisa: bonusPaisa,
        },
      );
      setNotice(`Generated ${res.generated_statements_count} commission statements for ${res.period_month}!`);
      setShowCommissionModal(false);
      loadData();
    } catch (err: unknown) {
      setError((err as Error).message || "Failed to generate commission statements");
    } finally {
      setGeneratingCommission(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Field Sales & Rep Intelligence</h1>
          <p className="text-sm text-slate-500">
            Rep scorecards, onboarding milestones, live field tracking & monthly commission statements (FLD-02, FLD-03, FLD-04,
            FLD-05).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === "onboarding" && (
            <button
              type="button"
              onClick={() => setShowMilestoneModal(true)}
              className="inline-flex items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow hover:bg-emerald-500"
            >
              + Record Milestone
            </button>
          )}

          {tab === "commission" && (
            <button
              type="button"
              onClick={() => setShowCommissionModal(true)}
              className="inline-flex items-center rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow hover:bg-indigo-500"
            >
              Generate Monthly Statements
            </button>
          )}

          <button
            type="button"
            onClick={() => loadData()}
            className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Refresh
          </button>
        </div>
      </div>

      {notice && <Notice tone="success">{notice}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <nav className="-mb-px flex space-x-6">
          <button
            type="button"
            onClick={() => setTab("scorecard")}
            className={`pb-3 text-sm font-medium ${
              tab === "scorecard"
                ? "border-b-2 border-indigo-600 text-indigo-600"
                : "text-slate-500 hover:border-slate-300 hover:text-slate-700"
            }`}
          >
            Rep Scorecard (FLD-02)
          </button>
          <button
            type="button"
            onClick={() => setTab("onboarding")}
            className={`pb-3 text-sm font-medium ${
              tab === "onboarding"
                ? "border-b-2 border-indigo-600 text-indigo-600"
                : "text-slate-500 hover:border-slate-300 hover:text-slate-700"
            }`}
          >
            Onboarding Checklist (FLD-04)
          </button>
          <button
            type="button"
            onClick={() => setTab("live_visits")}
            className={`pb-3 text-sm font-medium ${
              tab === "live_visits"
                ? "border-b-2 border-indigo-600 text-indigo-600"
                : "text-slate-500 hover:border-slate-300 hover:text-slate-700"
            }`}
          >
            Live Visits Today (FLD-05)
          </button>
          <button
            type="button"
            onClick={() => setTab("commission")}
            className={`pb-3 text-sm font-medium ${
              tab === "commission"
                ? "border-b-2 border-indigo-600 text-indigo-600"
                : "text-slate-500 hover:border-slate-300 hover:text-slate-700"
            }`}
          >
            Commission Statements (FLD-03)
          </button>
        </nav>
      </div>

      {/* Rep & Period Controls (for scorecard & onboarding tabs) */}
      {(tab === "scorecard" || tab === "onboarding") && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center gap-3">
            <label htmlFor="repSelect" className="text-xs font-semibold uppercase tracking-wider text-slate-600">
              Select Rep:
            </label>
            <select
              id="repSelect"
              value={selectedRepId}
              onChange={(e) => setSelectedRepId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none"
            >
              {reps.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.full_name} ({r.phone})
                </option>
              ))}
            </select>
          </div>

          {tab === "scorecard" && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">Period:</span>
              {(["daily", "weekly", "monthly"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`rounded-lg px-3 py-1 text-xs font-medium capitalize ${
                    period === p ? "bg-indigo-600 text-white shadow" : "bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <Loading />
      ) : tab === "scorecard" ? (
        scorecard ? (
          <div className="space-y-6">
            {/* KPI Cards Grid */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Visits Completed</div>
                <div className="mt-2 text-3xl font-extrabold text-slate-900">{scorecard.visits_count}</div>
                <div className="mt-1 text-xs text-slate-500">{scorecard.unique_salons_visited} unique salons visited</div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Orders Booked</div>
                <div className="mt-2 text-3xl font-extrabold text-indigo-600">{scorecard.orders_count}</div>
                <div className="mt-1 text-xs text-slate-500">Value: {rupees(Number(scorecard.booked_paisa))}</div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Strike Rate</div>
                <div className="mt-2 text-3xl font-extrabold text-emerald-600">{scorecard.strike_rate_pct}%</div>
                <div className="mt-1 text-xs text-slate-500">Orders / Visits conversion</div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Delivered & Invoiced</div>
                <div className="mt-2 text-3xl font-extrabold text-slate-900">{scorecard.delivered_orders_count}</div>
                <div className="mt-1 text-xs text-slate-500">Delivered: {rupees(Number(scorecard.delivered_paisa))}</div>
              </div>
            </div>

            {/* Additional Metrics Row */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Cash & Collections Recovered</div>
                <div className="mt-2 text-2xl font-bold text-slate-900">{rupees(Number(scorecard.collected_paisa))}</div>
                <div className="mt-1 text-xs text-slate-500">{scorecard.collections_count} payments confirmed</div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">New Salons Activated</div>
                <div className="mt-2 text-2xl font-bold text-emerald-600">{scorecard.new_salons_activated}</div>
                <div className="mt-1 text-xs text-slate-500">First delivered orders placed in this period</div>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">
            No scorecard data available for this selection.
          </div>
        )
      ) : tab === "onboarding" ? (
        onboarding ? (
          <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900">7-Step In-App Onboarding Roadmap (doc 08 §2)</h3>
                  <p className="text-xs text-slate-500">
                    Track field sales representative onboarding milestones from invite to probation completion.
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-extrabold text-indigo-600">{onboarding.progress_pct}%</div>
                  <div className="text-xs text-slate-500">
                    {onboarding.completed_milestones} of {onboarding.total_milestones} completed
                  </div>
                </div>
              </div>

              <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-2.5 rounded-full bg-indigo-600 transition-all"
                  style={{ width: `${onboarding.progress_pct}%` }}
                />
              </div>
            </div>

            <div className="space-y-3">
              {onboarding.milestones.map((m) => (
                <div
                  key={m.code}
                  className={`flex flex-col gap-2 rounded-xl border p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between ${
                    m.completed ? "border-emerald-200 bg-emerald-50/50" : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold ${
                        m.completed ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {m.completed ? "✓" : "○"}
                    </span>
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{m.title}</div>
                      {m.evidence && <div className="mt-1 text-xs text-slate-600 font-mono">Evidence: {m.evidence}</div>}
                    </div>
                  </div>

                  <div className="text-right text-xs text-slate-500 sm:min-w-[180px]">
                    {m.completed ? (
                      <>
                        <span className="font-semibold text-emerald-700">Completed</span>
                        <div>{when(m.completed_at || "")}</div>
                        {m.completed_by && <div className="text-[11px] text-slate-400">By {m.completed_by}</div>}
                      </>
                    ) : (
                      <span className="font-medium text-amber-600">Pending</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null
      ) : tab === "live_visits" ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
              <h3 className="text-sm font-bold text-slate-900">Today&apos;s Field Check-ins & Visits (Live Tracking)</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold">
                  <tr>
                    <th className="px-4 py-2.5">Time</th>
                    <th className="px-4 py-2.5">Sales Rep</th>
                    <th className="px-4 py-2.5">Salon Name & Area</th>
                    <th className="px-4 py-2.5">Outcome</th>
                    <th className="px-4 py-2.5">Order</th>
                    <th className="px-4 py-2.5">Payment</th>
                    <th className="px-4 py-2.5">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {liveVisits.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        No field visits recorded yet today.
                      </td>
                    </tr>
                  ) : (
                    liveVisits.map((v) => (
                      <tr key={v.visit_id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-2.5 font-mono text-slate-600">{when(v.arrived_at)}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{v.rep_name}</td>
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-slate-800">{v.salon_name}</div>
                          {v.address && <div className="text-[11px] text-slate-400 truncate max-w-xs">{v.address}</div>}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 capitalize">
                            {v.outcome.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          {v.has_order ? (
                            <span className="font-semibold text-emerald-600">{rupees(Number(v.order_total_paisa))}</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          {v.has_payment ? (
                            <span className="font-semibold text-indigo-600">{rupees(Number(v.payment_amount_paisa))}</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500 max-w-xs truncate">{v.notes || "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : tab === "commission" ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
              <h3 className="text-sm font-bold text-slate-900">Monthly Commission Statements (Gapless CMS-YY-NNNNNN)</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-semibold">
                  <tr>
                    <th className="px-4 py-2.5">Statement #</th>
                    <th className="px-4 py-2.5">Rep Name</th>
                    <th className="px-4 py-2.5">Month</th>
                    <th className="px-4 py-2.5 text-right">Invoiced Sales</th>
                    <th className="px-4 py-2.5 text-right">Base Comm</th>
                    <th className="px-4 py-2.5 text-right">New Salons Bonus</th>
                    <th className="px-4 py-2.5 text-right">Total Earned</th>
                    <th className="px-4 py-2.5 text-right">Paid</th>
                    <th className="px-4 py-2.5 text-right">Net Payable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white font-mono">
                  {commissionStatements.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-400 font-sans">
                        No monthly commission statements generated yet.
                      </td>
                    </tr>
                  ) : (
                    commissionStatements.map((cs) => (
                      <tr key={cs.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-2.5 font-bold text-indigo-600">{cs.statement_no}</td>
                        <td className="px-4 py-2.5 font-sans font-medium text-slate-900">{cs.rep_name}</td>
                        <td className="px-4 py-2.5 text-slate-600">{cs.period_month}</td>
                        <td className="px-4 py-2.5 text-right text-slate-700">{rupees(Number(cs.invoiced_sales_paisa))}</td>
                        <td className="px-4 py-2.5 text-right text-slate-700">{rupees(Number(cs.base_commission_paisa))}</td>
                        <td className="px-4 py-2.5 text-right text-emerald-600">
                          {rupees(Number(cs.new_salon_bonus_paisa))} ({cs.new_salons_activated} new)
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-slate-900">
                          {rupees(Number(cs.total_earned_paisa))}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-500">{rupees(Number(cs.commission_paid_paisa))}</td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-indigo-600">
                          {rupees(Number(cs.net_payable_paisa))}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* Record Milestone Modal */}
      {showMilestoneModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Record Onboarding Milestone</h3>
            <p className="mt-1 text-xs text-slate-500">Sign off on a training or procedural milestone for this sales rep.</p>

            <form onSubmit={handleRecordMilestone} className="mt-4 space-y-4">
              <div>
                <label htmlFor="milestoneCode" className="block text-xs font-semibold text-slate-700">
                  Milestone Step
                </label>
                <select
                  id="milestoneCode"
                  value={selectedMilestoneCode}
                  onChange={(e) => setSelectedMilestoneCode(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none"
                >
                  <option value="profile_completed">1. Rep Profile & CNIC Verification</option>
                  <option value="device_approved">2. Device Registration & Office Approval</option>
                  <option value="territory_assigned">3. Primary Territory & Route Assignment</option>
                  <option value="training_app_workflow">4. In-App Sales & Cash Training Walkthrough</option>
                  <option value="starter_bag_stock_issued">5. Starter Bag Stock Issuance & Confirmation</option>
                  <option value="first_day_shadowed">6. First Route Day Shadowed by Manager</option>
                  <option value="probation_passed">7. 30-Day Probation & Final Sign-Off</option>
                </select>
              </div>

              <div>
                <label htmlFor="milestoneEvidence" className="block text-xs font-semibold text-slate-700">
                  Evidence / Notes
                </label>
                <textarea
                  id="milestoneEvidence"
                  value={milestoneEvidence}
                  onChange={(e) => setMilestoneEvidence(e.target.value)}
                  placeholder="e.g. Shadowed on Clifton Route, completed 6 salon visits and 2 cash receipts successfully."
                  rows={3}
                  className="mt-1 block w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowMilestoneModal(false)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingMilestone}
                  className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white shadow hover:bg-emerald-500 disabled:opacity-50"
                >
                  {submittingMilestone ? "Recording..." : "Record Milestone"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Generate Commission Statements Modal */}
      {showCommissionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Generate Monthly Commission Statements</h3>
            <p className="mt-1 text-xs text-slate-500">
              Compute earned commissions, new salon bonuses, and net payable for all reps.
            </p>

            <form onSubmit={handleGenerateCommission} className="mt-4 space-y-4">
              <div>
                <label htmlFor="commMonth" className="block text-xs font-semibold text-slate-700">
                  Statement Month
                </label>
                <input
                  id="commMonth"
                  type="date"
                  value={commissionMonth}
                  onChange={(e) => setCommissionMonth(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="bonusPkr" className="block text-xs font-semibold text-slate-700">
                  New Salon Activation Bonus (PKR)
                </label>
                <input
                  id="bonusPkr"
                  type="number"
                  value={newSalonBonusPkr}
                  onChange={(e) => setNewSalonBonusPkr(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-800 shadow-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCommissionModal(false)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={generatingCommission}
                  className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow hover:bg-indigo-500 disabled:opacity-50"
                >
                  {generatingCommission ? "Generating..." : "Generate Statements"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
