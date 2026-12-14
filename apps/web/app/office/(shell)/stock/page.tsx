"use client";
import type { InventoryOrderChannel, InventorySalesReportRow } from "@kiran/shared";
import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { ConfirmAction, ListState } from "@/components/confirm-action";
import { Notice } from "@/components/notice";
import type { Approval } from "@/lib/approvals";
import { rupees, toPaisa } from "@/lib/money";
import { db, rows, rpc } from "@/lib/rpc";
import { label } from "@/lib/salons";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { when } from "@/lib/time";

type Location = {
  id: string;
  kind: string;
  name: string;
  owner_user_id: string | null;
  bag_value_limit_paisa: number | null;
  active: boolean;
};
type Person = { id: string; full_name: string; role: string; status: string };
type Sku = { id: string; code: string; variant: string | null; active: boolean; list_price_paisa: number | null };
type OnHand = { location_id: string; sku_id: string; on_hand: number };
type Issue = {
  id: string;
  direction: string;
  warehouse_id: string;
  bag_id: string;
  lines: Array<{ sku_id: string; qty: number }>;
  counted_lines: Array<{ sku_id: string; qty: number }> | null;
  status: string;
  decision_note: string | null;
  created_at: string;
};
type IssueLine = { sku: string; qty: string };
type ReceiptLine = { sku: string; qty: string };
type ReceiptResult = {
  replay: boolean;
  conflict?: boolean;
  lines?: number;
  units?: number;
  client_id?: string;
};
type ReceiptRecord = {
  receipt_id: string;
  source_alias: string;
  received_on: string;
  warehouse_id: string;
  sku_id: string;
  qty: number;
  actor_id: string;
  operational_note: string | null;
  recorded_at: string;
};
// One app.office_restock_suggestions row per candidate SKU; every column is the database's.
type RestockRow = {
  sku_id: string;
  code: string;
  on_hand: number;
  weekly_avg: number | string;
  open_demand: number;
  reorder_point: number;
  suggested_qty: number;
  reasoning: string;
};

// The database's own minimums: app.office_cancel_stock_issue and app.request_approval reasons are at
// least 3 characters (app.assert_reason and the approval form's shared minimum).
const REASON_MIN = 3;
const ISSUE_LIST = 50;
const MAX_ISSUE_LINES = 10;
// UI entry cap for receipt lines, as on the issue form; the database sets no line-count limit.
const MAX_RECEIPT_LINES = MAX_ISSUE_LINES;
// app.parse_lines refuses a receipt quantity above 100000 units.
const MAX_RECEIPT_UNITS = 100_000;
// app.office_post_adjustment refuses an adjustment above 100000 units.
const MAX_ADJUSTMENT_UNITS = 100_000;
// app.owner_adjust_stock asks for a reason of 5 to 300 characters (D-45).
const OWNER_REASON_MIN = 5;

/** One client id per form, kept until the database accepts the write, so a retry replays it (H-08). */
function useKey() {
  const [key, setKey] = useState(() => crypto.randomUUID());
  return { key, renew: () => setKey(crypto.randomUUID()) };
}

