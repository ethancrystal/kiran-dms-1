"use client";
import type { SalonGroupRow, SalonGroupSummary } from "@kiran/shared";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ListState } from "@/components/confirm-action";
import { Notice } from "@/components/notice";
import { mySession, rpc, type Session } from "@/lib/rpc";

function formatPaisa(paisa: number): string {
  return `Rs ${(paisa / 100).toLocaleString("en-PK", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export default function SalonGroupsPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [groups, setGroups] = useState<SalonGroupRow[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<SalonGroupSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create Group Form (Owner only)
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupLimitRs, setNewGroupLimitRs] = useState("");
  const [creating, setCreating] = useState(false);

  // Update Limit Form (Owner only)
  const [editLimitRs, setEditLimitRs] = useState("");
  const [updatingLimit, setUpdatingLimit] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [me, list] = await Promise.all([mySession(), rpc<SalonGroupRow[]>("office_list_salon_groups", {})]);
      setSession(me);
      setGroups(list ?? []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openGroupSummary = async (groupId: string) => {
    setError(null);
    try {
      const summary = await rpc<SalonGroupSummary>("office_get_salon_group_summary", {
        p_group_id: groupId,
      });
      setSelectedGroup(summary);
      setEditLimitRs((summary.master_credit_limit_paisa / 100).toString());
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const limitPaisa = Math.round(Number(newGroupLimitRs || "0") * 100);
      await rpc("owner_create_salon_group", {
        p_name: newGroupName.trim(),
        p_master_credit_limit_paisa: limitPaisa,
      });
      setNotice(`Salon franchise group "${newGroupName.trim()}" created successfully!`);
      setNewGroupName("");
      setNewGroupLimitRs("");
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup) return;
    setUpdatingLimit(true);
    setError(null);
    setNotice(null);
    try {
      const limitPaisa = Math.round(Number(editLimitRs || "0") * 100);
      await rpc("owner_set_salon_group_credit", {
        p_group_id: selectedGroup.group_id,
        p_master_credit_limit_paisa: limitPaisa,
      });
      setNotice(`Master credit limit for "${selectedGroup.name}" updated to ${formatPaisa(limitPaisa)}.`);
      await openGroupSummary(selectedGroup.group_id);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUpdatingLimit(false);
    }
  };

  return (
    <>
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="flex items-center gap-3">
            <Link href="/office/salons" className="text-sm text-slate-500 hover:text-slate-900">
              &larr; Back to Salons
            </Link>
          </div>
          <h1 className="text-2xl font-bold mt-1">Franchise Groups &amp; Master Credit Limits</h1>
          <p className="text-sm text-slate-500">
            Multi-branch master credit limits with transactional advisory locking and delinquency contagion quarantine (Slice
            3.3).
          </p>
        </div>
      </div>

      {notice && <Notice>{notice}</Notice>}
      {error && <div className="callout callout-error my-3">{error}</div>}

      {/* Owner Action: Create New Group */}
      {session?.role === "owner" && (
        <section className="card mb-6" aria-labelledby="create-group-h">
          <h2 id="create-group-h" className="text-lg font-bold mb-2">
            Create Franchise Salon Group
          </h2>
          <form className="inline-form" onSubmit={handleCreateGroup}>
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="group-name" className="sr-only">
                Franchise Group Name
              </label>
              <input
                id="group-name"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="Group Name (e.g. Toni &amp; Guy Karachi)"
                required
                className="w-72"
              />
              <label htmlFor="group-limit" className="sr-only">
                Master Credit Limit (Rs)
              </label>
              <input
                id="group-limit"
                type="number"
                min="0"
                step="1000"
                value={newGroupLimitRs}
                onChange={(e) => setNewGroupLimitRs(e.target.value)}
                placeholder="Master Credit Limit (Rs)"
                className="w-56"
              />
              <button type="submit" className="inline" disabled={creating}>
                {creating ? "Creating Group…" : "Create Group"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Groups Table */}
      <section aria-labelledby="groups-list-h">
        <h2 id="groups-list-h" className="text-lg font-bold mb-3">
          Franchise Groups
        </h2>

        <ListState loading={loading} error={error} empty={groups.length === 0} emptyText="No franchise salon groups found." />

        {!loading && !error && groups.length > 0 && (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Group Name</th>
                  <th>Status</th>
                  <th>Branches</th>
                  <th>Master Credit Limit</th>
                  <th>Total Exposure</th>
                  <th>Available Headroom</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => {
                  const isQuarantined = g.group_status === "quarantined";
                  const isWarning = g.group_status === "contagion_warning";

                  return (
                    <tr key={g.id}>
                      <td className="font-semibold">{g.name}</td>
                      <td>
                        <span
                          className={`badge text-xs px-2 py-0.5 ${
                            isQuarantined
                              ? "bg-rose-100 text-rose-800"
                              : isWarning
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {isQuarantined ? "Quarantined (>45d overdue)" : isWarning ? "Contagion Warning (>30d)" : "Active"}
                        </span>
                      </td>
                      <td>{g.branch_count} salon(s)</td>
                      <td className="mono">{formatPaisa(g.master_credit_limit_paisa)}</td>
                      <td className="mono text-slate-700">{formatPaisa(g.total_exposure_paisa)}</td>
                      <td className="mono font-semibold text-emerald-700">{formatPaisa(g.available_headroom_paisa)}</td>
                      <td>
                        <button type="button" className="inline text-xs px-2.5 py-1" onClick={() => void openGroupSummary(g.id)}>
                          Inspect Branches
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Group Detail Drawer / Modal */}
      {selectedGroup && (
        <section className="card mt-6 border-slate-300 shadow-md" aria-labelledby="selected-group-h">
          <div className="flex items-center justify-between border-b pb-3 mb-4">
            <div>
              <h2 id="selected-group-h" className="text-xl font-bold">
                {selectedGroup.name}
              </h2>
              <p className="text-xs text-slate-500">Franchise Credit Exposure Breakdown &amp; Branch Overview</p>
            </div>
            <button
              type="button"
              className="text-xs text-slate-500 hover:text-slate-800 px-2 py-1"
              onClick={() => setSelectedGroup(null)}
            >
              Close
            </button>
          </div>

          {selectedGroup.is_quarantined && (
            <div className="callout callout-error mb-4">
              <strong>Contagion Quarantine Active:</strong> {selectedGroup.quarantine_reason}
              <p className="text-xs mt-1">
                All new credit and installment orders are blocked across all sister branches until delinquent invoices are
                cleared.
              </p>
            </div>
          )}

          {/* Master Credit Stacked Bar */}
          <div className="mb-6 p-4 bg-slate-50 rounded border border-slate-200">
            <div className="flex justify-between text-sm mb-1">
              <span className="font-semibold">Master Credit Usage</span>
              <span className="mono text-xs">
                {formatPaisa(selectedGroup.total_exposure_paisa)} / {formatPaisa(selectedGroup.master_credit_limit_paisa)}
              </span>
            </div>
            <div className="w-full bg-slate-200 h-3 rounded overflow-hidden flex">
              <div
                className={`h-full ${selectedGroup.is_quarantined ? "bg-rose-500" : "bg-emerald-600"}`}
                style={{
                  width: `${Math.min(
                    100,
                    selectedGroup.master_credit_limit_paisa > 0
                      ? (selectedGroup.total_exposure_paisa / selectedGroup.master_credit_limit_paisa) * 100
                      : 0,
                  )}%`,
                }}
              />
            </div>
            <div className="flex justify-between text-xs text-slate-500 mt-2">
              <span>Available Headroom: {formatPaisa(selectedGroup.available_headroom_paisa)}</span>
              <span>Max Delinquency: {selectedGroup.max_overdue_days} day(s) overdue</span>
            </div>
          </div>

          {/* Owner Limit Update Form */}
          {session?.role === "owner" && (
            <div className="mb-6 p-3 bg-amber-50 rounded border border-amber-200 text-sm">
              <span className="font-semibold block mb-2 text-amber-900">Modify Master Credit Ceiling (Owner Only)</span>
              <form className="inline-form" onSubmit={handleUpdateLimit}>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    value={editLimitRs}
                    onChange={(e) => setEditLimitRs(e.target.value)}
                    placeholder="New Master Limit (Rs)"
                    className="w-48 text-sm"
                  />
                  <button type="submit" className="inline text-xs px-3 py-1.5" disabled={updatingLimit}>
                    {updatingLimit ? "Saving…" : "Update Master Limit"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Sister Branches Table */}
          <h3 className="font-bold text-sm mb-2">Sister Branches in this Group ({selectedGroup.branches.length})</h3>
          {selectedGroup.branches.length === 0 ? (
            <p className="text-xs text-slate-400 italic">No salons currently assigned to this franchise group.</p>
          ) : (
            <table className="data-table text-xs">
              <thead>
                <tr>
                  <th>Salon Name</th>
                  <th>Area</th>
                  <th>Stage</th>
                  <th>Plan Eligibility</th>
                  <th>Individual Limit</th>
                  <th>Current Exposure</th>
                  <th>Oldest Overdue</th>
                </tr>
              </thead>
              <tbody>
                {selectedGroup.branches.map((b) => (
                  <tr key={b.salon_id}>
                    <td className="font-semibold">
                      <Link href={`/office/salons/${b.salon_id}`} className="hover:underline text-slate-900">
                        {b.salon_name}
                      </Link>
                    </td>
                    <td>{b.area ?? "—"}</td>
                    <td>
                      <span className="badge text-2xs">{b.stage}</span>
                    </td>
                    <td>{b.plan_eligibility ?? "CASH"}</td>
                    <td className="mono">{formatPaisa(b.individual_credit_limit_paisa)}</td>
                    <td className="mono font-semibold">{formatPaisa(b.exposure_paisa)}</td>
                    <td className={b.oldest_overdue_days > 0 ? "text-rose-700 font-semibold" : "text-slate-400"}>
                      {b.oldest_overdue_days > 0 ? `${b.oldest_overdue_days}d overdue` : "Clean"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </>
  );
}
