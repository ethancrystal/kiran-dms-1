// LANE 4 — response-shape cross-check. Read-only audit script.
// (1) parse app.* SQL functions in supabase/migrations -> returned column names
// (2) find frontend rpc<Type>("fn") call sites and the properties actually read off the result
// (3) report reads that the declared SQL column list cannot satisfy.
//
// Conservative by construction: a "clear" mismatch needs a known SQL column list AND a fully
// known frontend object type at the same level. Everything else goes to the ambiguous list.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const ROOT = process.cwd();
const rel = (p) => relative(ROOT, p).split(sep).join("/");
const walk = (dir, acc = []) => {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next" || name === ".git" || name === ".swarm") continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
};

// ---------------------------------------------------------------- text helpers

/** Blank out comments, keeping every offset and newline intact. */
function stripSqlComments(src) {
  const out = src.split("");
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === "'") {
      i++;
      while (i < n) {
        if (src[i] === "'" && src[i + 1] === "'") {
          i += 2;
          continue;
        }
        if (src[i] === "'") {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (c === "-" && src[i + 1] === "-") {
      while (i < n && src[i] !== "\n") {
        out[i] = " ";
        i++;
      }
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      out[i] = " ";
      out[i + 1] = " ";
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] !== "\n") out[i] = " ";
        i++;
      }
      if (i < n) {
        out[i] = " ";
        out[i + 1] = " ";
        i += 2;
      }
      continue;
    }
    i++;
  }
  return out.join("");
}

function stripTsComments(src) {
  const out = src.split("");
  let i = 0;
  const n = src.length;
  let quote = null;
  while (i < n) {
    const c = src[i];
    if (quote) {
      if (c === "\\") {
        i += 2;
        continue;
      }
      if (c === quote) quote = null;
      i++;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      quote = c;
      i++;
      continue;
    }
    if (c === "/" && src[i + 1] === "/") {
      while (i < n && src[i] !== "\n") {
        out[i] = " ";
        i++;
      }
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      out[i] = " ";
      out[i + 1] = " ";
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] !== "\n") out[i] = " ";
        i++;
      }
      if (i < n) {
        out[i] = " ";
        out[i + 1] = " ";
        i += 2;
      }
      continue;
    }
    i++;
  }
  return out.join("");
}

const lineAt = (src, idx) => {
  let line = 1;
  for (let i = 0; i < idx && i < src.length; i++) if (src[i] === "\n") line++;
  return line;
};

/** Split `text` on top-level occurrences of `seps` (respects (), [], {}, <>, strings). */
function splitTopLevel(text, seps) {
  const parts = [];
  let depth = 0;
  let cur = "";
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      cur += c;
      if (c === "\\" && i + 1 < text.length) {
        cur += text[i + 1];
        i++;
        continue;
      }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      quote = c;
      cur += c;
      continue;
    }
    if (c === "(" || c === "[" || c === "{" || c === "<") depth++;
    if (c === ")" || c === "]" || c === "}" || c === ">") depth = Math.max(0, depth - 1);
    if (depth === 0 && seps.includes(c)) {
      parts.push(cur);
      cur = "";
      continue;
    }
    cur += c;
  }
  parts.push(cur);
  return parts;
}

/** Index just past the bracket that closes the one at `open`. */
function matchBracket(src, open) {
  const pairs = { "(": ")", "[": "]", "{": "}" };
  const close = pairs[src[open]];
  let depth = 0;
  let quote = null;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === "\\") {
        i++;
        continue;
      }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      quote = c;
      continue;
    }
    if (c === src[open]) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

// ---------------------------------------------------------------- (1) SQL side

const TABLE_COLUMNS = new Map(); // "schema.table" -> [cols]
const SQL_FUNCS = new Map(); // "schema.name" -> { cols, file, line, kind, lastFile, lastLine }

