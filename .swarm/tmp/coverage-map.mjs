// Scratch: map app pages to automated tests by route string.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const walk = (d, a = []) => {
  for (const n of readdirSync(d)) {
    if (["node_modules", ".git", ".next", ".swarm"].includes(n)) continue;
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p, a);
    else a.push(p);
  }
  return a;
};
const rel = (p) => relative(".", p).split(sep).join("/");

const pages = walk("apps/web/app").filter((f) => /page\.tsx$/.test(f));
const tests = walk(".").filter((f) => /\.(spec|test)\.(ts|tsx)$/.test(f) && !f.includes("node_modules"));
const testText = tests.map((f) => ({ f: rel(f), s: readFileSync(f, "utf8") }));

const routes = pages.map((p) => {
  // apps/web/app/office/(shell)/orders/[id]/page.tsx -> /office/orders/[id] (and a loose prefix)
  let r = p.replace(/^apps\/web\/app/, "").replace(/\/page\.tsx$/, "").replace(/\(shell\)\//g, "").replace(/\(shell\)/g, "");
  r = r || "/";
  return { file: rel(p), route: r };
});

const out = [];
out.push(`# Page -> test coverage map\n\npages: ${pages.length}; test files: ${tests.length}\n`);
const uncovered = [];
for (const { file, route } of routes.sort((a, b) => a.route.localeCompare(b.route))) {
  const needle = route.replace(/\/\[[^\]]+\]/g, "/[");
  const hits = testText.filter((t) => t.s.includes(needle) || t.s.includes(route)).map((t) => t.f);
  if (hits.length) out.push(`- ${route}  (${file})\n  tests: ${[...new Set(hits)].join(", ")}`);
  else {
    uncovered.push({ route, file });
    out.push(`- ${route}  (${file})  ** NO TEST MENTIONS THIS ROUTE **`);
  }
}
out.push(`\n## Uncovered routes (${uncovered.length}/${routes.length})\n`);
for (const u of uncovered) out.push(`- ${u.route}  (${u.file})`);

// list test files with one-line intent (first comment line or describe title)
out.push(`\n## Test files\n`);
for (const t of testText) {
  const m = t.s.match(/describe\(\s*["'`]([^"'`]+)/) ?? t.s.match(/test\(\s*["'`]([^"'`]+)/);
  out.push(`- ${t.f}  ::  ${m ? m[1] : "(no describe)"}`);
}
console.log(out.join("\n"));
