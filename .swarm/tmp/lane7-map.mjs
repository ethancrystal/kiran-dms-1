import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const appDir = join(root, "apps/web/app");

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = walk(appDir);
const pages = files
  .filter((f) => f.endsWith("page.tsx"))
  .map((f) => {
    const rel = relative(appDir, f).replace(/\\/g, "/").replace(/\/?page\.tsx$/, "");
    const url = "/" + rel.split("/").filter((s) => !/^\(.*\)$/.test(s)).join("/");
    return { file: relative(root, f).replace(/\\/g, "/"), url: url === "/" ? "/" : url.replace(/\/$/, "") };
  })
  .sort((a, b) => a.url.localeCompare(b.url));

const specs = files
  .filter((f) => /\.spec\.ts$/.test(f))
  .map((f) => ({ name: relative(root, f).replace(/\\/g, "/"), text: readFileSync(f, "utf8") }));

for (const p of pages) {
  const lit = p.url.replace(/\//g, "\\/");
  const re = new RegExp(`["'\`]${lit}(?:["'\`/?$]|\\$\\{)`, "g");
  const hits = specs.filter((s) => re.test(s.text)).map((s) => s.name.split("/").pop());
  // reset lastIndex state by re-creating
  console.log(JSON.stringify({ url: p.url, file: p.file, specs: [...new Set(hits)].sort() }));
}
