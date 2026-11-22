#!/usr/bin/env node
// Regenerates docs/coverage/COVERAGE.md from docs/coverage/matrix.yaml (P1-44).
// Run from the repository root: node scripts/coverage/render.mjs
// Dependency-free node; deterministic output driven by meta.generated.
// Layout: generated date, counts by domain (rows, no-frontend, no-evidence), one markdown
// table per domain, then Backlog (NOT STARTED + BLOCKED + DEFERRED — FUTURE PHASE rows with
// notes) and Evidence gaps (rows whose evidence is none).
import { readFileSync, writeFileSync } from "node:fs";
import { parseMatrix } from "./parse.mjs";

const { meta, rows } = parseMatrix(readFileSync("docs/coverage/matrix.yaml", "utf8"));

const domains = [];
for (const row of rows) if (!domains.includes(row.domain)) domains.push(row.domain);

// One '|' inside a table cell would break the markdown table; escape it (evidence items
// are the only values that legitimately carry 'path | test name' separators).
const cell = (value) => value.replace(/\|/g, "\\|");

const lines = [];
lines.push("# Phase 1 requirement coverage matrix (P1-44)");
lines.push("");
lines.push(`Generated: ${meta.generated}. Data: docs/coverage/matrix.yaml, filled from ${meta.sources}`);
lines.push("");
lines.push("Counts by domain:");
lines.push("");
lines.push("| Domain | Rows | No frontend | No evidence |");
lines.push("|---|---|---|---|");
let totalRows = 0;
let totalNoFrontend = 0;
let totalNoEvidence = 0;
for (const domain of domains) {
  const domainRows = rows.filter((row) => row.domain === domain);
  const noFrontend = domainRows.filter((row) => row.frontend === "none").length;
  const noEvidence = domainRows.filter((row) => row.evidence === "none").length;
  totalRows += domainRows.length;
  totalNoFrontend += noFrontend;
  totalNoEvidence += noEvidence;
  lines.push(`| ${domain} | ${domainRows.length} | ${noFrontend} | ${noEvidence} |`);
}
lines.push(`| Total | ${totalRows} | ${totalNoFrontend} | ${totalNoEvidence} |`);
lines.push("");

for (const domain of domains) {
  lines.push(`## ${domain}`);
  lines.push("");
  lines.push("| ID | Requirement | Status | Frontend | Evidence |");
  lines.push("|---|---|---|---|---|");
  for (const row of rows.filter((entry) => entry.domain === domain)) {
    lines.push(`| ${row.id} | ${cell(row.requirement)} | ${row.status} | ${cell(row.frontend)} | ${cell(row.evidence)} |`);
  }
  lines.push("");
}

lines.push("## Backlog");
lines.push("");
const backlog = rows.filter(
  (row) => row.status === "NOT STARTED" || row.status === "BLOCKED" || row.status === "DEFERRED — FUTURE PHASE",
);
for (const row of backlog) lines.push(`- ${row.id} (${row.domain}) — ${row.status} — ${row.notes}`);
lines.push("");
lines.push("## Evidence gaps");
lines.push("");
const gaps = rows.filter((row) => row.evidence === "none");
for (const row of gaps) lines.push(`- ${row.id} (${row.domain}) — evidence none`);
lines.push("");

writeFileSync("docs/coverage/COVERAGE.md", lines.join("\n"), "utf8");
console.log(
  `rendered docs/coverage/COVERAGE.md: rows ${rows.length}, domains ${domains.length}, ` +
    `backlog ${backlog.length}, evidence gaps ${gaps.length}`,
);
