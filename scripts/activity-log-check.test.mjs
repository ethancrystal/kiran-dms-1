import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";

const ROOT = resolve(import.meta.dirname, "..");

const entry = (type, task) => [
  `# 2026-10-29 04:00 PKT · Tester · Model X · log-check-test · branch t · ${type}`,
  `**Task:** ${task}`,
  "**What / why:** regression case.",
  "**Evidence:** regression case evidence.",
  "**Rules touched:** —",
  "**Next / needs:** —",
  "",
  "Security checklist (tick honestly):",
  '[x] No control weakened, skipped or "temporarily" disabled (H-16)',
  "",
];

function runCheck({ lines = entry("TASK", "P0-09"), mutate, files = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "kiran-alc-test-"));
  try {
    const git = (...args) => {
      const r = spawnSync(
        "git",
        ["-c", "core.autocrlf=false", "-c", "user.name=test", "-c", "user.email=test@example.test", ...args],
        {
          cwd: dir,
          encoding: "utf8",
        },
      );
      assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
      return r.stdout;
    };

    git("init", "-q", "-b", "main");
    mkdirSync(join(dir, "scripts"), { recursive: true });
    mkdirSync(join(dir, "docs"), { recursive: true });
    cpSync(join(ROOT, "scripts/activity-log-check.mjs"), join(dir, "scripts/activity-log-check.mjs"));
    cpSync(join(ROOT, "docs/ACTIVITY.md"), join(dir, "docs/ACTIVITY.md"));
    cpSync(join(ROOT, "docs/log"), join(dir, "docs/log"), { recursive: true });
    git("add", "-A");
    git("commit", "-q", "-m", "base");
    const base = git("rev-parse", "HEAD").trim();

    const logFile = "docs/log/2026-10-29-test-case.md";
    mkdirSync(join(dir, "docs/log"), { recursive: true });
    writeFileSync(join(dir, logFile), lines.join("\n"));

    if (mutate) {
      const actPath = join(dir, "docs/ACTIVITY.md");
      writeFileSync(actPath, mutate(readFileSync(actPath, "utf8")));
    }
    for (const [rel, body] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), body);
    }

    git("add", "-A");
    git("commit", "-q", "-m", "head");
    const env = { ...process.env, KIRAN_SENSITIVE_TERMS: "" };
    delete env.DATABASE_URL;
    delete env.KIRAN_TEST_DATABASE_URL;
    const res = spawnSync(process.execPath, ["scripts/activity-log-check.mjs", base, "HEAD"], {
      cwd: dir,
      encoding: "utf8",
      env,
    });
    return { status: res.status, out: `${res.stdout}${res.stderr}`.trim() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const row = (task, fn) => (text) =>
  text
    .split("\n")
    .map((line) => (line.startsWith(`| ${task} |`) ? fn(line) : line))
    .join("\n");

const withStatus = (status) => (line) => {
  const cells = line.split("|");
  cells[cells.length - 3] = ` ${status} `;
  return cells.join("|");
};

test("clean change passes activity-log-check", () => {
  const res = runCheck();
  assert.equal(res.status, 0, res.out);
});

test("P0-09 D1: new TASK entry for already-VERIFIED task under untouched board row fails", () => {
  const p101 = runCheck({ lines: entry("TASK", "P1-01") });
  const p008 = runCheck({ lines: entry("TASK", "P0-08") });
  assert.equal(p101.status, 1, p101.out);
  assert.equal(p008.status, 1, p008.out);
});

test("P0-09 D2: duplicate Status column header hiding bare VERIFIED fails", () => {
  const hdr = "| ID | Work item | Refs | Status | Claimed by |";
  const res = runCheck({
    mutate: (t) => row("P0-09", withStatus("VERIFIED"))(t.replace(hdr, "| ID | Work item | Status | Status | Claimed by |")),
  });
  assert.equal(res.status, 1, res.out);
});

test("P0-09 D3: two backslashes before pipe cannot hide bare VERIFIED", () => {
  const escapedLine = "| P0-09 | **Enforce this protocol** \\\\| CI check | this file | VERIFIED | C-001 |";
  const res = runCheck({ mutate: row("P0-09", () => escapedLine) });
  assert.equal(res.status, 1, res.out);
});

test("P0-09 FP1: URI password variable references pass while literal secret strings still fail", () => {
  const compose = runCheck({
    files: {
      "docker-compose.yml": `services:
  app:
    environment:
      DATABASE_URL: postgresql://postgres:${String.fromCharCode(36)}{POSTGRES_PASSWORD}@db:5432/postgres
`,
    },
  });
  const shell = runCheck({
    files: {
      "scripts/x.sh": '#!/bin/sh\npsql "postgresql://app:$PGPASSWORD@db:5432/app"\n',
    },
  });
  const literalSecret = runCheck({
    files: {
      "scripts/leak.sh": '#!/bin/sh\npsql "postgresql://app:$Qx7mRealPass@db:5432/app"\n',
    },
  });
  assert.equal(compose.status, 0, compose.out);
  assert.equal(shell.status, 0, shell.out);
  assert.equal(literalSecret.status, 1, literalSecret.out);
});