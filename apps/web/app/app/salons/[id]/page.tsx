"use client";
import { use, useCallback, useEffect, useState } from "react";
import { ConfirmAction } from "@/components/confirm-action";
import { DraftRecoveryBanner } from "@/components/draft-recovery-banner";
import { LostDemand } from "@/components/lost-demand";
import { MyCollections } from "@/components/my-collections";
import { Notice } from "@/components/notice";
import { Loading } from "@/components/page-state";
import { RepFollowupModal } from "@/components/rep/rep-followup-modal";
import { LinePicker, newPick, type PickLine, type PickOption, picksPayload, repProductOptions } from "@/components/request-lines";
import { listItems, submit } from "@/lib/outbox";
import { addSalonNoteInput, createCardInput, parkInput, visitInput } from "@/lib/outbox/actions";
import { submitCardWithOutbox, submitWithOutbox } from "@/lib/outbox/submit-feedback";
import { useFormDraft } from "@/lib/outbox/use-form-draft";
import { rpc } from "@/lib/rpc";
import { findSalon, label, position, type SalonDetail, VISIT_OUTCOMES } from "@/lib/salons";
import { when } from "@/lib/time";

type Note = { id: string; author_id: string; body: string; created_at: string };
type Visit = {
  id: string;
  rep_id: string;
  outcome: string;
  arrived_at: string;
  distance_from_pin_m: number | null;
  notes: string | null;
};
type Stage = { from_stage: string | null; to_stage: string; trigger: string; reason: string | null; created_at: string };

// app.rep_create_card: an order card holds a note of 1 to 2000 characters.
const CARD_MAX = 2000;
const CARD_ROWS = 4;
// app.rep_park_salon: the only stages a rep may park.
const PARKABLE = ["prospect", "visited", "trial"];

