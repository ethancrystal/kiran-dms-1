// Scratch: compare literal RPC argument keys at each frontend call site with the SQL function's
// declared parameter names. Catches PostgREST "could not find function" / wrong-arg drift that
// TypeScript cannot see on an untyped rpc().
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const walk = (dir, acc = []) => {
  for (const name of readdirSync(dir)) {
    if (["node_modules", ".next", ".swarm", ".git", ".worktrees"].includes(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
};
const rel = (p) => relative(ROOT, p).split(sep).join("/");

// ---------- parse SQL signatures ----------
const sqlFiles = walk(join(ROOT, "supabase")).filter((f) => f.endsWith(".sql"));
const sigs = new Map(); // schema.fn -> {params:Set, file}
for (const f of sqlFiles) {
  const src = readFileSync(f, "utf8");
  const re = /create\s+(?:or\s+replace\s+)?function\s+([\w]+)\.([\w]+)\s*\(/gi;
  let m;
  while ((m = re.exec(src))) {
    // balanced paren scan from the opening paren
    let i = re.lastIndex - 1;
    let depth = 0;
    let end = i;
    for (; i < src.length; i++) {
      const c = src[i];
      if (c === "(") depth++;
      else if (c === ")") {
        depth--;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    const body = src.slice(re.lastIndex, end);
    // top-level parameter definitions only
    const params = new Set();
    let d = 0;
    let cur = "";
    for (const c of body) {
      if (c === "(") d++;
      if (c === ")") d--;
      if (c === "," && d === 0) {
        pushParam(params, cur);
        cur = "";
      } else cur += c;
    }
    pushParam(params, cur);
    const key = `${m[1]}.${m[2]}`;
    // later migrations replace earlier ones: last definition wins
    sigs.set(key, { params, file: rel(f) });
  }
}
function pushParam(set, text) {
  const t = text.trim();
  if (!t) return;
  const name = t.split(/\s+/)[0];
  if (/^p_/.test(name)) set.add(name);
}

// ---------- parse frontend call sites ----------
const feFiles = walk(join(ROOT, "apps/web")).filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes(".test."));
const findings = [];
const checked = { sites: 0, withArgs: 0 };

for (const f of feFiles) {
  const src = readFileSync(f, "utf8");
  const re = /\b(rpc|storefrontRpc|vaultRpc|schema\(\s*"(\w+)"\s*\)\.rpc)\s*(?:<[^>]*>)?\(\s*(["\w$.]+)/g;
  let m;
  while ((m = re.exec(src))) {
    let fnLit = m[3];
    let schema = m[2] ?? (m[1] === "storefrontRpc" ? "storefront" : m[1] === "vaultRpc" ? "vault_api" : "app");
    if (m[1] !== "rpc" && m[1] !== "storefrontRpc" && m[1] !== "vaultRpc" && m[2]) schema = m[2];
    // strip quotes
    const name = fnLit.replace(/^["']|["']$/g, "");
    if (!/^[\w]+$/.test(name)) continue; // template/member expression: skip
    const key = `${schema}.${name}`;
    const line = src.slice(0, m.index).split(/\r?\n/).length;
    checked.sites++;

    // find the argument object literal: after the name, expect ',' then '{'
    let i = m.index + m[0].length;
    // skip closing quote of the name and whitespace
    while (i < src.length && /["'\s]/.test(src[i])) i++;
    if (src[i] !== ",") continue;
    i++;
    while (i < src.length && /\s/.test(src[i])) i++;
    if (src[i] !== "{") continue;
    checked.withArgs++;
    // balanced brace scan, skipping strings/templates; start inside the object literal
    i++;
    let depth = 1;
    let keys = [];
    let topKey = "";
    let mode = "key";
    for (; i < src.length; i++) {
      const c = src[i];
      if (c === '"' || c === "'" || c === "`") {
        const q = c;
        i++;
        while (i < src.length && src[i] !== q) {
          if (src[i] === "\\") i++;
          i++;
        }
        if (mode === "key") topKey += q + "…" + q;
        continue;
      }
      if (c === "{" || c === "(" || c === "[") depth++;
      if (c === "}" || c === ")" || c === "]") {
        depth--;
        if (depth === 0) break;
      }
      if (depth !== 1) continue;
      if (depth === 1 && mode === "key") {
        if (c === ":") {
          keys.push(topKey.trim());
          mode = "value";
          topKey = "";
        } else if (c === ",") {
          if (topKey.trim()) keys.push(topKey.trim()); // shorthand
          topKey = "";
        } else topKey += c;
      } else if (depth === 1 && mode === "value") {
        if (c === ",") {
          mode = "key";
          topKey = "";
        }
      }
    }
    if (mode === "key" && topKey.trim()) keys.push(topKey.trim());
    keys = keys.map((k) => k.trim().replace(/….*$/, "")).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k));

    const sig = sigs.get(key);
    if (!sig) {
      findings.push({ level: "MISSING-FN", key, file: rel(f), line, keys: keys.join(",") });
      continue;
    }
    if (!sig.params.size) {
      if (keys.length) findings.push({ level: "ARGS-ON-ZERO-PARAM-FN", key, file: rel(f), line, keys: keys.join(","), sql: sig.file });
      continue;
    }
    const unknown = keys.filter((k) => !sig.params.has(k));
    const omitted = [...sig.params].filter((p) => !keys.includes(p));
    if (unknown.length) findings.push({ level: "UNKNOWN-ARG", key, file: rel(f), line, keys: keys.join(","), sql: sig.file, unknown: unknown.join(",") });
    else if (omitted.length) findings.push({ level: "OMITTED-ARG(ok-if-defaulted)", key, file: rel(f), line, keys: keys.join(","), sql: sig.file, omitted: omitted.join(",") });
  }
}

const out = [];
out.push(`# RPC argument-signature check\n\ncall sites scanned: ${checked.sites}; with literal arg objects: ${checked.withArgs}\n`);
const byLevel = {};
for (const f of findings) (byLevel[f.level] ??= []).push(f);
for (const [level, list] of Object.entries(byLevel)) {
  out.push(`\n## ${level} (${list.length})\n`);
  for (const f of list) out.push(`- ${f.key} @ ${f.file}:${f.line}\n  call keys: ${f.keys}\n  ${f.unknown ? `unknown: ${f.unknown}\n  ` : ""}${f.omitted ? `not passed: ${f.omitted}\n  ` : ""}sql: ${f.sql ?? "-"}`);
}
writeFileSync(join(ROOT, ".swarm/tmp/signature-check.md"), out.join("\n") + "\n");
console.log(out.join("\n"));
