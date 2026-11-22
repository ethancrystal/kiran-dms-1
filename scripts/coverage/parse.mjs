// Strict parser for docs/coverage/matrix.yaml — the exact subset format the P1-44 matrix uses.
// Exports parseMatrix(text): returns { meta, rows } or throws an Error carrying the file line number.
//
// Subset rules (this parser fully controls the format):
//   - comment lines start with # (blank lines are ignored);
//   - top-level meta lines are 'key: value' before the rows section; meta keys are exactly
//     version, generated, sources, status_words, excluded;
//   - the rows section starts with a line 'rows:';
//   - each row starts with a line '  - id: VALUE' followed by '    key: value' lines;
//   - row keys are exactly: id, domain, requirement, refs, backend, database, frontend,
//     roles, calculations, evidence, status, notes;
//   - values are single-line UTF-8 (no tabs); 'none' marks an empty value.
// Rejected: duplicate ids, missing id/status, unknown or duplicate keys, unknown status words,
// missing required row keys, missing meta keys, empty values, any tab, malformed lines.

export const META_KEYS = ["version", "generated", "sources", "status_words", "excluded"];

export const ROW_KEYS = [
  "id",
  "domain",
  "requirement",
  "refs",
  "backend",
  "database",
  "frontend",
  "roles",
  "calculations",
  "evidence",
  "status",
  "notes",
];

export const STATUS_WORDS = [
  "NOT STARTED",
  "IN PROGRESS",
  "DONE (self-reported)",
  "VERIFIED",
  "BLOCKED",
  "DEFERRED — FUTURE PHASE",
  "N/A",
];

function fail(lineNo, message) {
  throw new Error(`matrix.yaml line ${lineNo}: ${message}`);
}

export function parseMatrix(text) {
  if (text.includes("\t")) throw new Error("matrix.yaml: tab character found (the subset forbids tabs)");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const lines = text.split(/\r?\n/);
  const meta = {};
  const rows = [];
  const seenIds = new Set();
  let inRows = false;
  let row = null;
  let lastRowLine = 0;

  const finishRow = (lineNo) => {
    if (!row) return;
    const missing = ROW_KEYS.filter((k) => !(k in row));
    if (missing.length) fail(lineNo, `row ${row.id || "?"} is missing required keys: ${missing.join(", ")}`);
    if (!row.id.trim()) fail(lineNo, "row has an empty id");
    if (!STATUS_WORDS.includes(row.status)) {
      fail(lineNo, `row ${row.id}: status "${row.status}" is not one of: ${STATUS_WORDS.join(", ")}`);
    }
    if (seenIds.has(row.id)) fail(lineNo, `duplicate row id: ${row.id}`);
    seenIds.add(row.id);
    rows.push(row);
    row = null;
  };

  lines.forEach((rawLine, index) => {
    const lineNo = index + 1;
    const line = rawLine.replace(/\r$/, "");
    if (line.trim() === "" || line.trimStart().startsWith("#")) return;
    if (!inRows) {
      if (line === "rows:") {
        inRows = true;
        return;
      }
      const metaMatch = line.match(/^([a-z_]+): (.*)$/);
      if (!metaMatch) fail(lineNo, `expected a 'key: value' meta line or 'rows:', got: ${line.slice(0, 60)}`);
      if (!META_KEYS.includes(metaMatch[1])) fail(lineNo, `unknown meta key "${metaMatch[1]}"`);
      if (metaMatch[1] in meta) fail(lineNo, `duplicate meta key "${metaMatch[1]}"`);
      meta[metaMatch[1]] = metaMatch[2];
      return;
    }
    const rowStart = line.match(/^ {2}- id: (.*)$/);
    if (rowStart) {
      finishRow(lastRowLine);
      row = { id: rowStart[1] };
      lastRowLine = lineNo;
      return;
    }
    const kv = line.match(/^ {4}([a-z_]+): (.*)$/);
    if (!kv) fail(lineNo, `inside rows: expected '  - id: ...' or '    key: value', got: ${line.slice(0, 60)}`);
    if (!row) fail(lineNo, `row key "${kv[1]}" appears before any '  - id:' row start`);
    if (!ROW_KEYS.includes(kv[1])) fail(lineNo, `unknown row key "${kv[1]}" in row ${row.id}`);
    if (kv[1] in row) fail(lineNo, `duplicate row key "${kv[1]}" in row ${row.id}`);
    if (!kv[2].trim()) fail(lineNo, `row ${row.id}: key "${kv[1]}" has an empty value (use 'none')`);
    row[kv[1]] = kv[2];
    lastRowLine = lineNo;
  });

  finishRow(lastRowLine);
  if (!inRows) throw new Error('matrix.yaml: no "rows:" section found');
  for (const key of META_KEYS) {
    if (!(key in meta)) throw new Error(`matrix.yaml: meta key "${key}" is missing`);
  }
  return { meta, rows };
}