// One salon, the whole relationship the rep may see (execution map slice 3; SAL-05 in part,
// PIP-02 visits, MAP-03 notes, doc 06 §4 phone reveal, B-28 parking). Every list and action is
// an app.* function that checks the rep's territory again; a refusal is shown as the database
// words it.
export default function SalonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [salon, setSalon] = useState<SalonDetail | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [stages, setStages] = useState<Stage[]>([]);
  const [phone, setPhone] = useState<string | null>(null);
  // The database's refusal of a reveal, shown beside the button (the daily cap, app.reveal_phone, slice M6).
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [followupModalOpen, setFollowupModalOpen] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const s = await findSalon(id);
      setSalon(s);
      if (s) {
        const [n, v, st] = await Promise.all([
          rpc<Note[]>("salon_notes", { p_salon_id: id }),
          rpc<Visit[]>("salon_visits", { p_salon_id: id }),
          rpc<Stage[]>("salon_stages", { p_salon_id: id }),
        ]);
        setNotes(n ?? []);
        setVisits(v ?? []);
        setStages(st ?? []);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  const done = async (m: string) => {
    setNotice(m);
    await load();
  };

  if (loading)
    return (
      <main>
        <Loading />
      </main>
    );
  if (!salon)
    return (
      <main>
        <p className="error" role="alert">
          {error ?? "This salon is not in your territory."}
        </p>
        <a href="/app/salons">← Salons</a>
      </main>
    );

  return (
    <main>
      <p>
        <a href="/app/salons">← Salons</a>
      </p>
      <h1>{salon.name ?? "Unnamed salon"}</h1>
      <p className="muted">
        {salon.area_name} · {label(salon.type)} · <span className="badge">{label(salon.stage)}</span>
      </p>
      <p>
        {salon.address ?? <span className="muted">No address.</span>}
        {salon.chairs !== null && <span className="muted"> · {salon.chairs} chairs</span>}
      </p>
      {/* D-35 (slice 7): salon details are read-only for a rep; app.update_salon refuses reps. */}
      <p className="muted" data-testid="salon-readonly">
        Pin: {salon.lat !== null && salon.lng !== null ? `${salon.lat}, ${salon.lng}` : "not set"}. The office keeps the salon's
        details; to report a change, add a note.
      </p>
      {salon.approval_status === "pending" && (
        <p className="badge" data-testid="salon-pending">
          Proposed: waiting for the office's approval. Notes and visits work now; order details wait until it is approved.
        </p>
      )}
      {salon.approval_status === "rejected" && (
        <p className="badge" data-testid="salon-rejected">
          The office did not approve this salon
          {salon.rejection_reason ? `: ${salon.rejection_reason}` : "."} To try again, propose it as a new salon.
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <Notice>{notice}</Notice>}

      <section className="card" aria-labelledby="contact-h">
        <h2 id="contact-h">Contact</h2>
        <p>
          {phone ?? salon.phone_masked ?? "No phone recorded."}{" "}
          {salon.phone_masked && !phone && (
            <button
              type="button"
              className="inline"
              onClick={async () => {
                try {
                  setPhone((await rpc<string | null>("reveal_phone", { p_salon_id: id })) ?? "No phone recorded.");
                } catch (e) {
                  setPhoneError((e as Error).message);
                }
              }}
            >
              Show number
            </button>
          )}
        </p>
        {phoneError && (
          <p className="error" role="alert" data-testid="reveal-error">
            {phoneError}
          </p>
        )}
        <p className="muted">Showing a number is recorded (doc 06 §4).</p>
      </section>

      <VisitForm
        salonId={id}
        onDone={async (o, delivery) => {
          await done(
            delivery === "sent"
              ? `Visit recorded: ${label(o)}.`
              : `Visit saved on this phone: ${label(o)}. It is sent when the signal is back.`,
          );
        }}
      />

      {/* app.rep_create_card refuses a salon that is not approved (55000), so the form waits for it. */}
      {salon.approval_status === "approved" && (
        <CardForm salonId={id} onDone={() => done("Order details saved. The office makes the order from them.")} />
      )}

      {/* MJ 2026-11-20 (docs/log/2026-11-20-mj-rep-scope-stock-investors.md, ruling 1): no rep money
          handling, so the Record payment form is gone (P1-47, slice C3). The read-only list of the
          payments the rep recorded at this salon stays (REP-09). */}
      <MyCollections salonId={id} />

      <LostDemand salonId={id} />

      <section aria-labelledby="notes-h">
        <h2 id="notes-h">Notes</h2>
        <NoteForm salonId={id} onDone={() => done("Note added.")} />
        {notes.length === 0 ? (
          <p className="muted">No notes yet.</p>
        ) : (
          <ul className="plain">
            {notes.map((n) => (
              <li key={n.id}>
                <div className="whitespace-pre-wrap">{n.body}</div>
                <span className="muted">{when(n.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="visits-h">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 id="visits-h" style={{ margin: 0 }}>
            Visits
          </h2>
          <button
            type="button"
            className="secondary text-xs"
            onClick={() => setFollowupModalOpen(true)}
            data-testid="schedule-followup-btn"
          >
            📅 Schedule Follow-up
          </button>
        </div>
        {visits.length === 0 ? (
          <p className="muted">No visits yet.</p>
        ) : (
          <ul className="plain">
            {visits.map((v) => (
              <li key={v.id}>
                <span className="badge">{label(v.outcome)}</span> {when(v.arrived_at)}
                {v.distance_from_pin_m !== null && <span className="muted"> · {v.distance_from_pin_m} m from the pin</span>}
                {v.notes && <div className="whitespace-pre-wrap text-sm text-slate-600 mt-1">{v.notes}</div>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="stages-h">
        <h2 id="stages-h">Stage history</h2>
        {stages.length === 0 && <p className="muted">No stage changes recorded.</p>}
        <ul className="plain">
          {stages.map((s) => (
            <li key={`${s.created_at}-${s.to_stage}`}>
              {s.from_stage ? `${label(s.from_stage)} → ` : ""}
              <strong>{label(s.to_stage)}</strong> <span className="muted">({label(s.trigger)})</span> {when(s.created_at)}
              {s.reason && <span className="muted"> · {s.reason}</span>}
            </li>
          ))}
        </ul>
      </section>

      {PARKABLE.includes(salon.stage) && (
        <section aria-labelledby="park-h">
          <h2 id="park-h">Park this salon</h2>
          <p className="muted">For a salon that is not worth visiting for now. The office sees the reason.</p>
          <ConfirmAction
            label="Park"
            confirmLabel="Park salon"
            danger
            onConfirm={async (reason) => {
              // P1-09: saved on the phone first, then sent; a refusal keeps the database's own words.
              await done(
                (
                  await submitWithOutbox(
                    parkInput({ salonId: id, reason, capturedAt: new Date().toISOString() }),
                    "Salon parked.",
                    "Salon park saved on this phone: it is sent when the signal is back.",
                  )
                ).message,
              );
            }}
          />
        </section>
      )}

      <RepFollowupModal
        salonId={salon.id}
        salonName={salon.name ?? "Salon"}
        isOpen={followupModalOpen}
        onClose={() => setFollowupModalOpen(false)}
        onSuccess={() => {
          setFollowupModalOpen(false);
          void done("Follow-up scheduled successfully.");
        }}
      />
    </main>
  );
}

function VisitForm({
  salonId,
  onDone,
}: {
  salonId: string;
  onDone: (outcome: string, delivery: "sent" | "queued") => Promise<void>;
}) {
  const [outcome, setOutcome] = useState<string>("intro");
  const {
    values: draft,
    setValues: setDraft,
    hasDraft,
    draftSavedAt,
    discardDraft,
    clearDraft,
  } = useFormDraft<{ notes: string }>(`rep_visit_${salonId}`, { notes: "" }, { autoRestore: true });
  const notes = draft.notes;
  const setNotes = (val: string) => setDraft((prev) => ({ ...prev, notes: val }));

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clientId, setClientId] = useState(() => crypto.randomUUID());
  return (
    <form
      className="card"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const capturedAt = new Date().toISOString();
          const gps = await position();
          if (!gps) throw new Error("A visit needs your location (PIP-02). Allow location for this site and try again.");
          // P1-09: written to the phone first, then sent. A refusal keeps its own words.
          const delivery = await submit(
            visitInput({
              id: clientId,
              salonId,
              outcome,
              latitude: gps.lat,
              longitude: gps.lng,
              capturedAt,
              notes: notes.trim() || null,
            }),
          );
          if (delivery === "rejected") {
            const refused = (await listItems()).find((item) => item.id === clientId);
            throw new Error(refused?.error ?? "The database refused this visit. Open the outbox to see why.");
          }
          clearDraft();
          setNotes("");
          setClientId(crypto.randomUUID());
          await onDone(outcome, delivery);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Record a visit</h2>
      <DraftRecoveryBanner hasDraft={hasDraft} draftSavedAt={draftSavedAt} onDiscard={discardDraft} itemName="visit note" />
      <label htmlFor="outcome">Outcome</label>
      <select id="outcome" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
        {VISIT_OUTCOMES.map((o) => (
          <option key={o} value={o}>
            {label(o)}
          </option>
        ))}
      </select>
      <label htmlFor="vnotes">Notes (optional)</label>
      <input id="vnotes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? "Saving…" : "Record visit"}
      </button>
    </form>
  );
}

function NoteForm({ salonId, onDone }: { salonId: string; onDone: () => Promise<void> }) {
  const {
    values: draft,
    setValues: setDraft,
    hasDraft,
    draftSavedAt,
    discardDraft,
    clearDraft,
  } = useFormDraft<{ body: string }>(`rep_note_${salonId}`, { body: "" }, { autoRestore: true });
  const body = draft.body;
  const setBody = (val: string) => setDraft((prev) => ({ ...prev, body: val }));

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clientId, setClientId] = useState(() => crypto.randomUUID());
  return (
    <form
      className="inline-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await submitWithOutbox(
            addSalonNoteInput({
              salonId,
              body: body.trim(),
              capturedAt: new Date().toISOString(),
              clientId,
            }),
            "Note added.",
            "Note saved on this phone: it is sent when the signal is back.",
          );
          clearDraft();
          setBody("");
          setClientId(crypto.randomUUID());
          await onDone();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <DraftRecoveryBanner hasDraft={hasDraft} draftSavedAt={draftSavedAt} onDiscard={discardDraft} itemName="note" />
      <label>
        New note
        <input value={body} onChange={(e) => setBody(e.target.value)} required maxLength={1000} />
      </label>
      <button type="submit" className="inline" disabled={busy}>
        {busy ? "Saving…" : "Add note"}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

// New Order Details (ORD-14, D-30, D-34): reps no longer place orders; the rep writes down what the
// salon wants, and may pick products and quantities (never prices), and the office makes the order from
// it. app.rep_create_card checks the rep, the approved phone, the open day and the territory, and its
// words are shown as they are. One key per attempt (H-08).
function CardForm({ salonId, onDone }: { salonId: string; onDone: () => Promise<void> }) {
  const {
    values: draft,
    setValues: setDraft,
    hasDraft,
    draftSavedAt,
    discardDraft,
    clearDraft,
  } = useFormDraft<{ body: string; picks: PickLine[] }>(
    `rep_card_${salonId}`,
    { body: "", picks: [newPick()] },
    { autoRestore: true },
  );
  const body = draft.body;
  const setBody = (val: string) => setDraft((prev) => ({ ...prev, body: val }));
  const picks = draft.picks;
  const setPicks = (action: React.SetStateAction<PickLine[]>) => {
    setDraft((prev) => ({
      ...prev,
      picks: typeof action === "function" ? action(prev.picks) : action,
    }));
  };

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clientId, setClientId] = useState(() => crypto.randomUUID());
  const [options, setOptions] = useState<PickOption[]>([]);
  useEffect(() => {
    const read = async () => {
      try {
        setOptions(await repProductOptions());
      } catch (e) {
        setError((e as Error).message);
      }
    };
    void read();
  }, []);
  return (
    <form
      className="card"
      aria-labelledby="card-h"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await submitCardWithOutbox(
            createCardInput({
              salonId,
              body: body.trim(),
              lines: picksPayload(picks),
              visitId: null,
              capturedAt: new Date().toISOString(),
              clientId,
            }),
            "Order details saved. The office makes the order from them.",
            "Order details saved on this phone: they are sent when the signal is back.",
          );
          clearDraft();
          setBody("");
          setPicks([newPick()]);
          setClientId(crypto.randomUUID());
          await onDone();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 id="card-h">New Order Details</h2>
      <DraftRecoveryBanner hasDraft={hasDraft} draftSavedAt={draftSavedAt} onDiscard={discardDraft} itemName="order details" />
      <p className="muted">Products, shades and quantities the salon wants. The office makes the order.</p>
      <label htmlFor="card-body">What the salon needs</label>
      <textarea
        id="card-body"
        rows={CARD_ROWS}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        required
        maxLength={CARD_MAX}
      />
      <p className="muted">Products (optional): pick them and the office can make the order in one click.</p>
      <LinePicker name="Card" options={options} lines={picks} onChange={setPicks} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? "Saving…" : "Save order details"}
      </button>
    </form>
  );
}