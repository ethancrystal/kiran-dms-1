"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ConfirmAction, ListState } from "@/components/confirm-action";
import { Notice } from "@/components/notice";
import { db, mySession, type Role, rows, rpc, type Session } from "@/lib/rpc";

type Person = {
  id: string;
  full_name: string;
  role: Role;
  status: "active" | "suspended" | "offboarded";
  phone: string | null;
  created_at: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The database's own roles: public.app_role (migration 20261024223304), mirrored by Role in
// lib/rpc.ts. app.owner_set_role (same migration) accepts exactly these values, so the control
// offers the enum and nothing else; the labels follow the page's existing wording (Sales rep).
const ROLES: { value: Role; label: string }[] = [
  { value: "owner", label: "Owner" },
  { value: "manager", label: "Manager" },
  { value: "rep", label: "Sales rep" },
];

// People and their status. Doc 06 §2: users are governance, owner-only at AAL2 (H-15); a manager
// sees the list but no controls, and the database refuses the calls anyway. A person first signs
// in once (office: password; rep: email code), sees their sign-in code, and gives it to the owner,
// who adds their profile here (app.owner_create_user) and can change a person's role
// (app.owner_set_role). Reps and salons are invited on People
// (D-39); a login that redeems no invitation has no profile and sees nothing (RLS).
export default function Team() {
  const [me, setMe] = useState<Session | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [s, p] = await Promise.all([
        mySession(),
        rows<Person>(
          db().from("user_profile").select("id, full_name, role, status, phone, created_at").order("full_name").limit(500),
        ),
      ]);
      setMe(s);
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

  const isOwner = me?.role === "owner";
  const setStatus = async (p: Person, status: Person["status"], reason: string) => {
    await rpc("owner_set_status", { p_user_id: p.id, p_status: status, p_reason: reason });
    setNotice(`${p.full_name} is now ${status}.`);
    await load();
  };

  // app.owner_set_role(p_user_id uuid, p_role public.app_role, p_reason text), migration
  // 20261024223304: owner and AAL2 enforced there, a reason of three characters or more required,
  // an owner's own role refused. The database's refusal wording passes through untouched.
  const setRole = async (p: Person, role: Role, reason: string) => {
    await rpc("owner_set_role", { p_user_id: p.id, p_role: role, p_reason: reason });
    setNotice(`${p.full_name} is now ${role}.`);
    await load();
  };

  return (
    <>
      <h1>Team</h1>
      {!isOwner && me && <p className="muted">Only the owner adds people or changes their status or role (doc 06 §2).</p>}
      {isOwner && (
        <p>
          <Link href="/office/settings">Company settings: name, bank accounts and limits</Link>
        </p>
      )}
      {notice && <Notice>{notice}</Notice>}
      {isOwner && (
        <AddPerson
          onAdded={async (name) => {
            setNotice(`Added ${name}.`);
            await load();
          }}
        />
      )}
      {isOwner && (
        <p className="muted">
          A person&apos;s role decides what the app lets them do (doc 06 §2). Only the owner changes it, through the database: it
          requires a reason, keeps the reason with its audit entry, refuses a change to the owner&apos;s own role, and switches
          the vault grant off when someone becomes a rep.
        </p>
      )}
      <ListState loading={loading} error={error} empty={people.length === 0} emptyText="No people yet." />
      {!loading && !error && people.length > 0 && (
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th>Status</th>
              <th>Phone</th>
              {isOwner && <th>Action</th>}
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id}>
                <td data-label="Name">{p.full_name}</td>
                <td data-label="Role">{p.role}</td>
                <td data-label="Status">
                  <span className={`badge ${p.status}`}>{p.status}</span>
                </td>
                <td data-label="Phone">{p.phone ?? "—"}</td>
                {isOwner && (
                  <td className="actions" data-label="Action">
                    {p.role !== "owner" && p.status === "active" && (
                      <ConfirmAction
                        label="Suspend"
                        confirmLabel="Suspend now"
                        danger
                        onConfirm={(r) => setStatus(p, "suspended", r)}
                      />
                    )}
                    {p.role !== "owner" && p.status === "suspended" && (
                      <ConfirmAction label="Reactivate" onConfirm={(r) => setStatus(p, "active", r)} />
                    )}
                    {p.role !== "owner" && p.status !== "offboarded" && (
                      <ConfirmAction
                        label="Offboard"
                        confirmLabel="Offboard for good"
                        danger
                        onConfirm={(r) => setStatus(p, "offboarded", r)}
                      />
                    )}
                    {p.role !== "owner" && <RoleControl p={p} onSet={setRole} />}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function AddPerson({ onAdded }: { onAdded: (name: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("rep");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button type="button" className="inline" onClick={() => setOpen(true)}>
        Add a person
      </button>
    );
  }
  return (
    <form
      className="card"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        if (!UUID.test(code.trim())) return setError("The sign-in code is the long code the person sees after signing in once.");
        setBusy(true);
        try {
          await rpc("owner_create_user", {
            p_user_id: code.trim(),
            p_full_name: name.trim(),
            p_role: role,
            p_phone: phone.trim() || null,
          });
          setOpen(false);
          setCode("");
          setName("");
          setPhone("");
          await onAdded(name.trim());
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Add a person</h2>
      <p className="muted">Ask them to sign in once; the page then shows their sign-in code.</p>
      <label htmlFor="code">Sign-in code</label>
      <input id="code" value={code} onChange={(e) => setCode(e.target.value)} required autoComplete="off" spellCheck={false} />
      <label htmlFor="name">Full name</label>
      <input id="name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} />
      <label htmlFor="role">Role</label>
      <select id="role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
        <option value="rep">Sales rep</option>
        <option value="manager">Manager</option>
      </select>
      <label htmlFor="phone">Mobile (optional)</label>
      <input
        id="phone"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        inputMode="tel"
        pattern="\+?[0-9]{10,15}"
        placeholder="+92…"
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="submit" className="inline" disabled={busy}>
          {busy ? "Adding…" : "Add person"}
        </button>
        <button type="button" className="inline link" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// The per-person role control for app.owner_set_role (migration 20261024223304). Owner-only: the
// page hides it from every other role and from owner rows, where the database refuses the call
// anyway ("owners cannot change their own role"). The select offers the database's own app_role
// values; the reason field asks for the same three-character minimum the function enforces, and a
// refusal shows the database's words verbatim.
function RoleControl({ p, onSet }: { p: Person; onSet: (p: Person, role: Role, reason: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Role>(p.role);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        className="inline"
        onClick={() => {
          setPicked(p.role);
          setReason("");
          setError(null);
          setOpen(true);
        }}
      >
        Change role
      </button>
    );
  }
  return (
    <form
      className="confirm"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        setBusy(true);
        try {
          await onSet(p, picked, reason.trim());
          setOpen(false);
          setReason("");
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label htmlFor={`role-${p.id}`}>Role</label>
      <select id={`role-${p.id}`} value={picked} onChange={(e) => setPicked(e.target.value as Role)}>
        {ROLES.map((r) => (
          <option key={r.value} value={r.value}>
            {r.label}
          </option>
        ))}
      </select>
      <label htmlFor={`role-reason-${p.id}`}>Reason</label>
      <input
        id={`role-reason-${p.id}`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        required
        minLength={3}
        maxLength={300}
        autoComplete="off"
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="submit" className="inline" disabled={busy}>
          {busy ? "Saving…" : "Change role"}
        </button>
        <button type="button" className="inline link" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}