function parseTableColumns(sql) {
  const re = /create\s+table\s+(?:if\s+not\s+exists\s+)?([\w$]+)\.([\w$]+)\s*\(/gi;
  for (const m of sql.matchAll(re)) {
    const open = m.index + m[0].length - 1;
    const end = matchBracket(sql, open);
    if (end < 0) continue;
    const body = sql.slice(open + 1, end - 1);
    const cols = [];
    for (const raw of splitTopLevel(body, [",", "\n"])) {
      const item = raw.trim();
      if (!item) continue;
      if (/^(constraint|primary|unique|foreign|check|exclude|like)\b/i.test(item)) continue;
      const cm = item.match(/^"?([\w$]+)"?\s+/);
      if (cm) cols.push(cm[1]);
    }
    TABLE_COLUMNS.set(`${m[1].toLowerCase()}.${m[2].toLowerCase()}`, cols);
  }
}

// postgres type names that mean "scalar"
const SCALAR_TYPES = new Set([
  "text","uuid","int","int2","int4","int8","integer","bigint","smallint","numeric","boolean","bool",
  "date","time","timetz","timestamp","timestamptz","json","jsonb","bytea","void","record","trigger",
  "double precision","real","float8","float4","varchar","character varying","money","interval","name",
]);

function parseReturnsTableCols(sql, from) {
  const raw = sql.slice(from, Math.min(sql.length, from + 4000));
  const m = raw.match(/returns\s+table\s*\(/i);
  if (!m) return null;
  const open = from + m.index + m[0].length - 1;
  const end = matchBracket(sql, open);
  if (end < 0) return null;
  const body = sql.slice(open + 1, end - 1);
  const cols = [];
  for (const raw2 of splitTopLevel(body, [","])) {
    const item = raw2.trim();
    if (!item) continue;
    const cm = item.match(/^"?([\w$]+)"?\s*([\s\S]*)$/);
    if (cm) cols.push(cm[1]);
  }
  return cols;
}

function parseSqlFunctions() {
  const files = walk(join(ROOT, "supabase", "migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));
  const defs = [];
  for (const f of files) {
    const src = stripSqlComments(readFileSync(f, "utf8"));
    parseTableColumns(src);
    const re = /create\s+(?:or\s+replace\s+)?function\s+([a-z_][\w$]*)\s*\.\s*([a-z_][\w$]*)\s*\(/gi;
    for (const m of src.matchAll(re)) {
      const open = m.index + m[0].length - 1;
      const end = matchBracket(src, open);
      if (end < 0) continue;
      let cols = parseReturnsTableCols(src, end);
      let kind = cols ? "table" : null;
      if (!cols) {
        const head = src.slice(end, Math.min(src.length, end + 600));
        const rm = head.match(/returns\s+(setof\s+)?([a-z_][\w$]*)\s*(?:\.\s*([a-z_][\w$]*))?/i);
        if (rm) {
          const target = (rm[3] ? `${rm[2]}.${rm[3]}` : rm[2]).toLowerCase();
          if (rm[1] || TABLE_COLUMNS.has(target)) {
            const tcols = TABLE_COLUMNS.get(target);
            if (tcols) {
              cols = tcols;
              kind = "composite";
            }
          }
        }
      }
      defs.push({
        key: `${m[1].toLowerCase()}.${m[2].toLowerCase()}`,
        cols,
        kind,
        file: rel(f),
        line: lineAt(src, m.index),
      });
    }
  }
  // last definition wins (migrations are forward-only)
  for (const d of defs) SQL_FUNCS.set(d.key, d);
  return defs;
}

// ---------------------------------------------------------------- (2) TS types

const TS_FILES = walk(join(ROOT, "apps", "web"))
  .filter((f) => /\.(ts|tsx)$/.test(f))
  .filter((f) => !/\.(test|spec)\.(ts|tsx)$/.test(f))
  .filter((f) => !/[\\/](e2e|node_modules|\.next)[\\/]/.test(f));

const FILE_TYPES = new Map(); // absPath -> Map(name -> { text, line })
const FILE_IMPORTS = new Map(); // absPath -> Map(localName -> { spec, name })

function parseImports(src, file) {
  const map = new Map();
  for (const m of src.matchAll(/import\s+(?:type\s+)?\{([\s\S]*?)\}\s*from\s*["']([^"']+)["']/g)) {
    for (const raw of m[1].split(",")) {
      const item = raw.trim().replace(/^type\s+/, "");
      if (!item) continue;
      const as = item.split(/\s+as\s+/);
      const name = as[0].trim();
      const local = (as[1] ?? as[0]).trim();
      if (!/^[\w$]+$/.test(local)) continue;
      map.set(local, { spec: m[2], name });
    }
  }
  FILE_IMPORTS.set(file, map);
}

function parseTypeAliases(src, file) {
  const map = new Map();
  const re = /(?:^|\n)\s*(?:export\s+)?(?:declare\s+)?type\s+([A-Za-z_$][\w$]*)\s*(<[^>]*>)?\s*=\s*/g;
  for (const m of src.matchAll(re)) {
    const start = m.index + m[0].length;
    // scan to the top-level `;` or the end of the balanced expression
    let depth = 0;
    let i = start;
    for (; i < src.length; i++) {
      const c = src[i];
      if (c === "{" || c === "(" || c === "[" || c === "<") depth++;
      else if (c === "}" || c === ")" || c === "]" || c === ">") depth--;
      else if (c === ";" && depth <= 0) break;
      else if (c === "\n" && depth <= 0) {
        // a newline ends the alias only when the next non-space char starts a statement
        const rest = src.slice(i + 1);
        if (/^\s*(?:\/\/|\/\*|(?:export\s+)?(?:type|const|function|interface|class|import)\b)/.test(rest)) break;
      }
    }
    map.set(m[1], { text: src.slice(start, i).trim(), line: lineAt(src, start) });
  }
  return map;
}

for (const f of TS_FILES) {
  const src = readFileSync(f, "utf8");
  parseImports(src, f);
  FILE_TYPES.set(f, parseTypeAliases(src, f));
}

// ---- type model

const SCALARS = new Set(["string", "number", "boolean", "null", "undefined", "unknown", "any", "void", "never"]);

function resolveModule(spec, fromFile) {
  let base;
  if (spec.startsWith("@/")) base = join(ROOT, "apps", "web", spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(fromFile), spec);
  else return null;
  const candidates = [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")];
  for (const c of candidates) {
    if (TS_FILES.includes(c)) return c;
  }
  return null;
}

function lookupType(name, fromFile, seen = new Set()) {
  const key = `${fromFile}::${name}`;
  if (seen.has(key)) return null;
  seen.add(key);
  const own = FILE_TYPES.get(fromFile);
  if (own?.has(name)) return { ...own.get(name), file: fromFile };
  const imp = FILE_IMPORTS.get(fromFile)?.get(name);
  if (imp) {
    const target = resolveModule(imp.spec, fromFile);
    if (target) {
      const t = FILE_TYPES.get(target)?.get(imp.name);
      if (t) return { ...t, file: target };
    }
  }
  return null;
}

/** Parse a TS type expression into a node. */
function parseTypeExpr(text, file) {
  let t = text.trim().replace(/;$/, "").trim();
  while (t.startsWith("(") && matchBracket(t, 0) === t.length) t = t.slice(1, -1).trim();
  const union = splitTopLevel(t, ["|"]).map((s) => s.trim()).filter(Boolean);
  if (union.length > 1) return { kind: "union", members: union.map((u) => parseTypeExpr(u, file)) };
  const inter = splitTopLevel(t, ["&"]).map((s) => s.trim()).filter(Boolean);
  if (inter.length > 1) return { kind: "intersection", members: inter.map((s) => parseTypeExpr(s, file)) };
  const arr = t.match(/^(?:Array\s*<([\s\S]+)>|(?!.*=>)([\s\S]+)\[\]|ReadonlyArray\s*<([\s\S]+)>)$/);
  if (arr) return { kind: "array", elem: parseTypeExpr(arr[1] ?? arr[2] ?? arr[3], file) };
  if (t.startsWith("{")) return parseObjectLiteral(t, file);
  if (t.startsWith("[")) return { kind: "unknown" };
  if (/^Record\s*</.test(t) || /^Partial\s*</.test(t) || /^Pick\s*</ || /^Omit\s*</)
    return { kind: "unknown" };
  if (SCALARS.has(t)) return { kind: "scalar", name: t };
  if (/^["'`]/.test(t)) return { kind: "scalar", name: "literal" };
  if (/^-?\d/.test(t)) return { kind: "scalar", name: "number" };
  if (/^\([\s\S]*\)\s*=>/.test(t)) return { kind: "unknown" };
  const refm = t.match(/^([A-Za-z_$][\w$]*)(?:\s*<[\s\S]*>)?$/);
  if (refm) return { kind: "ref", name: refm[1], from: file };
  return { kind: "unknown" };
}

function parseObjectLiteral(text, file) {
  const end = matchBracket(text, 0);
  const body = text.slice(1, end > 0 ? end - 1 : text.length);
  const fields = new Map();
  for (const raw of splitTopLevel(body, [";", "\n", ","])) {
    const item = raw.trim().replace(/,$/, "").trim();
    if (!item || item.startsWith("//")) continue;
    const m = item.match(/^(?:readonly\s+)?(?:\[[^\]]+\]\s*:)?["']?([A-Za-z_$][\w$]*)["']?\??\s*:\s*([\s\S]+)$/);
    if (!m) continue;
    fields.set(m[1], parseTypeExpr(m[2], file));
  }
  return { kind: "object", fields, file };
}

const nodeCache = new Map();
function deref(node, depth = 0) {
  if (!node || depth > 8) return node ?? { kind: "unknown" };
  if (node.kind === "ref") {
    const t = lookupType(node.name, node.from);
    if (!t) return { kind: "unknown", refName: node.name };
    const key = `${t.file}::${t.line}::${node.name}`;
    if (nodeCache.has(key)) return nodeCache.get(key);
    const parsed = parseTypeExpr(t.text, t.file);
    nodeCache.set(key, parsed);
    return deref(parsed, depth + 1);
  }
  if (node.kind === "union") {
    const real = node.members.filter((m) => !(m.kind === "scalar" && (m.name === "null" || m.name === "undefined")));
    if (real.length === 1) return deref(real[0], depth + 1);
    return node;
  }
  if (node.kind === "intersection") {
    const fields = new Map();
    let known = true;
    for (const m of node.members) {
      const d = deref(m, depth + 1);
      if (d.kind !== "object") {
        if (d.kind === "unknown") known = false;
        continue;
      }
      for (const [k, v] of d.fields) fields.set(k, v);
    }
    return { kind: "object", fields, partial: !known };
  }
  return node;
}

// ---------------------------------------------------------------- (3) call sites

const CALLS = []; // { fn, schema, typeText, file, line, index, binding }
const SITES = []; // for diagnostics

const RPC_HELPERS = [
  { name: "storefrontRpc", schema: "storefront" },
  { name: "vaultRpc", schema: "vault_api" },
  { name: "rpc", schema: "app" },
  { name: "useRpcRead", schema: "app" },
];

function readTypeParam(src, i) {
  // src[i] === "<"
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (c === "<") depth++;
    else if (c === ">") {
      depth--;
      if (depth === 0) return { text: src.slice(i + 1, j), end: j + 1 };
    }
  }
  return null;
}

/** Resolve which variable holds the result of a call at `callStart`. */
function findBinding(src, callStart, callEnd, file) {
  const before = src.slice(Math.max(0, callStart - 600), callStart);
  // a) const x = await rpc<...>(...)
  let m = before.match(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:await\s+)?$/);
  if (m) return { kind: "var", name: m[1] };
  // b) destructuring: const { a, b } = await rpc(...)
  m = before.match(/(?:const|let|var)\s*\{([^}]*)\}\s*=\s*(?:await\s+)?$/);
  if (m) return { kind: "destructure", names: m[1].split(",").map((s) => s.trim().split(":")[0].trim()) };
  // c) const x = useRpcRead<T>(...) is caught by (a)
  // d) setX( ... await rpc(...) ) -> the useState variable whose setter this is
  m = before.match(/([A-Za-z_$][\w$]*)\(\s*(?:async\s*)?$/);
  const setter = m?.[1];
  if (setter && /^set[A-Z]/.test(setter)) {
    const all = src;
    const re = new RegExp(
      `const\\s*\\[\\s*([A-Za-z_$][\\w$]*)\\s*,\\s*${setter}\\s*\\]\\s*=\\s*useState\\s*<`,
      "g",
    );
    const hit = all.match(re);
    if (hit) {
      const nameM = hit[hit.length - 1].match(/\[\s*([A-Za-z_$][\w$]*)/);
      if (nameM) return { kind: "var", name: nameM[1], via: setter };
    }
    return { kind: "unknown", why: `setter ${setter} with no matching useState` };
  }
  // e) Promise.all destructuring: const [a, b] = await Promise.all([ rpc, rpc ])
  const paIdx = before.lastIndexOf("Promise.all");
  if (paIdx >= 0) {
    const open = before.indexOf("[", paIdx);
    if (open >= 0) {
      const inner = before.slice(open + 1);
      const idx = splitTopLevel(inner, [","]).length - 1;
      const dm = before.slice(0, paIdx).match(/(?:const|let|var)\s*\[([^\]]*)\]\s*=\s*(?:await\s+)?$/);
      if (dm) {
        const names = dm[1].split(",").map((s) => s.trim());
        if (names[idx]) return { kind: "var", name: names[idx] };
      }
    }
  }
  // f) property assignment: obj.field = await rpc(...)
  return { kind: "unknown" };
}

function collectCallSites() {
  for (const f of TS_FILES) {
    const src = stripTsComments(readFileSync(f, "utf8"));
    for (const helper of RPC_HELPERS) {
      const re = new RegExp(`\\b${helper.name}\\s*(<|\\()`, "g");
      for (const m of src.matchAll(re)) {
        const at = m.index + m[0].length - 1;
        let typeText = null;
        let cursor = at;
        if (src[at] === "<") {
          const tp = readTypeParam(src, at);
          if (!tp) continue;
          typeText = tp.text.trim();
          cursor = tp.end;
        }
        while (/\s/.test(src[cursor])) cursor++;
        if (src[cursor] !== "(") continue;
        const close = matchBracket(src, cursor);
        if (close < 0) continue;
        const argHead = src.slice(cursor + 1, Math.min(close, cursor + 300));
        const sm = argHead.match(/^\s*["']([\w$]+)["']/);
        if (!sm) continue; // dynamic name: can't attribute
        const binding = findBinding(src, m.index, close, f);
        CALLS.push({
          fn: sm[1],
          schema: helper.schema,
          helper: helper.name,
          typeText,
          file: f,
          line: lineAt(src, m.index),
          index: m.index,
          binding,
        });
      }
    }
  }
}

// ---------------------------------------------------------------- (4) reads

const CHAIN_METHODS = new Set(["map", "filter", "find", "forEach", "sort", "some", "every", "flatMap", "reduce", "slice"]);

function fieldOf(node, name) {
  const d = deref(node);
  if (d.kind === "object") {
    if (d.fields.has(name)) return d.fields.get(name);
    return { kind: "unknown", missing: true };
  }
  if (d.kind === "union") {
    let found = null;
    for (const m of d.members) {
      const dd = deref(m);
      if (dd.kind === "object" && dd.fields.has(name)) {
        found = dd.fields.get(name);
        break;
      }
    }
    return found ?? { kind: "unknown", missing: true };
  }
  if (d.kind === "array") return { kind: "unknown", missing: true };
  return { kind: "unknown" };
}

/**
 * Walk `symbol` occurrences in src[start,end) and record property reads.
 * Returns { reads: [{ path, name, level, typeKnown, missing, file, line }], params: [...] }
 */
function collectReads(src, file, symbol, type, start, end, out, depth = 0) {
  if (depth > 4) return;
  const re = new RegExp(`(^|[^\\w$.])${symbol.replace(/\$/g, "\\$")}\\b`, "g");
  const slice = src.slice(start, end);
  for (const m of slice.matchAll(re)) {
    const abs = start + m.index + m[0].length;
    walkChain(src, abs, type, file, out, depth);
  }
}

function readIdent(src, i) {
  let j = i;
  while (j < src.length && /[\w$]/.test(src[j])) j++;
  return src.slice(i, j);
}

function walkChain(src, i, type0, file, out, depth) {
  let t = type0;
  let path = "";
  const levelNames = [];
  let guard = 0;
  while (i < src.length && guard++ < 40) {
    // skip whitespace / line breaks inside a chain only when a `.` follows
    let j = i;
    while (j < src.length && (src[j] === " " || src[j] === "\t")) j++;
    if (src[j] === "?" && src[j + 1] === ".") j += 2;
    else if (src[j] === ".") j += 1;
    else break;
    const name = readIdent(src, j);
    if (!name) break;
    i = j + name.length;
    const d = deref(t);
    if (CHAIN_METHODS.has(name)) {
      // method on an array: element type for the callback
      const elem = d.kind === "array" ? d.elem : { kind: "unknown" };
      const rest = src.slice(i, i + 120);
      const lam = rest.match(/^\s*\(\s*(?:[A-Za-z_$][\w$]*\s*)?(?:,\s*([A-Za-z_$][\w$]*))?\s*\)\s*=>/) ||
        rest.match(/^\s*([A-Za-z_$][\w$]*)\s*=>/);
      if (lam && src[i] !== undefined) {
        const callOpen = src.indexOf("(", i);
        const callEnd = callOpen >= 0 ? matchBracket(src, callOpen) : -1;
        const param = lam[1] ?? rest.match(/^\s*\(\s*([A-Za-z_$][\w$]*)/)?.[1];
        if (param && callEnd > 0) {
          collectReads(src, file, param, elem, callOpen, callEnd, out, depth + 1);
        }
        if (callEnd > 0) i = callEnd;
      }
      if (name === "find" || name === "reduce") {
        t = name === "find" ? elem : { kind: "unknown" };
      } else if (name === "slice") {
        t = d.kind === "array" ? d : { kind: "unknown" };
      } else {
        t = { kind: "array", elem };
      }
      continue;
    }
    // a real property read
    if (name === "length" && (d.kind === "array" || d.kind === "object")) {
      out.reads.push({ path: `${path}.length`, name, level: levelNames.length, missing: false, known: true, file, line: lineAt(src, i) });
      t = { kind: "scalar" };
      continue;
    }
    const scalarish = d.kind === "scalar";
    if (d.kind === "object" || d.kind === "union") {
      const f = fieldOf(d, name);
      const missing = f.missing === true;
      out.reads.push({
        path: `${path}.${name}`,
        name,
        level: levelNames.length,
        missing,
        known: true,
        parentKnown: d.kind === "object" && !d.partial,
        file,
        line: lineAt(src, i),
        parentFields: d.kind === "object" ? [...d.fields.keys()] : undefined,
      });
      t = f;
    } else if (scalarish) {
      // e.g. `name.toUpperCase()` — a scalar method, not a field
      t = { kind: "unknown" };
    } else {
      out.reads.push({ path: `${path}.${name}`, name, level: levelNames.length, missing: false, known: false, file, line: lineAt(src, i) });
      t = { kind: "unknown" };
    }
    path += `.${name}`;
    levelNames.push(name);
  }
}

/** Find the TS type bound to a call site's result. */
function typeOfCall(call) {
  if (call.helper === "useRpcRead") {
    if (!call.typeText) return null;
    return {
      kind: "object",
      fields: new Map([
        ["data", parseTypeExpr(call.typeText, call.file)],
        ["loading", { kind: "scalar", name: "boolean" }],
        ["error", { kind: "scalar", name: "string" }],
      ]),
      file: call.file,
    };
  }
  if (!call.typeText) return null;
  return parseTypeExpr(call.typeText, call.file);
}

// ---------------------------------------------------------------- main

parseSqlFunctions();
collectCallSites();

const fnCounts = new Map();
for (const c of CALLS) {
  if (c.schema !== "app") continue;
  fnCounts.set(c.fn, (fnCounts.get(c.fn) ?? 0) + 1);
}
const top40 = [...fnCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 40).map((e) => e[0]);
const inScope = new Set(top40);

const results = [];
const diagnostics = { noSql: [], noType: [], noBinding: [], untyped: [], sites: 0 };

for (const call of CALLS) {
  if (call.schema !== "app" || !inScope.has(call.fn)) continue;
  diagnostics.sites++;
  const sql = SQL_FUNCS.get(`app.${call.fn}`);
  if (!sql || !sql.cols) {
    diagnostics.noSql.push(rel(call.file) + ":" + call.line + " " + call.fn);
    continue;
  }
  const type = typeOfCall(call);
  if (!type) {
    diagnostics.untyped.push(`${rel(call.file)}:${call.line} ${call.fn}`);
    continue;
  }
  if (call.binding.kind === "unknown") {
    diagnostics.noBinding.push(`${rel(call.file)}:${call.line} ${call.fn}`);
    continue;
  }
  const src = stripTsComments(readFileSync(call.file, "utf8"));
  const out = { reads: [] };
  if (call.binding.kind === "var") {
    collectReads(src, call.file, call.binding.name, type, 0, src.length, out);
  } else if (call.binding.kind === "destructure") {
    const d = deref(type);
    for (const n of call.binding.names) {
      if (!n || n === "...") continue;
      if (d.kind === "object") {
        out.reads.push({
          path: n,
          name: n,
          level: 0,
          missing: !d.fields.has(n),
          known: true,
          parentKnown: true,
          file: call.file,
          line: call.line,
        });
      }
    }
  }
  results.push({ call, sql, type: deref(type), reads: out.reads });
}

// classify
const clear = [];
const ambiguous = [];
const seenClear = new Set();
for (const r of results) {
  const cols = new Set(r.sql.cols);
  const parentIsArray = r.type.kind === "array";
  for (const read of r.reads) {
    if (!read.known) continue;
    const key = `${rel(read.file)}:${read.line}:${read.name}`;
    if (read.level === 0 && read.missing && read.parentKnown) {
      if (seenClear.has(key)) continue;
      seenClear.add(key);
      clear.push({
        fn: r.call.fn,
        read,
        sql: r.sql,
        feType: r.type,
        cols: r.sql.cols,
        array: parentIsArray,
        callLine: r.call.line,
        callFile: rel(r.call.file),
      });
    } else if (read.missing) {
      ambiguous.push({
        fn: r.call.fn,
        read,
        sql: r.sql,
        reason: read.level === 0 ? "parent type only partly known" : "nested level (jsonb or nested object) — SQL declares only the column",
      });
    }
  }
}

// ---- report

const lines = [];
const p = (s = "") => lines.push(s);
p("# LANE 4 — response-shape cross-check (D1)");
p("");
p(`Generated ${new Date().toISOString().slice(0, 19)}Z by \`.swarm/tmp/lane4-shapes.mjs\` (read-only).`);
p("");
p("Method: parse every `create function` in `supabase/migrations/*.sql`, take the last definition of each");
p("function (migrations are forward-only), read its declared `returns table (...)` column list (or, for");
p("`returns setof <table>`, the table's columns). On the frontend, find `rpc<Type>(...)` /");
p("`useRpcRead<Type>(...)` sites, resolve `<Type>` through local aliases and `@/lib` imports, follow the");
p("variable that receives the result (including `map((row) => ...)` callbacks), and compare each property");
p("read with the declared column list. Only app.* functions in the top 40 by call-site count are checked.");
p("");
p("Conservative rule: a **clear mismatch** needs (a) a declared SQL column list and (b) a fully known");
p("frontend object type at the same level. Reads one level down (inside a `jsonb` column, or a nested");
p("object) are listed separately as ambiguous, because SQL declares only the column, not its shape.");
p("");
p("## Counts");
p("");
p(`- app.* functions called by the frontend: ${fnCounts.size}`);
p(`- functions checked (top 40 by call-site count): ${top40.length}`);
p(`- call sites inside those functions: ${diagnostics.sites}`);
p(`- call sites with a known SQL column list: ${results.length}`);
p(`- **clear mismatches: ${clear.length}**`);
p(`- ambiguous reads: ${ambiguous.length}`);
p("");
p("### Top 40 functions and their call-site counts");
p("");
p("| # | function | call sites | SQL returns | declared columns |");
p("|---|---|---|---|---|");
top40.forEach((fn, i) => {
  const sql = SQL_FUNCS.get(`app.${fn}`);
  p(`| ${i + 1} | \`app.${fn}\` | ${fnCounts.get(fn)} | ${sql ? sql.kind ?? "scalar/composite-unknown" : "**no definition**"} | ${sql?.cols ? sql.cols.length : "—"} |`);
});
p("");

p("## Clear mismatches");
p("");
if (clear.length === 0) p("_None._");
for (const c of clear) {
  p(`### \`app.${c.fn}\` — frontend reads \`${c.read.path}\`, SQL does not return it`);
  p("");
  p(`- frontend: \`${rel(c.read.file)}:${c.read.line}\` (call at \`${c.callFile}:${c.callLine}\`)`);
  p(`- SQL: \`${c.sql.file}:${c.sql.line}\` returns ${c.array ? "a set of rows with" : "a row with"} columns: ${c.cols.map((x) => "`" + x + "`").join(", ")}`);
  p(`- effect: the property is \`undefined\` at runtime (TypeScript cannot see this: the type is hand-written, not generated)`);
  p("");
}

p("## Ambiguous / not verifiable");
p("");
if (ambiguous.length === 0) p("_None._");
for (const a of ambiguous.slice(0, 60)) {
  p(`- \`app.${a.fn}\` reads \`${a.read.path || a.read.name}\` at \`${rel(a.read.file)}:${a.read.line}\` — ${a.reason}`);
}
p("");
if (diagnostics.untyped.length) {
  p("## Call sites skipped — no type parameter (unverifiable)");
  p("");
  for (const u of diagnostics.untyped) p(`- ${u}`);
  p("");
}
if (diagnostics.noBinding.length) {
  p("## Call sites skipped — result not assigned to a resolvable variable");
  p("");
  for (const u of diagnostics.noBinding) p(`- ${u}`);
  p("");
}
if (diagnostics.noSql.length) {
  p("## Skipped — no SQL definition with a declared column list");
  p("");
  for (const u of diagnostics.noSql) p(`- ${u}`);
  p("");
}

writeFileSync(join(ROOT, ".swarm", "tmp", "lane4-shapes.md"), lines.join("\n"));

// console summary for iteration
console.log(`app fns called: ${fnCounts.size}; checked: ${top40.length}; sites in scope: ${diagnostics.sites}`);
console.log(`sites with sql+type+binding: ${results.length}`);
console.log(`clear: ${clear.length}; ambiguous: ${ambiguous.length}`);
console.log(`no sql cols: ${diagnostics.noSql.length}; untyped: ${diagnostics.untyped.length}; unbound: ${diagnostics.noBinding.length}`);
console.log("--- clear ---");
for (const c of clear) console.log(`${c.fn} :: read ${c.read.path} at ${rel(c.read.file)}:${c.read.line} (call ${c.callLine}) vs ${c.sql.file}:${c.sql.line} cols=${c.cols.join(",")}`);
console.log("--- skipped no sql (first 15) ---");
console.log(diagnostics.noSql.slice(0, 15).join("\n"));
console.log("--- unbound (first 15) ---");
console.log(diagnostics.noBinding.slice(0, 15).join("\n"));
console.log("--- untyped (first 15) ---");
console.log(diagnostics.untyped.slice(0, 15).join("\n"));
