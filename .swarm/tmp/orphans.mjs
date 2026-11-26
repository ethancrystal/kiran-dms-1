// Scratch: find SQL functions with no frontend caller and no internal SQL caller (true orphans).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const walk = (d, a = []) => {
  for (const n of readdirSync(d)) {
    if (["node_modules", ".git", ".next"].includes(n)) continue;
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p, a);
    else a.push(p);
  }
  return a;
};

const sql = walk("supabase")
  .filter((f) => f.endsWith(".sql"))
  .map((f) => ({ f, s: readFileSync(f, "utf8") }));
const fe = walk("apps/web")
  .filter((f) => /\.(ts|tsx)$/.test(f))
  .map((f) => readFileSync(f, "utf8"))
  .join("\n");

const fns = new Map();
for (const { f, s } of sql) {
  for (const m of s.matchAll(/create\s+(?:or\s+replace\s+)?function\s+([\w]+)\.([\w]+)/gi)) fns.set(`${m[1]}.${m[2]}`, f);
}

const quoted = (name) => fe.includes(`"${name}"`) || fe.includes(`'${name}'`);
const orphans = [];
const internalOnly = [];
for (const [key, file] of fns) {
  const name = key.split(".")[1];
  if (quoted(name)) continue;
  let uses = 0;
  for (const { s } of sql) {
    const re = new RegExp(`\\b${name}\\s*\\(`, "g");
    uses += (s.match(re) || []).length;
  }
  if (uses <= 1) orphans.push(`${key}  (${file})`);
  else internalOnly.push(`${key}  internal-uses=${uses - 1}`);
}
console.log(`# Orphan SQL functions: no frontend call, no internal SQL call (${orphans.length})\n`);
console.log(orphans.join("\n"));
console.log(`\n# SQL-only helpers, called inside SQL but never from the app (${internalOnly.length})\n`);
console.log(internalOnly.slice(0, 60).join("\n"));
