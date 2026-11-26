// Scratch audit script: extract frontend data-path calls and database objects, then diff.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const walk = (dir, acc = []) => {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next" || name === ".swarm" || name === ".git") continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
};

const rel = (p) => relative(ROOT, p).split(sep).join("/");

const feFiles = walk(join(ROOT, "apps/web")).filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes(".test."));
const fnCalls = new Map();
const tableReads = new Map();
const add = (map, key, val) => {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(val);
};

for (const f of feFiles) {
  const src = readFileSync(f, "utf8");
  const lines = src.split(/\r?\n/);
  lines.forEach((line, i) => {
    const at = `${rel(f)}:${i + 1}`;
    for (const m of line.matchAll(/\.schema\(\s*["'](\w+)["']\s*\)\s*\.rpc\(\s*["']([\w]+)["']/g)) add(fnCalls, `${m[1]}.${m[2]}`, at);
    for (const m of line.matchAll(/(?<!\.schema\(\s*["']\w+["']\s*\)\s*)\.rpc\(\s*["']([\w]+)["']/g)) add(fnCalls, `app.${m[1]}`, at);
    for (const m of line.matchAll(/\b(rpc|storefrontRpc|vaultRpc)\s*(?:<[^>]*>)?\(\s*["']([\w]+)["']/g)) {
      const schema = m[1] === "storefrontRpc" ? "storefront" : m[1] === "vaultRpc" ? "vault_api" : "app";
      add(fnCalls, `${schema}.${m[2]}`, at);
    }
    for (const m of line.matchAll(/\.from\(\s*["']([\w]+)["']\s*\)/g)) add(tableReads, m[1], at);
  });
}

const migFiles = walk(join(ROOT, "supabase")).filter((f) => f.endsWith(".sql"));
const dbFns = new Map();
const dbTables = new Map();
for (const f of migFiles) {
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(/create\s+(?:or\s+replace\s+)?function\s+([\w]+)\.([\w]+)/gi)) {
    const k = `${m[1]}.${m[2]}`;
    if (!dbFns.has(k)) dbFns.set(k, []);
    dbFns.get(k).push(rel(f));
  }
  for (const m of src.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([\w]+)\.([\w]+)/gi)) dbTables.set(`${m[1]}.${m[2]}`, rel(f));
  for (const m of src.matchAll(/create\s+(?:or\s+replace\s+)?view\s+([\w]+)\.([\w]+)/gi)) dbTables.set(`${m[1]}.${m[2]}`, rel(f));
}

const out = [];
out.push("# Frontend -> DB wiring scan\n");
out.push(`frontend files: ${feFiles.length}; sql files: ${migFiles.length}\n`);

const missing = [];
for (const [key, sites] of [...fnCalls].sort()) if (!dbFns.has(key)) missing.push({ key, sites });
out.push(`\n## RPCs called by the frontend but NOT created in any migration (${missing.length})\n`);
for (const m of missing) out.push(`- ${m.key}  <- ${m.sites.join(", ")}`);

const uncalled = [...dbFns.keys()].sort().filter((k) => !fnCalls.has(k));
out.push(`\n## DB functions with no frontend caller (${uncalled.length})\n`);
for (const k of uncalled) out.push(`- ${k}`);

const badTables = [];
for (const [t, sites] of [...tableReads].sort()) {
  const known = [...dbTables.keys()].some((k) => k === `public.${t}` || k === `public.${t} (view)` || k === `control.${t}` || k === `supplier_vault.${t}` || k === `storefront.${t}`);
  if (!known) badTables.push({ t, sites });
}
out.push(`\n## Tables read by the frontend with no create table/view in migrations (${badTables.length})\n`);
for (const b of badTables) out.push(`- ${b.t}  <- ${b.sites.join(", ")}`);

out.push(`\n## Frontend direct table reads (top 40)\n`);
for (const [t, sites] of [...tableReads].sort((a, b) => b[1].length - a[1].length).slice(0, 40)) out.push(`- ${t}: ${sites.length}`);

out.push(`\n## Frontend RPC call frequency (top 40)\n`);
for (const [k, sites] of [...fnCalls].sort((a, b) => b[1].length - a[1].length).slice(0, 40)) out.push(`- ${k}: ${sites.length}`);

out.push(`\n## All schemas.table/view created\n`);
for (const [k, f] of [...dbTables].sort()) out.push(`- ${k}  (${f})`);

writeFileSync(join(ROOT, ".swarm/tmp/wiring-scan.md"), out.join("\n") + "\n");
console.log(out.join("\n"));
