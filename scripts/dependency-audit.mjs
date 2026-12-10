#!/usr/bin/env node
// H-18 / doc 06 section 10.8: dependency advisories must not ship to the field.
// Reads the real `pnpm audit --json --prod` payload on stdin, fails on any high or critical
// advisory that has no unexpired, reasoned exception, and never exits zero with a real finding.
//
//   node scripts/dependency-audit.mjs [--exceptions <file>] [--today <YYYY-MM-DD>]
//   pnpm audit --json --prod | node scripts/dependency-audit.mjs
//
// report: the JSON parsed from stdin. exceptions: [{ id, reason, expires }] (expires is
// YYYY-MM-DD). today: YYYY-MM-DD (default: current UTC date). Prints one line per failure and
// exits non-zero when ok is false. Exported for the builder test: evaluateAudit.

const NAME_PATTERNS = [/high/i, /critical/i];

const argv = process.argv.slice(2);
// Accept both "--exceptions <path>" and "--exceptions=<path>".
const argValue = (name, fallback) => {
  const at = argv.indexOf(name);
  if (at >= 0 && argv[at + 1]) return argv[at + 1];
  const prefixed = argv.find((a) => a.startsWith(`${name}=`));
  return prefixed ? prefixed.slice(name.length + 1) : fallback;
};
const exceptionsPath = argValue("--exceptions", "docs/security/audit-exceptions.json");
const today = argValue("--today", new Date().toISOString().slice(0, 10));

let exceptions = [];
try {
  const raw = await import("node:fs/promises").then((m) => m.readFile(exceptionsPath, "utf8"));
  exceptions = JSON.parse(raw).exceptions ?? [];
} catch (e) {
  console.error(`dependency-audit: cannot read exceptions file ${exceptionsPath} (${e.code ?? e.message})`);
  process.exit(2);
}

const maxExceptionAgeDays = 90;

function checkException(label, severity, match, todayDate, failures) {
  if (!match) {
    failures.push(`${label} (severity ${severity}) has no exception`);
    return;
  }
  if (!match.reason || !String(match.reason).trim()) {
    failures.push(`${label} has an exception with an empty reason`);
    return;
  }
  const expires = Number.isInteger(Date.parse(match.expires)) ? new Date(`${match.expires}T00:00:00Z`) : null;
  if (!expires || Number.isNaN(expires.getTime())) {
    failures.push(`${label} has an exception with a bad expires date`);
    return;
  }
  if (expires.getTime() < todayDate.getTime()) {
    failures.push(`${label} has an expired exception (expires ${match.expires})`);
    return;
  }
  const days = Math.floor((expires.getTime() - todayDate.getTime()) / 86400000);
  if (days > maxExceptionAgeDays) {
    failures.push(`${label} has an exception that expires ${days} days after today`);
  }
}

export function evaluateAudit(report, exceptionsList, todayValue) {
  const todayDate = new Date(`${todayValue}T00:00:00Z`);
  const failures = [];
  if (!report || typeof report !== "object") {
    failures.push("audit payload is not a JSON object");
    return { ok: false, failures };
  }
  if (report.error) {
    const summary =
      typeof report.error === "object" ? (report.error.summary ?? JSON.stringify(report.error)) : String(report.error);
    failures.push(`audit command reported error: ${summary}`);
    return { ok: false, failures };
  }
  const hasAdvisories = Boolean(report.advisories && typeof report.advisories === "object");
  const hasVulnerabilities = Boolean(report.vulnerabilities && typeof report.vulnerabilities === "object");
  if (!hasAdvisories && !hasVulnerabilities) {
    failures.push("audit payload contains neither advisories nor vulnerabilities");
    return { ok: false, failures };
  }

  if (hasAdvisories) {
    for (const [id, advisory] of Object.entries(report.advisories)) {
      const severity = advisory?.severity ? String(advisory.severity).toLowerCase() : "unknown";
      if (!NAME_PATTERNS.some((re) => re.test(severity))) continue; // moderate / low never fail
      const match = exceptionsList.find((ex) => ex.id === id);
      checkException(`advisory ${id}`, severity, match, todayDate, failures);
    }
  }

  if (hasVulnerabilities) {
    const vulns = report.vulnerabilities;
    for (const [pkgName, vuln] of Object.entries(vulns)) {
      if (!vuln || typeof vuln !== "object") continue;
      const via = Array.isArray(vuln.via) ? vuln.via : [];
      const viaObjects = via.filter((item) => item && typeof item === "object");
      for (const item of viaObjects) {
        const severity = item.severity ? String(item.severity).toLowerCase() : String(vuln.severity ?? "unknown").toLowerCase();
        if (!NAME_PATTERNS.some((re) => re.test(severity))) continue;
        const sourceId = item.source !== undefined && item.source !== null ? String(item.source) : pkgName;
        const match = exceptionsList.find((ex) => ex.id === sourceId || ex.id === pkgName);
        checkException(`advisory ${sourceId} (${pkgName})`, severity, match, todayDate, failures);
      }
      if (viaObjects.length === 0) {
        const severity = vuln.severity ? String(vuln.severity).toLowerCase() : "unknown";
        if (!NAME_PATTERNS.some((re) => re.test(severity))) continue;
        const hasSevereViaRef = via.some(
          (ref) =>
            typeof ref === "string" &&
            vulns[ref] &&
            NAME_PATTERNS.some((re) => re.test(String(vulns[ref].severity ?? "unknown").toLowerCase())),
        );
        if (!hasSevereViaRef) {
          const match = exceptionsList.find((ex) => ex.id === pkgName);
          checkException(`advisory ${pkgName}`, severity, match, todayDate, failures);
        }
      }
    }
  }

  return { ok: failures.length === 0, failures };
}

const stdin = process.stdin;
const chunks = [];
stdin.on("data", (c) => chunks.push(c));
stdin.on("end", () => {
  let report = null;
  try {
    report = JSON.parse(chunks.join(""));
  } catch (e) {
    console.error(`dependency-audit: cannot parse audit JSON on stdin (${e.message})`);
    process.exit(2);
  }
  const { ok, failures } = evaluateAudit(report, exceptions, today);
  for (const f of failures) console.error(`dependency-audit: ${f}`);
  if (!ok) process.exit(1);
});
stdin.resume();
