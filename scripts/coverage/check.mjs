#!/usr/bin/env node
// Coverage matrix checker (P1-44, Phase B of the frontend-alignment plan).
// Run from the repository root: node scripts/coverage/check.mjs
// Exit 0 with a one-line summary when the matrix is valid; exit 1 with one message per violation.
// Dependency-free node; no database, no network.
//
// Checks:
//   - parse errors (strict subset parser, with file line numbers);
//   - every docs/03-requirements.md ID of the form [A-Z]{2,5}-[0-9]{1,3} (deduplicated) appears
//     exactly once as a row id OR is listed in meta.excluded; anything in neither is reported,
//     as is an ID both row and excluded;
//   - status words are legal (the parser enforces the same list; re-checked here);
//   - DONE (self-reported) and VERIFIED rows: evidence 'none' forbidden, every evidence item is
//     'path | test name' with a non-empty test name and a path that exists on disk;
//   - BLOCKED rows cite a B-number in notes; DEFERRED — FUTURE PHASE rows cite their dependency;
//   - route completeness: every page.tsx under apps/web/app (node_modules skipped) appears in at
//     least one row's frontend value.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseMatrix, STATUS_WORDS } from "./parse.mjs";

const MATRIX = "docs/coverage/matrix.yaml";
const DOC03 = "docs/03-requirements.md";
const ID_RE = /[A-Z]{2,5}-[0-9]{1,3}/g;
const STRONG_STATUSES = ["DONE (self-reported)", "VERIFIED"];

const violations = [];
const v = (message) => violations.push(message);

let meta;
let rows;
try {
  ({ meta, rows } = parseMatrix(readFileSync(MATRIX, "utf8")));
} catch (error) {
  console.error(`coverage matrix parse error: ${error.message}`);
  process.exit(1);
}

for (const row of rows) {
  if (!STATUS_WORDS.includes(row.status)) v(`${row.id}: status "${row.status}" is not a legal status word`);
}

const doc03 = readFileSync(DOC03, "utf8");
const docIds = [...new Set(doc03.match(ID_RE) || [])];
const excluded = new Set(
  meta.excluded
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);
const rowCountById = new Map();
for (const row of rows) rowCountById.set(row.id, (rowCountById.get(row.id) || 0) + 1);

for (const id of docIds) {
  const count = rowCountById.get(id) || 0;
  const isExcluded = excluded.has(id);
  if (count === 0 && !isExcluded) v(`${id}: doc 03 ID is neither a matrix row nor listed in meta.excluded`);
  else if (count > 1) v(`${id}: appears ${count} times as a row id (must appear exactly once)`);
  else if (count === 1 && isExcluded) v(`${id}: listed in meta.excluded but also present as a row id`);
}
for (const id of excluded) {
  if (!docIds.includes(id)) v(`${id}: listed in meta.excluded but not found in ${DOC03}`);
}

for (const row of rows) {
  if (!STRONG_STATUSES.includes(row.status)) continue;
  if (row.evidence === "none") {
    v(`${row.id}: ${row.status} row must not have evidence 'none'`);
    continue;
  }
  for (const item of row.evidence.split(";")) {
    const match = item.trim().match(/^(.+?) \| (.+)$/);
    if (!match) {
      v(`${row.id}: evidence item "${item.trim()}" is not 'path | test name'`);
      continue;
    }
    const path = match[1].trim();
    const testName = match[2].trim();
    if (!testName) v(`${row.id}: evidence item has an empty test name`);
    if (!existsSync(path)) v(`${row.id}: evidence path does not exist on disk: ${path}`);
  }
}

for (const row of rows) {
  if (row.status === "BLOCKED" && !/B-[0-9]{1,3}/.test(row.notes)) {
    v(`${row.id}: BLOCKED row must cite a B-number in notes`);
  }
  if (row.status === "DEFERRED — FUTURE PHASE" && !/(P[12]-[0-9]{1,3}|Phase [23]|doc [0-9]{1,2}|slice )/i.test(row.notes)) {
    v(`${row.id}: DEFERRED — FUTURE PHASE row must cite its dependency in notes`);
  }
}

function walkPages(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...walkPages(path));
    else if (entry.isFile() && entry.name === "page.tsx") found.push(path);
  }
  return found;
}

const pages = walkPages("apps/web/app").map((p) => p.replace(/\\/g, "/"));
const frontendSets = rows.map((row) => new Set(row.frontend.split(";").map((s) => s.trim())));
const uncovered = pages.filter((page) => !frontendSets.some((set) => set.has(page)));
for (const page of uncovered) v(`uncovered route: ${page} (no row's frontend cites this page.tsx)`);

if (violations.length) {
  for (const message of violations) console.error(`coverage matrix violation: ${message}`);
  process.exit(1);
}

const noFrontend = rows.filter((row) => row.frontend === "none").length;
const noEvidence = rows.filter((row) => row.evidence === "none").length;
console.log(
  `coverage matrix OK: rows ${rows.length}, doc 03 ids ${docIds.length}, excluded ${excluded.size}, ` +
    `routes covered ${pages.length - uncovered.length}, uncovered ${uncovered.length}, ` +
    `no-frontend ${noFrontend}, no-evidence ${noEvidence}`,
);
