"use client";
import { useCallback, useEffect, useState } from "react";
import { Notice } from "@/components/notice";
import { Loading } from "@/components/page-state";
import { rpc } from "@/lib/rpc";
import { when } from "@/lib/time";

type OutboundMessage = {
  id: string;
  salon_id: string | null;
  salon_name: string | null;
  recipient_phone: string;
  channel: string;
  message_type: string;
  template_code: string | null;
  rendered_text: string;
  status: string;
  error_text: string | null;
  sent_at: string | null;
  created_at: string;
  created_by_name: string | null;
};

export default function MessagesManagementPage() {
  const [messages, setMessages] = useState<OutboundMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [channelFilter, setChannelFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  // Selected message for preview modal
  const [selectedMessage, setSelectedMessage] = useState<OutboundMessage | null>(null);

  // Modal controls
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [reminderDaysAhead, setReminderDaysAhead] = useState(3);
  const [dispatchingReminders, setDispatchingReminders] = useState(false);

  const [showNudgeModal, setShowNudgeModal] = useState(false);
  const [dispatchingNudges, setDispatchingNudges] = useState(false);

  const [showCustomMsgModal, setShowCustomMsgModal] = useState(false);
  const [customPhone, setCustomPhone] = useState("");
  const [customChannel, setCustomChannel] = useState<"whatsapp" | "sms">("whatsapp");
  const [customType, setCustomType] = useState<string>("custom");
  const [customText, setCustomText] = useState("");
  const [sendingCustom, setSendingCustom] = useState(false);

  const loadMessages = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await rpc("office_list_recent_messages", {
        p_limit: 100,
        p_channel: channelFilter === "all" ? null : channelFilter,
        p_status: statusFilter === "all" ? null : statusFilter,
        p_message_type: typeFilter === "all" ? null : typeFilter,
      });
      setMessages((res as OutboundMessage[]) ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load outbound message stream");
    } finally {
      setLoading(false);
    }
  }, [channelFilter, statusFilter, typeFilter]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  const handleDispatchReminders = async () => {
    setDispatchingReminders(true);
    setError(null);
    try {
      const res = (await rpc("office_dispatch_installment_reminders", {
        p_days_ahead: reminderDaysAhead,
        p_limit: 50,
      })) as { dispatched_count: number };
      setNotice(`Successfully queued ${res.dispatched_count} installment reminder(s) via WhatsApp.`);
      setShowReminderModal(false);
      await loadMessages();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to dispatch reminders");
    } finally {
      setDispatchingReminders(false);
    }
  };

  const handleDispatchNudges = async () => {
    setDispatchingNudges(true);
    setError(null);
    try {
      const res = (await rpc("office_dispatch_reorder_nudges", {
        p_limit: 50,
      })) as { dispatched_count: number };
      setNotice(`Successfully queued ${res.dispatched_count} reorder nudge(s) for active salons.`);
      setShowNudgeModal(false);
      await loadMessages();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to dispatch reorder nudges");
    } finally {
      setDispatchingNudges(false);
    }
  };

  const handleSendCustomMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customPhone.trim() || !customText.trim()) {
      setError("Recipient phone number and message body are required.");
      return;
    }
    setSendingCustom(true);
    setError(null);
    try {
      await rpc("office_queue_outbound_message", {
        p_salon_id: null,
        p_recipient_phone: customPhone.trim(),
        p_channel: customChannel,
        p_message_type: customType,
        p_rendered_text: customText.trim(),
        p_template_code: "CUSTOM_MANUAL_V1",
        p_payload: {},
      });
      setNotice(`Queued ${customChannel.toUpperCase()} message to ${customPhone.trim()}`);
      setShowCustomMsgModal(false);
      setCustomPhone("");
      setCustomText("");
      await loadMessages();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to queue custom message");
    } finally {
      setSendingCustom(false);
    }
  };

  const whatsappCount = messages.filter((m) => m.channel === "whatsapp").length;
  const smsCount = messages.filter((m) => m.channel === "sms").length;
  const queuedCount = messages.filter((m) => m.status === "queued").length;

  return (
    <div className="space-y-6 p-6">
      {/* Header and Quick Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">WhatsApp & Message Center</h1>
          <p className="text-sm text-slate-500">
            Outbound receipts (MSG-01), installment reminders (MSG-02), and reorder nudges with append-only audit logging.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowReminderModal(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
          >
            <span>📱</span> Dispatch Reminders
          </button>
          <button
            type="button"
            onClick={() => setShowNudgeModal(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            <span>🔄</span> Dispatch Reorder Nudges
          </button>
          <button
            type="button"
            onClick={() => setShowCustomMsgModal(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800"
          >
            <span>✉️</span> Queue Message
          </button>
        </div>
      </div>

      {notice && <Notice tone="success">{notice}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}

      {/* Overview Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Total Stream (Recent)</div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{messages.length}</div>
          <div className="mt-1 text-xs text-slate-500">Latest logged communications</div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-800">WhatsApp Messages</div>
          <div className="mt-2 text-2xl font-bold text-emerald-900">{whatsappCount}</div>
          <div className="mt-1 text-xs text-emerald-700">Primary opted-in channel</div>
        </div>
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-5 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-blue-800">SMS Fallbacks</div>
          <div className="mt-2 text-2xl font-bold text-blue-900">{smsCount}</div>
          <div className="mt-1 text-xs text-blue-700">Opted-out or non-WhatsApp</div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-5 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-amber-800">Queued for Dispatch</div>
          <div className="mt-2 text-2xl font-bold text-amber-900">{queuedCount}</div>
          <div className="mt-1 text-xs text-amber-700">Pending worker transmission</div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2">
          <label htmlFor="channelFilter" className="text-xs font-semibold text-slate-700">
            Channel:
          </label>
          <select
            id="channelFilter"
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Channels</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="sms">SMS</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="typeFilter" className="text-xs font-semibold text-slate-700">
            Type:
          </label>
          <select
            id="typeFilter"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Types</option>
            <option value="payment_receipt">Payment Receipts (MSG-01)</option>
            <option value="installment_reminder">Installment Reminders (MSG-02)</option>
            <option value="reorder_nudge">Reorder Nudges (MSG-02)</option>
            <option value="statement_notice">Statement Notices</option>
            <option value="custom">Custom / Manual</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="statusFilter" className="text-xs font-semibold text-slate-700">
            Status:
          </label>
          <select
            id="statusFilter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="queued">Queued</option>
            <option value="sent">Sent</option>
            <option value="delivered">Delivered</option>
            <option value="failed">Failed</option>
          </select>
        </div>

        <button
          type="button"
          onClick={loadMessages}
          className="ml-auto rounded-md bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200"
        >
          Refresh Stream
        </button>
      </div>

      {/* Messages Stream Table */}
      {loading ? (
        <Loading />
      ) : messages.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center text-slate-500">
          No outbound messages match the selected filters.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Recipient & Salon</th>
                  <th className="px-4 py-3">Channel</th>
                  <th className="px-4 py-3">Message Type</th>
                  <th className="px-4 py-3">Text Preview</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Queued At</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {messages.map((msg) => (
                  <tr key={msg.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{msg.recipient_phone}</div>
                      <div className="text-[11px] text-slate-500">{msg.salon_name || "General / Direct"}</div>
                    </td>
                    <td className="px-4 py-3">
                      {msg.channel === "whatsapp" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                          <span>🟢</span> WhatsApp
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-800">
                          <span>💬</span> SMS
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-800">
                        {msg.message_type.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-xs truncate font-mono text-[11px] text-slate-600">{msg.rendered_text}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          msg.status === "delivered"
                            ? "bg-emerald-100 text-emerald-800"
                            : msg.status === "sent"
                              ? "bg-blue-100 text-blue-800"
                              : msg.status === "failed"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {msg.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{when(msg.created_at)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedMessage(msg)}
                        className="rounded bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
                      >
                        View Full
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Message Preview Modal */}
      {selectedMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Message Detail — {selectedMessage.channel.toUpperCase()}</h3>
              <button type="button" onClick={() => setSelectedMessage(null)} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs text-slate-700">
              <div className="flex justify-between">
                <span className="font-semibold text-slate-500">Recipient Phone:</span>
                <span className="font-mono font-medium text-slate-900">{selectedMessage.recipient_phone}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-500">Salon Name:</span>
                <span>{selectedMessage.salon_name || "N/A"}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-500">Template Code:</span>
                <span className="font-mono">{selectedMessage.template_code || "N/A"}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-500">Queued By:</span>
                <span>{selectedMessage.created_by_name || "System Automated"}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-500">Timestamp:</span>
                <span>{when(selectedMessage.created_at)}</span>
              </div>

              <div className="mt-3">
                <div className="font-semibold text-slate-800">Rendered Outbound Text (Urdu / English):</div>
                <div className="mt-1.5 whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800">
                  {selectedMessage.rendered_text}
                </div>
              </div>
            </div>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedMessage(null)}
                className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reminder Dispatch Modal */}
      {showReminderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Dispatch Pre-Due Installment Reminders</h3>
            <p className="mt-1 text-xs text-slate-500">
              Scans all active salons for unpaid installments maturing within the cutoff window and generates tailored WhatsApp
              reminders.
            </p>
            <div className="mt-4">
              <label htmlFor="reminderDays" className="block text-xs font-semibold text-slate-700">
                Days Ahead Window:
              </label>
              <input
                id="reminderDays"
                type="number"
                min={1}
                max={14}
                value={reminderDaysAhead}
                onChange={(e) => setReminderDaysAhead(Math.max(1, Number.parseInt(e.target.value, 10) || 1))}
                className="mt-1.5 w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReminderModal(false)}
                className="rounded-lg bg-slate-100 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={dispatchingReminders}
                onClick={handleDispatchReminders}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {dispatchingReminders ? "Queueing..." : "Dispatch Reminders"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reorder Nudges Modal */}
      {showNudgeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Dispatch 14-Day Reorder Nudges</h3>
            <p className="mt-1 text-xs text-slate-500">
              Scans active and repeat-order salons whose last order was placed &gt; 14 days ago and generates product restock
              alerts.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNudgeModal(false)}
                className="rounded-lg bg-slate-100 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={dispatchingNudges}
                onClick={handleDispatchNudges}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {dispatchingNudges ? "Queueing..." : "Dispatch Nudges"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Outbound Message Modal */}
      {showCustomMsgModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleSendCustomMessage} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Queue Custom Outbound Message</h3>
            <p className="mt-1 text-xs text-slate-500">
              Queue a custom WhatsApp or SMS notice to an owner or salon contact with immutable audit logging.
            </p>

            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label htmlFor="customPhone" className="block font-semibold text-slate-700">
                  Recipient Phone (E.164 / +92...):
                </label>
                <input
                  id="customPhone"
                  type="text"
                  placeholder="+923001234567"
                  value={customPhone}
                  onChange={(e) => setCustomPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="customChannel" className="block font-semibold text-slate-700">
                    Channel:
                  </label>
                  <select
                    id="customChannel"
                    value={customChannel}
                    onChange={(e) => setCustomChannel(e.target.value as "whatsapp" | "sms")}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-xs text-slate-800"
                  >
                    <option value="whatsapp">WhatsApp</option>
                    <option value="sms">SMS</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="customType" className="block font-semibold text-slate-700">
                    Message Type:
                  </label>
                  <select
                    id="customType"
                    value={customType}
                    onChange={(e) => setCustomType(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-xs text-slate-800"
                  >
                    <option value="custom">Custom Notice</option>
                    <option value="statement_notice">Statement Notice</option>
                    <option value="system_alert">System Alert</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="customText" className="block font-semibold text-slate-700">
                  Message Content (Urdu / English):
                </label>
                <textarea
                  id="customText"
                  rows={4}
                  placeholder="Kiran Company notice..."
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                  required
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCustomMsgModal(false)}
                className="rounded-lg bg-slate-100 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingCustom}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {sendingCustom ? "Queueing..." : "Queue Outbound"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}