#!/usr/bin/env node
// env:check — fails when an environment file points at the wrong Supabase project.
//
// Architecture (MJ ruling 2026-11-25, docs/deploy/railway-kiran-dms.md section 6):
// ONE hosted Supabase project carries every surface of the bundled app. The other
// refs in this repository's history are an MCP target and retired scratch projects;
// they must never be wired into an environment file again.
//
// Checks, per file:
//   R1  no duplicated keys (dotenv keeps the last one, so a stale copy silently wins)
//   R2  every Supabase project ref is the canonical one
//   R3  project and database refs agree across files
//   R4  DATABASE_URL / pooler URL belong to the canonical project
//
// Usage: pnpm env:check   (exit 0 clean, 1 on any finding)

import fs from "node:fs";
import path from "node:path";

const CANONICAL_REF = "nwxidylbfeciungrqdkm";
const RETIRED_REFS = {
  mbtrgtacikkqfyffbgbb: "MCP project-1 target (docs/deploy/railway-kiran-dms.md) — not an app database",
  iurvazdyxzlspegygldo: "historical script target (docs/integration/2026-11-19-single-repository-consolidation.md)",
  jlanskjgpuyycarwjafn: "historical script target (same document)",
  rcwoiwtcjyikqvtdjulq: "disputed split-surface assignment (docs/deploy/railway-kiran-dms.md section 4)",
  ffccrpejbkmmjgtekaql: "disputed split-surface assignment (same section)",
  gurhodiindpufrdzxcdm: "'unified' slot of the pre-ruling operator dump",
};

const FILES = [".env.local", ".env.example", "apps/web/.env.local", "apps/web/.env.example"];
const URL_KEYS = /^(NEXT_PUBLIC_(FIELD_|OFFICE_)?SUPABASE_URL|SUPABASE_URL)$/;
const DB_KEYS = /^(DATABASE_URL|SUPABASE_SESSION_POOLER|SUPABASE_DB_URL)$/;
const findings = [];
const refsSeen = new Map();
let checked = 0;

const isPlaceholder = (value) => value === "" || value.includes("<") || /example|PROJECT|your-|changeme/i.test(value);

function refFromUrl(value) {
  const m = value.match(/^https?:\/\/([a-z0-9]{20})\.supabase\.co/i);
  return m ? m[1] : null;
}

function refFromDatabase(value) {
  // db.<ref>.supabase.co, or pooler: postgres.<ref>@aws-0-<region>.pooler.supabase.com
  const host = value.match(/@([^/:?]+)/);
  if (!host) return null;
  const dbHost = host[1].match(/^db\.([a-z0-9]{20})\.supabase\.co$/i);
  if (dbHost) return dbHost[1];
  const user = value.match(/^postgresql:\/\/(?:postgres\.)?([a-z0-9]{20}):/i);
  return user ? user[1] : null;
}

for (const rel of FILES) {
  const abs = path.resolve(process.cwd(), rel);
  if (!fs.existsSync(abs)) continue;
  checked++;
  const lines = fs.readFileSync(abs, "utf8").split(/\r?\n/);
  const seen = new Map();
  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const m = line.match(/^([A-Z0-9_]+)\s*=\s*"?([^"]*)"?$/);
    if (!m) return;
    const [, key, value] = m;
    const at = `${rel}:${index + 1}`;

    if (seen.has(key))
      findings.push(`R1 ${at} duplicate key ${key} (first at line ${seen.get(key)}; the later value silently wins)`);
    else seen.set(key, index + 1);

    if (isPlaceholder(value)) return;

    let ref = null;
    if (URL_KEYS.test(key)) ref = refFromUrl(value);
    if (DB_KEYS.test(key)) ref = refFromDatabase(value);
    if (!ref) return;

    if (!refsSeen.has(rel)) refsSeen.set(rel, new Set());
    refsSeen.get(rel).add(ref);

    if (ref !== CANONICAL_REF) {
      const why = RETIRED_REFS[ref] ? ` — ${RETIRED_REFS[ref]}` : "";
      findings.push(`R2 ${at} ${key} points at ${ref}, not the canonical project ${CANONICAL_REF}${why}`);
    }
  });
}

// R3 — every file that names a project must name the same one.
const allRefs = new Set();
for (const refs of refsSeen.values()) for (const r of refs) allRefs.add(r);
if (allRefs.size > 1) {
  const perFile = [...refsSeen].map(([f, s]) => `${f}=[${[...s].join(", ")}]`).join(" ");
  findings.push(`R3 environment files disagree about the project: ${perFile}`);
}

// R4 — the app and the scripts must resolve the same database.
const appEnv = path.resolve(process.cwd(), "apps/web/.env.local");
const rootEnv = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(appEnv) && fs.existsSync(rootEnv)) {
  const refOf = (file) => {
    const txt = fs.readFileSync(file, "utf8");
    const m = txt.match(/^\s*SUPABASE_URL\s*=\s*"?([^"\r\n]+)/m);
    return m && !isPlaceholder(m[1].trim()) ? refFromUrl(m[1].trim()) : null;
  };
  const a = refOf(appEnv);
  const b = refOf(rootEnv);
  if (a && b && a !== b) findings.push(`R4 apps/web/.env.local (${a}) and .env.local (${b}) resolve different databases`);
}

if (checked === 0) {
  console.log("env:check — no environment files found; nothing to verify (expected in CI).");
  process.exit(0);
}

if (findings.length > 0) {
  console.error(`env:check — ${findings.length} finding(s) across ${checked} file(s):`);
  for (const f of findings) console.error(`  ${f}`);
  console.error(`\nCanonical project: ${CANONICAL_REF} (one project for every surface).`);
  process.exit(1);
}

console.log(`env:check — OK (${checked} file(s), one project: ${CANONICAL_REF}).`);
