import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
const root = process.argv[2];
const appDir = join(root, "apps/web/app");
function walk(dir, out = []) { for (const e of readdirSync(dir,{withFileTypes:true})) { const p=join(dir,e.name); e.isDirectory()?walk(p,out):out.push(p);} return out; }
const pages = walk(appDir).filter(f=>f.endsWith("page.tsx")).map(f=>{
  const rel = relative(appDir,f).replace(/\\/g,"/").replace(/\/?page\.tsx$/,"");
  const url = "/" + rel.split("/").filter(s=>!/^\(.*\)$/.test(s)).join("/");
  return { file: relative(root,f).replace(/\\/g,"/"), url: url.replace(/\/$/,"") || "/" };
}).sort((a,b)=>a.url.localeCompare(b.url));
const specs = [...walk(join(root,"apps/web/e2e")),...walk(join(root,"apps/web/e2e-stack"))].filter(f=>f.endsWith(".spec.ts")).map(f=>({name:relative(root,f).replace(/\\/g,"/"),text:readFileSync(f,"utf8")}));
const dbTests = walk(join(root,"supabase/tests")).filter(f=>f.endsWith(".test.ts"));
for (const p of pages) {
  const lit = p.url.replace(/[.*+?^${}()|[\]\\]/g,"\\$&").replace(/\//g,"\\/");
  const re = new RegExp("[\"'`]" + lit + "(?:[\"'`/?$]|\\$\\{)");
  const hits = specs.filter(s=>re.test(s.text)).map(s=>s.name.split("/").pop());
  console.log(`${p.url}\t${[...new Set(hits)].sort().join(",")}\t${p.file}`);
}