// Stock (owner or manager at AAL2; INV-02, INV-03, CTL-05, A-08). Locations, stock on hand
// (app.stock_on_hand), opening stock in a warehouse through an approved adjustment (app.request_approval,
// decided by another office user on Approvals, posted with app.office_post_adjustment), goods received into
// a warehouse as a receipt batch (app.office_receive_stock; one single-use batch id, a replayed batch is
// reported and changes nothing), and stock issues
// to a rep's bag (app.office_propose_stock_issue; nothing moves until the rep confirms the same count on
// its phone, app.rep_confirm_stock_issue; app.office_cancel_stock_issue cancels a pending or disputed
// one). A rep bag and its value limit are the owner's (A-08): the form shows only for the owner and the
// database refuses anyone else. Stock is never calculated here: every figure is the database's.
export default function Stock() {
  const [locations, setLocations] = useState<Location[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [skus, setSkus] = useState<Sku[]>([]);
  const [onHand, setOnHand] = useState<OnHand[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [adjustments, setAdjustments] = useState<Approval[]>([]);
  const [myRole, setMyRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [l, p, s, h, i, a, receiptRows, user] = await Promise.all([
        rows<Location>(
          db()
            .from("stock_location")
            .select("id, kind, name, owner_user_id, bag_value_limit_paisa, active")
            .order("kind")
            .order("name"),
        ),
        rows<Person>(db().from("user_profile").select("id, full_name, role, status").order("full_name")),
        rows<Sku>(db().from("sku").select("id, code, variant, active, list_price_paisa").order("code")),
        rpc<OnHand[]>("stock_on_hand", { p_location_id: null }),
        rows<Issue>(
          db()
            .from("stock_issue")
            .select("id, direction, warehouse_id, bag_id, lines, counted_lines, status, decision_note, created_at")
            .order("created_at", { ascending: false })
            .limit(ISSUE_LIST),
        ),
        rpc<Approval[]>("office_pending_approvals"),
        rpc<ReceiptRecord[]>("office_stock_receipt_report", { p_source_alias: null }),
        supabaseBrowser().auth.getUser(),
      ]);
      setLocations(l);
      setPeople(p);
      setSkus(s);
      setOnHand(h ?? []);
      setIssues(i);
      setReceipts(receiptRows ?? []);
      setAdjustments((a ?? []).filter((x) => x.kind === "adjustment" && x.location_kind !== "pending_delivery"));
      const me = user.data.user?.id;
      setMyRole(p.find((x) => x.id === me)?.role ?? null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const done = async (message: string) => {
    setNotice(message);
    await load();
  };
  const locName = (id: string) => locations.find((l) => l.id === id)?.name ?? "Unknown location";
  const personName = (id: string | null) => (id ? (people.find((p) => p.id === id)?.full_name ?? "Unknown") : "");
  const skuName = (id: string) => {
    const s = skus.find((x) => x.id === id);
    return s ? `${s.code}${s.variant ? ` ${s.variant}` : ""}` : "Unknown SKU";
  };
  // Only an active, priced SKU can be asked for or issued; a return names whatever the bag holds.
  const issuable = skus.filter((s) => s.active && s.list_price_paisa !== null);
  const warehouses = locations.filter((l) => l.kind === "warehouse" && l.active);
  const bags = locations.filter((l) => l.kind === "rep_bag" && l.active);
  const repsWithoutBag = people.filter(
    (p) => p.role === "rep" && p.status === "active" && !locations.some((l) => l.kind === "rep_bag" && l.owner_user_id === p.id),
  );
  const linesText = (ls: Array<{ sku_id: string; qty: number }> | null) =>
    (ls ?? []).map((x) => `${x.qty} × ${skuName(x.sku_id)}`).join(", ");

  return (
    <>
      <h1>Stock</h1>
      <p className="muted">
        Stock moves only through the database: opening stock by an approved adjustment, goods received into a warehouse as a
        receipt batch, and stock to a rep&apos;s bag only when the rep confirms the same count.
      </p>
      <p>
        <Link href="/office/stock/levels">Availability, low stock, reorder points and counts</Link>
      </p>
      {notice && <Notice>{notice}</Notice>}
      <ListState loading={loading} error={error} empty={false} emptyText="" />

      {!loading && (
        <>
          <section aria-labelledby="locations-h">
            <h2 id="locations-h">Locations ({locations.length})</h2>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Kind</th>
                  <th>Name</th>
                  <th>Rep</th>
                  <th>Bag value limit</th>
                  <th>Active</th>
                </tr>
              </thead>
              <tbody>
                {locations.map((l) => (
                  <tr key={l.id} data-testid="stock-location">
                    <td data-label="Kind">{label(l.kind)}</td>
                    <td data-label="Name">{l.name}</td>
                    <td data-label="Rep">{personName(l.owner_user_id)}</td>
                    <td data-label="Bag value limit">
                      {l.bag_value_limit_paisa === null ? "" : rupees(Number(l.bag_value_limit_paisa))}
                      {myRole === "owner" && l.kind === "rep_bag" && <BagLimit bag={l} onDone={done} />}
                    </td>
                    <td data-label="Active">{l.active ? "yes" : "no"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <AddWarehouse onDone={done} />
            {myRole === "owner" && <AddBag reps={repsWithoutBag} onDone={done} />}
          </section>

          <section aria-labelledby="onhand-h">
            <h2 id="onhand-h">Stock on hand</h2>
            {onHand.length === 0 ? (
              <p className="muted">No stock anywhere yet.</p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Location</th>
                    <th>SKU</th>
                    <th>On hand</th>
                  </tr>
                </thead>
                <tbody>
                  {onHand.map((h) => (
                    <tr key={`${h.location_id}:${h.sku_id}`} data-testid="on-hand">
                      <td data-label="Location">{locName(h.location_id)}</td>
                      <td data-label="SKU">{skuName(h.sku_id)}</td>
                      <td data-label="On hand">{h.on_hand}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section aria-labelledby="opening-h">
            <h2 id="opening-h">Opening stock in a warehouse</h2>
            {myRole === "owner" ? (
              <p className="muted">
                Your own opening stock goes in at once, with your reason on the record. A manager&apos;s request still waits for
                your approval on Approvals.
              </p>
            ) : (
              <p className="muted">
                A manager asks for an adjustment; the owner approves it on Approvals (nobody approves their own request), then it
                is posted here. A refused request is listed on Approvals with the owner&apos;s reason.
              </p>
            )}
            <OpeningStock warehouses={warehouses} skus={issuable} owner={myRole === "owner"} onDone={done} />
            {adjustments.length > 0 && (
              <ul className="plain">
                {adjustments.map((a) => (
                  <li key={a.request_id} data-testid="adjustment">
                    {a.location_name} · {a.sku_code} · {Number(a.qty_delta) > 0 ? `+${a.qty_delta}` : a.qty_delta} units ·{" "}
                    {a.status === "approved" ? "approved" : "waiting for approval"} · asked by {a.maker_name}
                    {a.status === "approved" && <PostAdjustment approval={a} onDone={done} />}
                    {a.status === "pending" && a.made_by_me && (
                      <div className="row">
                        <ConfirmAction
                          label="Withdraw"
                          confirmLabel="Withdraw request"
                          reasonLabel="Why it is withdrawn"
                          reasonMinLength={REASON_MIN}
                          danger
                          onConfirm={async (reason) => {
                            await rpc("cancel_approval", { p_request_id: a.request_id, p_reason: reason });
                            await done("Request withdrawn; nothing moved.");
                          }}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="goodsin-h">
            <h2 id="goodsin-h">Goods in - warehouse receipt</h2>
            <p className="muted">
              Record actual whole units received into a warehouse. Use an anonymous source alias only; do not enter supplier
              identities, contact details, costs, invoices or terms. The batch ID is single-use and receipt history is limited to
              the Owner and Manager.
            </p>
            {/* Receiving needs no price, so every active SKU is offered; the database refuses an unknown one. */}
            <GoodsInForm warehouses={warehouses} skus={skus.filter((s) => s.active)} onDone={done} />
            <h3>Recent anonymous receipts</h3>
            {receipts.length === 0 ? (
              <p className="muted">No anonymous receipt records yet.</p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Receipt / batch ID</th>
                    <th>Source alias</th>
                    <th>Received</th>
                    <th>Warehouse</th>
                    <th>SKU</th>
                    <th>Units</th>
                    <th>Recorded by</th>
                    <th>Operational note</th>
                  </tr>
                </thead>
                <tbody>
                  {receipts.map((r) => (
                    <tr key={`${r.receipt_id}:${r.sku_id}`}>
                      <td data-label="Receipt / batch ID">{r.receipt_id}</td>
                      <td data-label="Source alias">{r.source_alias}</td>
                      <td data-label="Received">{r.received_on}</td>
                      <td data-label="Warehouse">{locName(r.warehouse_id)}</td>
                      <td data-label="SKU">{skuName(r.sku_id)}</td>
                      <td data-label="Units">{r.qty}</td>
                      <td data-label="Recorded by">{personName(r.actor_id)}</td>
                      <td data-label="Operational note">{r.operational_note?.replaceAll("_", " ") ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section aria-labelledby="issue-h">
            <h2 id="issue-h">Issue stock to a rep&apos;s bag</h2>
            <IssueForm warehouses={warehouses} bags={bags} skus={issuable} personName={personName} onDone={done} />
          </section>

          <section aria-labelledby="return-h">
            <h2 id="return-h">Take stock back from a rep&apos;s bag</h2>
            <p className="muted">The rep counts what it hands back. Nothing moves until the rep confirms the same count.</p>
            <ReturnForm
              warehouses={warehouses}
              bags={bags}
              onHand={onHand}
              skuName={skuName}
              personName={personName}
              onDone={done}
            />
          </section>

          <section aria-labelledby="issues-h">
            <h2 id="issues-h">Stock issues (newest {ISSUE_LIST})</h2>
            {issues.length === 0 ? (
              <p className="muted">No stock issue yet.</p>
            ) : (
              <ul className="plain">
                {issues.map((i) => (
                  <li key={i.id} data-testid="stock-issue">
                    <span className="badge">{label(i.status)}</span>{" "}
                    {i.direction === "to_rep" ? (
                      <>
                        {locName(i.warehouse_id)} to {locName(i.bag_id)}
                      </>
                    ) : (
                      <>
                        Return from {locName(i.bag_id)} to {locName(i.warehouse_id)}
                      </>
                    )}
                    : {linesText(i.lines)}
                    {i.status === "disputed" && <> · the rep counted {linesText(i.counted_lines) || "nothing"}</>}
                    <br />
                    <span className="muted">
                      {when(i.created_at)}
                      {i.decision_note && ` · ${i.decision_note}`}
                    </span>
                    {(i.status === "pending" || i.status === "disputed") && (
                      <div className="row">
                        <ConfirmAction
                          label="Cancel issue"
                          confirmLabel="Cancel this stock issue"
                          reasonLabel="Why the issue is cancelled"
                          reasonMinLength={REASON_MIN}
                          danger
                          onConfirm={async (reason) => {
                            await rpc("office_cancel_stock_issue", { p_issue_id: i.id, p_reason: reason });
                            await done("Stock issue cancelled; nothing moved.");
                          }}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <RestockSuggestions />
          <InventorySalesReport reps={people.filter((person) => person.role === "rep" && person.status === "active")} />
        </>
      )}
    </>
  );
}

type Done = (message: string) => Promise<void>;

function dateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function InventorySalesReport({ reps }: { reps: Person[] }) {
  const [from, setFrom] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 30);
    return dateInputValue(date);
  });
  const [to, setTo] = useState(() => dateInputValue(new Date()));
  const [channel, setChannel] = useState<InventoryOrderChannel | "">("");
  const [repId, setRepId] = useState("");
  const [report, setReport] = useState<InventorySalesReportRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setReport(
        (await rpc<InventorySalesReportRow[]>("office_inventory_sales_report", {
          p_from: from,
          p_to: to,
          p_channel: channel || null,
          p_rep_id: repId || null,
        })) ?? [],
      );
      setLoaded(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const units = (value: number) => Number(value).toLocaleString();
  const channelName = (value: InventoryOrderChannel | null) =>
    value === "rep_visit"
      ? "Rep visit"
      : value === "salon_portal"
        ? "Salon portal"
        : value === "office"
          ? "Office"
          : "No deliveries";

  return (
    <section aria-labelledby="inventory-report-h">
      <h2 id="inventory-report-h">Sales and inventory reconciliation</h2>
      <p className="muted">
        Delivered units are grouped by SKU, channel and rep. Stock reconciliation fields are warehouse totals repeated on matching
        sales rows; do not sum those fields across channel/rep rows.
      </p>
      <form className="inline-form" aria-label="Inventory report filters" onSubmit={loadReport}>
        <label>
          From
          <input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} required />
        </label>
        <label>
          Through
          <input
            type="date"
            value={to}
            min={from}
            max={dateInputValue(new Date())}
            onChange={(event) => setTo(event.target.value)}
            required
          />
        </label>
        <label>
          Channel
          <select value={channel} onChange={(event) => setChannel(event.target.value as InventoryOrderChannel | "")}>
            <option value="">All channels</option>
            <option value="rep_visit">Rep visit</option>
            <option value="salon_portal">Salon portal</option>
            <option value="office">Office</option>
          </select>
        </label>
        <label>
          Rep
          <select value={repId} onChange={(event) => setRepId(event.target.value)}>
            <option value="">All reps</option>
            {reps.map((rep) => (
              <option key={rep.id} value={rep.id}>
                {rep.full_name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="inline" disabled={busy}>
          {busy ? "Loading…" : "Run report"}
        </button>
      </form>
      <FormError error={error} />
      {loaded && report.length === 0 && <p className="muted">No matching delivered units or active SKUs for this range.</p>}
      {report.length > 0 && (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>SKU / product</th>
                <th>Brand / group</th>
                <th>Channel</th>
                <th>Rep</th>
                <th>Delivered</th>
                <th>Opening</th>
                <th>Receipts</th>
                <th>Returns</th>
                <th>Adjustments + / −</th>
                <th>Damaged</th>
                <th>Expected close</th>
                <th>Physical at end</th>
                <th>Reserved at end</th>
                <th>Current physical</th>
                <th>Current reserved</th>
                <th>ATP</th>
              </tr>
            </thead>
            <tbody>
              {report.map((row) => (
                <tr key={`${row.sku_id}:${row.channel ?? "none"}:${row.rep_id ?? "none"}`}>
                  <td data-label="SKU / product">
                    {row.sku_code} · {row.product_name}
                  </td>
                  <td data-label="Brand / group">
                    {row.brand_label} · {row.product_group}
                  </td>
                  <td data-label="Channel">{channelName(row.channel)}</td>
                  <td data-label="Rep">{row.rep_name ?? "—"}</td>
                  <td data-label="Delivered">{units(row.delivered_units)}</td>
                  <td data-label="Opening">{units(row.opening_units)}</td>
                  <td data-label="Receipts">{units(row.receipts_units)}</td>
                  <td data-label="Returns">{units(row.returns_to_warehouse_units)}</td>
                  <td data-label="Adjustments + / −">
                    {units(row.adjustments_in_units)} / −{units(row.adjustments_out_units)}
                  </td>
                  <td data-label="Damaged">{units(row.damaged_writeoff_units)}</td>
                  <td data-label="Expected close">{units(row.expected_closing_units)}</td>
                  <td data-label="Physical at end">{units(row.physical_at_period_end_units)}</td>
                  <td data-label="Reserved at end">{units(row.reserved_at_period_end_units)}</td>
                  <td data-label="Current physical">{units(row.current_physical_units)}</td>
                  <td data-label="Current reserved">{units(row.current_reserved_units)}</td>
                  <td data-label="ATP">{units(row.current_available_to_promise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function FormError({ error }: { error: string | null }) {
  return error ? (
    <p className="error" role="alert">
      {error}
    </p>
  ) : null;
}

function AddWarehouse({ onDone }: { onDone: Done }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { key, renew } = useKey();
  return (
    <form
      aria-label="Add a warehouse"
      className="inline-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await rpc("office_create_location", { p_id: key, p_kind: "warehouse", p_name: name });
          renew();
          setName("");
          await onDone(`Warehouse ${name} added.`);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        New warehouse name
        <input value={name} onChange={(e) => setName(e.target.value)} required />
      </label>
      <button type="submit" className="inline" disabled={busy}>
        Add warehouse
      </button>
      <FormError error={error} />
    </form>
  );
}

// FLOW-17, M9 (P1-30): the owner changes a rep bag's value limit with a reason (app.owner_set_bag_limit,
// owner only, A-08). A stock issue that would take the bag past it is refused by the database.
function BagLimit({ bag, onDone }: { bag: Location; onDone: Done }) {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!open)
    return (
      <button type="button" className="inline link" onClick={() => setOpen(true)}>
        Change limit
      </button>
    );
  return (
    <form
      aria-label={`Change the value limit of ${bag.name}`}
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const paisa = toPaisa(limit);
        if (paisa === null) return setError("Enter the limit in rupees, for example 75000.");
        setBusy(true);
        try {
          await rpc("owner_set_bag_limit", {
            p_location_id: bag.id,
            p_bag_value_limit_paisa: paisa,
            p_reason: reason.trim(),
          });
          setOpen(false);
          setLimit("");
          setReason("");
          await onDone(`The value limit of ${bag.name} is now ${rupees(paisa)}.`);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        New value limit (Rs)
        <input inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} required />
      </label>
      <label>
        Why change the limit
        <input value={reason} onChange={(e) => setReason(e.target.value)} minLength={REASON_MIN} maxLength={300} required />
      </label>
      <FormError error={error} />
      <div className="row">
        <button type="submit" className="inline" disabled={busy}>
          Save limit
        </button>
        <button type="button" className="inline link" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function AddBag({ reps, onDone }: { reps: Person[]; onDone: Done }) {
  const [rep, setRep] = useState("");
  const [name, setName] = useState("");
  const [limit, setLimit] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { key, renew } = useKey();
  return (
    <form
      aria-label="Add a rep bag"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const paisa = toPaisa(limit);
        if (paisa === null) {
          setError("Enter the bag value limit in rupees, for example 50000.");
          return;
        }
        setBusy(true);
        try {
          await rpc("office_create_location", {
            p_id: key,
            p_kind: "rep_bag",
            p_name: name,
            p_owner_user_id: rep || null,
            p_bag_value_limit_paisa: paisa,
          });
          renew();
          setName("");
          setLimit("");
          setRep("");
          await onDone(`Bag ${name} added with a value limit of ${rupees(paisa)}.`);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>Add a rep bag (owner only, A-08)</h3>
      <label htmlFor="bag-rep">Rep for the bag</label>
      <select id="bag-rep" value={rep} onChange={(e) => setRep(e.target.value)} required>
        <option value="">Choose a rep without a bag</option>
        {reps.map((r) => (
          <option key={r.id} value={r.id}>
            {r.full_name}
          </option>
        ))}
      </select>
      <label htmlFor="bag-name">Bag name</label>
      <input id="bag-name" value={name} onChange={(e) => setName(e.target.value)} required />
      <label htmlFor="bag-limit">Bag value limit (Rs, at list price)</label>
      <input id="bag-limit" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} required />
      <FormError error={error} />
      <button type="submit" className="inline" disabled={busy}>
        Add bag
      </button>
    </form>
  );
}

function OpeningStock({
  warehouses,
  skus,
  owner,
  onDone,
}: {
  warehouses: Array<{ id: string; name: string }>;
  skus: Sku[];
  /** D-45: the owner's own opening stock posts at once (app.owner_adjust_stock); a manager asks the owner. */
  owner: boolean;
  onDone: Done;
}) {
  const [warehouse, setWarehouse] = useState("");
  const [sku, setSku] = useState("");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { key, renew } = useKey();
  return (
    <form
      aria-label={owner ? "Add opening stock" : "Ask for opening stock"}
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const units = Number.parseInt(qty, 10);
        if (!Number.isInteger(units) || units <= 0 || units > MAX_ADJUSTMENT_UNITS || String(units) !== qty.trim()) {
          setError(`Enter a whole number of units from 1 to ${MAX_ADJUSTMENT_UNITS}.`);
          return;
        }
        setBusy(true);
        try {
          if (owner) {
            await rpc("owner_adjust_stock", {
              p_client_id: key,
              p_location_id: warehouse || null,
              p_sku_id: sku || null,
              p_qty_delta: units,
              p_reason: reason,
            });
            renew();
            setQty("");
            setReason("");
            await onDone(`Opening stock added: ${units} units, on the record with your reason.`);
            return;
          }
          await rpc("request_approval", {
            p_client_id: key,
            p_kind: "adjustment",
            p_subject_type: "stock_location",
            p_subject_id: warehouse || null,
            p_payload: { sku_id: sku, qty_delta: units },
            p_reason: reason,
            // The owner checks opening stock: app.office_post_adjustment needs the owner above the doc 13
            // threshold, and a manager-approved request over it could then never be posted or cancelled.
            p_checker_role: "owner",
          });
          renew();
          setQty("");
          setReason("");
          await onDone("Opening stock requested; the owner approves it on Approvals.");
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label htmlFor="opening-warehouse">Warehouse for the opening stock</label>
      <select id="opening-warehouse" value={warehouse} onChange={(e) => setWarehouse(e.target.value)} required>
        <option value="">Choose a warehouse</option>
        {warehouses.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>
      <label htmlFor="opening-sku">SKU for the opening stock</label>
      <select id="opening-sku" value={sku} onChange={(e) => setSku(e.target.value)} required>
        <option value="">Choose a SKU</option>
        {skus.map((s) => (
          <option key={s.id} value={s.id}>
            {s.code}
            {s.variant ? ` ${s.variant}` : ""}
          </option>
        ))}
      </select>
      <label htmlFor="opening-qty">Units counted in</label>
      <input id="opening-qty" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} required />
      <label htmlFor="opening-reason">{owner ? "Why (kept on the record)" : "Why (for the approver)"}</label>
      <input
        id="opening-reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        required
        minLength={owner ? OWNER_REASON_MIN : REASON_MIN}
        maxLength={300}
      />
      <FormError error={error} />
      <button type="submit" className="inline" disabled={busy}>
        {owner ? "Add to stock" : "Ask for approval"}
      </button>
    </form>
  );
}

function PostAdjustment({ approval, onDone }: { approval: Approval; onDone: Done }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { key, renew } = useKey();
  return (
    <>
      {" "}
      <button
        type="button"
        className="inline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await rpc("office_post_adjustment", { p_client_id: key, p_approval_id: approval.request_id });
            renew();
            await onDone(`Posted: ${approval.qty_delta} units of ${approval.sku_code} at ${approval.location_name}.`);
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Post to stock
      </button>
      <FormError error={error} />
    </>
  );
}

function IssueForm({
  warehouses,
  bags,
  skus,
  personName,
  onDone,
}: {
  warehouses: Array<{ id: string; name: string }>;
  bags: Location[];
  skus: Sku[];
  personName: (id: string | null) => string;
  onDone: Done;
}) {
  const [warehouse, setWarehouse] = useState("");
  const [bag, setBag] = useState("");
  const [lines, setLines] = useState<IssueLine[]>([{ sku: "", qty: "" }]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { key, renew } = useKey();
  const setLine = (n: number, patch: Partial<IssueLine>) =>
    setLines((all) => all.map((l, i) => (i === n ? { ...l, ...patch } : l)));
  return (
    <form
      aria-label="Issue stock to a bag"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const parsed = lines.map((l) => ({ sku_id: l.sku, qty: Number(l.qty) }));
        if (parsed.some((l) => !l.sku_id || !Number.isInteger(l.qty) || l.qty <= 0)) {
          setError("Each line needs a SKU and a whole quantity above 0.");
          return;
        }
        setBusy(true);
        try {
          await rpc("office_propose_stock_issue", {
            p_client_id: key,
            p_direction: "to_rep",
            p_warehouse_id: warehouse || null,
            p_bag_id: bag || null,
            p_lines: parsed,
            p_note: note || null,
          });
          renew();
          setLines([{ sku: "", qty: "" }]);
          setNote("");
          await onDone("Stock issue proposed. Nothing moves until the rep confirms the same count.");
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label htmlFor="issue-warehouse">From warehouse</label>
      <select id="issue-warehouse" value={warehouse} onChange={(e) => setWarehouse(e.target.value)} required>
        <option value="">Choose a warehouse</option>
        {warehouses.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>
      <label htmlFor="issue-bag">To the bag of</label>
      <select id="issue-bag" value={bag} onChange={(e) => setBag(e.target.value)} required>
        <option value="">Choose a rep&apos;s bag</option>
        {bags.map((b) => (
          <option key={b.id} value={b.id}>
            {personName(b.owner_user_id)} · {b.name}
          </option>
        ))}
      </select>
      {lines.map((l, n) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: lines are positional and have no id of their own
        <div key={n} className="inline-form">
          <label htmlFor={`issue-sku-${n}`}>Issue SKU {n + 1}</label>
          <select id={`issue-sku-${n}`} value={l.sku} onChange={(e) => setLine(n, { sku: e.target.value })}>
            <option value="">Choose a SKU</option>
            {skus.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code}
                {s.variant ? ` ${s.variant}` : ""}
              </option>
            ))}
          </select>
          <label htmlFor={`issue-qty-${n}`}>Issue quantity {n + 1}</label>
          <input id={`issue-qty-${n}`} inputMode="numeric" value={l.qty} onChange={(e) => setLine(n, { qty: e.target.value })} />
        </div>
      ))}
      {lines.length < MAX_ISSUE_LINES && (
        <button type="button" className="inline link" onClick={() => setLines((all) => [...all, { sku: "", qty: "" }])}>
          Add a line
        </button>
      )}
      <label htmlFor="issue-note">Note for the rep (optional)</label>
      <input id="issue-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      <FormError error={error} />
      <button type="submit" className="inline" disabled={busy}>
        Propose the issue
      </button>
    </form>
  );
}

function ReturnForm({
  warehouses,
  bags,
  onHand,
  skuName,
  personName,
  onDone,
}: {
  warehouses: Array<{ id: string; name: string }>;
  bags: Location[];
  onHand: OnHand[];
  skuName: (id: string) => string;
  personName: (id: string | null) => string;
  onDone: Done;
}) {
  const [warehouse, setWarehouse] = useState("");
  const [bag, setBag] = useState("");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { key, renew } = useKey();
  const held = onHand.filter((h) => h.location_id === bag);
  return (
    <form
      aria-label="Take stock back from a bag"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const typed = held.filter((h) => (qty[h.sku_id] ?? "").trim() !== "");
        const parsed = typed.map((h) => ({ sku_id: h.sku_id, qty: Number(qty[h.sku_id]) }));
        if (parsed.length === 0 || parsed.some((l) => !Number.isInteger(l.qty) || l.qty <= 0)) {
          setError("Type a whole quantity above 0 for at least one line.");
          return;
        }
        setBusy(true);
        try {
          await rpc("office_propose_stock_issue", {
            p_client_id: key,
            p_direction: "to_warehouse",
            p_warehouse_id: warehouse || null,
            p_bag_id: bag || null,
            p_lines: parsed,
          });
          renew();
          setQty({});
          await onDone("Return proposed. Nothing moves until the rep confirms the same count.");
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label htmlFor="return-bag">Take back from the bag of</label>
      <select
        id="return-bag"
        value={bag}
        onChange={(e) => {
          setBag(e.target.value);
          setQty({});
        }}
        required
      >
        <option value="">Choose a rep&apos;s bag</option>
        {bags.map((b) => (
          <option key={b.id} value={b.id}>
            {personName(b.owner_user_id)} · {b.name}
          </option>
        ))}
      </select>
      <label htmlFor="return-warehouse">Into warehouse</label>
      <select id="return-warehouse" value={warehouse} onChange={(e) => setWarehouse(e.target.value)} required>
        <option value="">Choose a warehouse</option>
        {warehouses.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>
      {bag && held.length === 0 && <p className="muted">This bag holds nothing.</p>}
      {held.map((h) => (
        <div key={h.sku_id}>
          <label htmlFor={`return-qty-${h.sku_id}`}>Units back of {skuName(h.sku_id)}</label>
          <input
            id={`return-qty-${h.sku_id}`}
            inputMode="numeric"
            value={qty[h.sku_id] ?? ""}
            onChange={(e) => setQty((all) => ({ ...all, [h.sku_id]: e.target.value }))}
          />
        </div>
      ))}
      <FormError error={error} />
      <button type="submit" className="inline" disabled={busy}>
        Propose the return
      </button>
    </form>
  );
}

// The receipt UUID is both the client idempotency key and the canonical stock_movement batch id.
function GoodsInForm({
  warehouses,
  skus,
  onDone,
}: {
  warehouses: Array<{ id: string; name: string }>;
  skus: Sku[];
  onDone: Done;
}) {
  const [warehouse, setWarehouse] = useState("");
  const [lines, setLines] = useState<ReceiptLine[]>([{ sku: "", qty: "" }]);
  const [sourceAlias, setSourceAlias] = useState("");
  const [receivedOn, setReceivedOn] = useState("");
  const [confirmedActualQuantities, setConfirmedActualQuantities] = useState(false);
  const [operationalNote, setOperationalNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<string | null>(null);
  const { key, renew } = useKey();
  const setLine = (n: number, patch: Partial<ReceiptLine>) => {
    setConfirmedActualQuantities(false);
    setLines((all) => all.map((l, i) => (i === n ? { ...l, ...patch } : l)));
  };
  return (
    <form
      aria-label="Record goods in to a warehouse"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        setReport(null);
        const parsed = lines.map((l) => ({ sku_id: l.sku, qty: Number(l.qty) }));
        if (parsed.some((l) => !l.sku_id || !Number.isInteger(l.qty) || l.qty <= 0 || l.qty > MAX_RECEIPT_UNITS)) {
          setError(`Each line needs a SKU and a whole quantity from 1 to ${MAX_RECEIPT_UNITS}.`);
          return;
        }
        if (!confirmedActualQuantities) {
          setError("Confirm these are the actual received quantities before recording goods in.");
          return;
        }
        setBusy(true);
        try {
          const r = await rpc<ReceiptResult>("office_receive_stock", {
            p_client_id: key,
            p_location_id: warehouse || null,
            p_lines: parsed,
            p_source_alias: sourceAlias,
            p_received_on: receivedOn,
            p_operational_note: operationalNote || null,
          });
          // A successful batch, replay or conflict consumes this id; the next attempt needs a fresh identity.
          renew();
          if (r.conflict) {
            setReport(
              `Batch ${key} was already used with different receipt details. Nothing was received. Review the receipt and submit again with the new batch id.`,
            );
            return;
          }
          if (r.replay) {
            // The database's own replay report (H-08), shown with the fields it returned: this batch was
            // already received, nothing was applied again.
            setReport(`Batch ${key} was already received. Nothing was received again and no stock changed.`);
            return;
          }
          if (r.replay) {
            // The database's own replay report (H-08), shown with the fields it returned: this batch was
            // already received, nothing was applied again.
            setReport(`Batch ${key} was already received. Nothing was received again and no stock changed.`);
            return;
          }
          setLines([{ sku: "", qty: "" }]);
          setSourceAlias("");
          setReceivedOn("");
          setOperationalNote("");
          setConfirmedActualQuantities(false);
          await onDone(
            `Goods in recorded: batch ${key} · ${sourceAlias} · ${receivedOn} · ${r.lines} line(s), ${r.units} units.`,
          );
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label htmlFor="goodsin-warehouse">Into warehouse</label>
      <select id="goodsin-warehouse" value={warehouse} onChange={(e) => setWarehouse(e.target.value)} required>
        <option value="">Choose a warehouse</option>
        {warehouses.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>
      <label htmlFor="goodsin-source-alias">Anonymous source alias</label>
      <select id="goodsin-source-alias" value={sourceAlias} onChange={(e) => setSourceAlias(e.target.value)} required>
        <option value="">Choose an alias</option>
        {Array.from({ length: 10 }, (_, index) => `Supplier ${index + 1}`).map((alias) => (
          <option key={alias} value={alias}>
            {alias}
          </option>
        ))}
      </select>
      <label htmlFor="goodsin-date">Date received</label>
      <input id="goodsin-date" type="date" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} required />
      {lines.map((l, n) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: lines are positional and have no id of their own
        <div key={n} className="inline-form">
          <label htmlFor={`goodsin-sku-${n}`}>Received SKU {n + 1}</label>
          <select id={`goodsin-sku-${n}`} value={l.sku} onChange={(e) => setLine(n, { sku: e.target.value })}>
            <option value="">Choose a SKU</option>
            {skus.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code}
                {s.variant ? ` ${s.variant}` : ""}
              </option>
            ))}
          </select>
          <label htmlFor={`goodsin-qty-${n}`}>Received quantity {n + 1}</label>
          <input
            id={`goodsin-qty-${n}`}
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_RECEIPT_UNITS}
            step={1}
            value={l.qty}
            onChange={(e) => setLine(n, { qty: e.target.value })}
          />
        </div>
      ))}
      <label htmlFor="goodsin-confirm-quantities">
        <input
          id="goodsin-confirm-quantities"
          type="checkbox"
          checked={confirmedActualQuantities}
          onChange={(e) => setConfirmedActualQuantities(e.target.checked)}
        />
        I confirm these are the actual received quantities.
      </label>
      {lines.length < MAX_RECEIPT_LINES && (
        <button
          type="button"
          className="inline link"
          onClick={() => {
            setConfirmedActualQuantities(false);
            setLines((all) => [...all, { sku: "", qty: "" }]);
          }}
        >
          Add a line
        </button>
      )}
      <label htmlFor="goodsin-note">Operational note (optional)</label>
      <select id="goodsin-note" value={operationalNote} onChange={(e) => setOperationalNote(e.target.value)}>
        <option value="">No note</option>
        <option value="quantity_verified">Quantity verified</option>
        <option value="packaging_checked">Packaging checked</option>
        <option value="storage_checked">Storage checked</option>
      </select>
      {report && <output className="muted">{report}</output>}
      <FormError error={error} />
      <button type="submit" className="inline" disabled={busy}>
        Record goods in
      </button>
    </form>
  );
}

// INV-07: the weekly restock estimate, read live from app.office_restock_suggestions() (the function's own
// defaults: cover days 14, history days 28) and never stored; component state is the only place it exists.
// Refreshing re-reads the function; nothing is written anywhere.
function RestockSuggestions() {
  const [suggestions, setSuggestions] = useState<RestockRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      setSuggestions((await rpc<RestockRow[]>("office_restock_suggestions")) ?? []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <section aria-labelledby="restock-h">
      <h2 id="restock-h">Restock suggestions (weekly estimate)</h2>
      <p className="muted">
        Provenance: every column below is returned by the database function app.office_restock_suggestions, the INV-07 estimate
        built from recorded history only. The function&apos;s own comment: &quot;INV-07 estimate built from recorded history only:
        outward movement, open confirmed demand and the manual reorder point. An estimate for the office, never a stored figure or
        a purchase order.&quot; The cover-days target defaults to 14, &quot;assumption A-26, [default-unconfirmed] until MJ
        confirms&quot; (migration 20261121010000). Nothing here is stored; Refresh re-reads the function.
      </p>
      <ListState
        loading={loading}
        error={error}
        empty={!loading && !error && suggestions.length === 0}
        emptyText="No restock suggestion yet: the database returns rows only for active SKUs with a reorder point, recorded outward history or open confirmed demand."
      />
      {!loading && !error && suggestions.length > 0 && (
        <table className="data-table">
          <thead>
            <tr>
              <th>SKU</th>
              <th>On hand</th>
              <th>Outward per week</th>
              <th>Open demand</th>
              <th>Reorder point</th>
              <th>Suggested quantity (estimate)</th>
              <th>The database&apos;s reasoning</th>
            </tr>
          </thead>
          <tbody>
            {suggestions.map((s) => (
              <tr key={s.sku_id} data-testid="restock-suggestion">
                <td data-label="SKU">{s.code}</td>
                <td data-label="On hand">{s.on_hand}</td>
                <td data-label="Outward per week">{s.weekly_avg}</td>
                <td data-label="Open demand">{s.open_demand}</td>
                <td data-label="Reorder point">{s.reorder_point}</td>
                <td data-label="Suggested quantity">{s.suggested_qty}</td>
                <td data-label="Reasoning">{s.reasoning}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="row">
        <button type="button" className="inline" onClick={() => void load()} disabled={loading}>
          Refresh
        </button>
      </div>
    </section>
  );
}