"use client";
import { useEffect, useMemo, useState } from "react";
import { type FieldError, FormErrorSummary } from "@/components/form-error-summary";
import { useNotice } from "@/components/notice";
import { createSalonInput } from "@/lib/outbox/actions";
import { readWithCache } from "@/lib/outbox/read-cache";
import { submitWithOutbox } from "@/lib/outbox/submit-feedback";
import { rpc } from "@/lib/rpc";
import { label, position, SALON_TYPES } from "@/lib/salons";

type AreaRow = { territory_id: string; territory_name: string; area_id: string; area_name: string };

// Add a salon (J2; SAL-01, MAP-02, PIP-07). The pin is the phone's GPS when it allows it, never a
// guessed point. The id is made here once, so a double tap or a retry is the same salon
// (app.create_salon is idempotent on it). The database checks territory, duplicates and stage.
export default function NewSalon() {
  const [areas, setAreas] = useState<AreaRow[]>([]);
  const [id] = useState(() => crypto.randomUUID());
  const [form, setForm] = useState({ name: "", type: "ladies_parlor", area: "", address: "", contact: "", phone: "", note: "" });
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [pinState, setPinState] = useState<"none" | "asking" | "refused">("none");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<string | null>(null);
  const errors = useMemo<FieldError[]>(() => (error ? [{ field: errorField, message: error }] : []), [error, errorField]);
  const { notify } = useNotice();

  useEffect(() => {
    readWithCache("rep_my_areas", () => rpc<AreaRow[]>("my_areas"))
      .then((a) => {
        setAreas(a ?? []);
        if (a?.[0]) setForm((f) => ({ ...f, area: f.area || a[0].area_id }));
      })
      .catch((e) => {
        setErrorField(null);
        setError((e as Error).message);
      });
  }, []);

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <main>
      <h1>Add a salon</h1>
      <p>
        <a href="/app/salons">← Salons</a>
      </p>
      {/* R3, D-35 (slice 7): app.create_salon makes a rep's salon a pending proposal. */}
      <p className="muted">A salon you add is a proposal: the office approves it before order details can be saved for it.</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          setErrorField(null);
          if (!form.area) {
            setErrorField("area");
            setBusy(false);
            return setError("Choose the area.");
          }
          try {
            const res = await submitWithOutbox(
              createSalonInput({
                id,
                name: form.name.trim() || null,
                type: form.type,
                areaId: form.area,
                source: pin ? "map_pin" : "manual",
                address: form.address.trim() || null,
                lat: pin?.lat ?? null,
                lng: pin?.lng ?? null,
                contactName: form.contact.trim() || null,
                contactPhone: form.phone.trim() || null,
                note: form.note.trim() || null,
                capturedAt: new Date().toISOString(),
              }),
              "Salon proposal sent. The office will review it.",
              "Salon proposal saved on this phone: it is sent when the signal is back.",
            );
            notify(res.message, { persist: true });
            window.location.assign(res.status === "sent" ? `/app/salons/${id}` : "/app/salons");
          } catch (err) {
            setErrorField(null);
            setError((err as Error).message);
            setBusy(false);
          }
        }}
      >
        <label htmlFor="name">Salon name</label>
        <input id="name" value={form.name} onChange={set("name")} maxLength={120} />
        <label htmlFor="type">Type</label>
        <select id="type" value={form.type} onChange={set("type")}>
          {SALON_TYPES.map((t) => (
            <option key={t} value={t}>
              {label(t)}
            </option>
          ))}
        </select>
        <label htmlFor="area">Area</label>
        {areas.length === 0 ? (
          <p className="error">No area is assigned to you, so you cannot add a salon yet. Ask your manager.</p>
        ) : (
          <select id="area" value={form.area} onChange={set("area")} required>
            {areas.map((a) => (
              <option key={a.area_id} value={a.area_id}>
                {a.territory_name} · {a.area_name}
              </option>
            ))}
          </select>
        )}
        <label htmlFor="address">Address (optional)</label>
        <input id="address" value={form.address} onChange={set("address")} maxLength={300} />
        <div className="card">
          <strong>Pin</strong>{" "}
          {pin ? (
            <span className="ok">
              {pin.lat}, {pin.lng}
            </span>
          ) : (
            <span className="muted">{pinState === "refused" ? "The phone did not give a location." : "No pin yet."}</span>
          )}
          <button
            type="button"
            className="inline"
            disabled={pinState === "asking"}
            onClick={async () => {
              setPinState("asking");
              const p = await position();
              setPin(p);
              setPinState(p ? "none" : "refused");
            }}
          >
            {pinState === "asking" ? "Finding you…" : "Use my location"}
          </button>
        </div>
        <label htmlFor="contact">Contact name (optional)</label>
        <input id="contact" value={form.contact} onChange={set("contact")} maxLength={120} />
        <label htmlFor="phone">Contact mobile (optional)</label>
        <input
          id="phone"
          value={form.phone}
          onChange={set("phone")}
          inputMode="tel"
          pattern="\+?[0-9]{10,15}"
          placeholder="03XX…"
        />
        <label htmlFor="note">First note (optional)</label>
        <input id="note" value={form.note} onChange={set("note")} maxLength={1000} />
        <FormErrorSummary errors={errors} id="new-salon-errors" />
        <button type="submit" disabled={busy || areas.length === 0}>
          {busy ? "Saving…" : "Add salon"}
        </button>
      </form>
    </main>
  );
}