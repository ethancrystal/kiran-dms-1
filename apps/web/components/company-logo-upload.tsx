"use client";
import { useEffect, useState } from "react";
import { rpc } from "@/lib/rpc";
import { supabaseBrowser } from "@/lib/supabase/browser";

// B-46: the company logo asset. The owner picks a PNG or JPEG of at most 350 KB, the browser uploads
// it to the company-assets bucket, and the resulting public URL is written into company.profile.logo_url
// through app.owner_set_config (owner only, AAL2, audited with a reason). The invoice PDF and the
// printable invoice/receipt sheets read that key, so the mark appears without any other wiring.

const MAX_BYTES = 350 * 1024;
const PROFILE = "company.profile";
const BUCKET = "company-assets";

type Props = {
  profile: Record<string, unknown>;
  logoUrl: string | null;
  onSaved: () => void | Promise<void>;
};

function bytesLabel(bytes: number): string {
  return `${Math.round(bytes / 1024)} KB`;
}

export function CompanyLogoUpload({ profile, logoUrl, onSaved }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(logoUrl);

  useEffect(() => {
    if (!file) {
      setPreview(logoUrl);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file, logoUrl]);

  const saveProfile = async (next: Record<string, unknown>, why: string) => {
    setBusy(true);
    setError(null);
    try {
      await rpc("owner_set_config", { p_key: PROFILE, p_value: next, p_reason: why, p_rep_visible: null });
      setPreview(typeof next.logo_url === "string" ? next.logo_url : null);
      await onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return setError("Choose a PNG or JPEG logo first.");
    if (file.type !== "image/png" && file.type !== "image/jpeg") return setError("Use a PNG or JPEG logo.");
    if (file.size > MAX_BYTES) return setError("The logo must be 350 KB or smaller.");
    if (reason.trim().length < 3) return setError("A reason of at least 3 characters is required.");
    setBusy(true);
    setError(null);
    try {
      const extension = file.type === "image/png" ? "png" : "jpg";
      const path = `company/logo.${extension}`;
      const { error: uploadError } = await supabaseBrowser().storage.from(BUCKET).upload(path, file, {
        upsert: true,
        contentType: file.type,
      });
      if (uploadError) throw uploadError;
      const { data } = supabaseBrowser().storage.from(BUCKET).getPublicUrl(path);
      await saveProfile({ ...profile, logo_url: data.publicUrl, logo_path: null }, `Company logo updated (${file.name}).`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const remove = async () => {
    if (reason.trim().length < 3) return setError("A reason of at least 3 characters is required.");
    await saveProfile({ ...profile, logo_url: null, logo_path: null }, "Company logo removed.");
  };

  return (
    <form className="card" aria-labelledby="logo-h" onSubmit={submit}>
      <h2 id="logo-h">Company logo printed on invoices</h2>
      <div className="logo-row">
        {preview ? (
          // biome-ignore lint/performance/noImgElement: a plain img is the logo preview, not a route
          <img className="logo-preview" src={preview} alt="Company logo" width={96} height={96} />
        ) : (
          <p className="muted">No logo set.</p>
        )}
        <div>
          <label htmlFor="logo-file">PNG or JPEG, 350 KB or smaller</label>
          <input
            id="logo-file"
            type="file"
            accept="image/png,image/jpeg"
            disabled={busy}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setError(null);
            }}
          />
          {file && (
            <p className="muted">
              {file.name} · {bytesLabel(file.size)}
            </p>
          )}
        </div>
      </div>
      <label htmlFor="logo-reason">Reason</label>
      <input
        id="logo-reason"
        value={reason}
        maxLength={200}
        placeholder="e.g. new official mark"
        onChange={(e) => setReason(e.target.value)}
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="submit" disabled={busy || !file}>
          {busy ? "Uploading…" : "Use this logo"}
        </button>
        <button type="button" className="inline" onClick={remove} disabled={busy || !logoUrl}>
          Remove logo
        </button>
      </div>
      <p className="muted">
        The logo appears on the printable invoice and receipt sheets and on server-generated invoice PDFs. It is stored in
        company.profile.logo_url.
      </p>
    </form>
  );
}
