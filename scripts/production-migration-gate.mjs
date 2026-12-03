import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const TARGET_PROJECT_REF = "nwxidylbfeciungrqdkm";

const migrationDirectory = new URL("../supabase/migrations/", import.meta.url);
const migrationVersionPattern = /^\d{14}$/;
const plannedVersionPattern = /(?:^|[^0-9])(\d{14})(?=_|\b)/gm;

export function migrationFileForVersion(version, fileNames) {
  if (!migrationVersionPattern.test(version)) {
    throw new Error("Migration version must be exactly 14 digits.");
  }

  const matches = fileNames.filter((name) => name.startsWith(`${version}_`) && name.endsWith(".sql"));
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one SQL migration for version ${version}; found ${matches.length}.`);
  }
  return matches[0];
}

export function isTargetDatabaseUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  if (!["postgres:", "postgresql:"].includes(url.protocol)) return false;

  let username = url.username;
  try {
    username = decodeURIComponent(username);
  } catch {
    return false;
  }

  const host = url.hostname.toLowerCase();
  const isSupabaseHost =
    host === `db.${TARGET_PROJECT_REF}.supabase.co` ||
    host === `${TARGET_PROJECT_REF}.supabase.co` ||
    host.endsWith(".pooler.supabase.com");
  const identifiesTarget = host.includes(TARGET_PROJECT_REF) || username.split(".").includes(TARGET_PROJECT_REF);

  return isSupabaseHost && identifiesTarget;
}

export function plannedVersions(output) {
  return [...new Set([...output.matchAll(plannedVersionPattern)].map((match) => match[1]))];
}

export function assertOnlyExpectedMigration(output, expectedVersion) {
  const versions = plannedVersions(output);
  if (versions.length !== 1 || versions[0] !== expectedVersion) {
    throw new Error(
      `Refusing production push: dry-run did not contain exactly migration ${expectedVersion}; found ${versions.join(", ") || "none"}.`,
    );
  }
}

export function assertNoPendingMigrations(output) {
  const versions = plannedVersions(output);
  if (versions.length !== 0) {
    throw new Error(`Postflight found pending migrations: ${versions.join(", ")}.`);
  }
}

export function assertValidRequest({ ref, version, confirmation, files }) {
  if (ref !== "refs/heads/main") {
    throw new Error("Production migrations may only be dispatched from main.");
  }

  const migrationFile = migrationFileForVersion(version, files);
  if (confirmation !== `APPLY-${version}`) {
    throw new Error(`Confirmation must be APPLY-${version}.`);
  }

  return migrationFile;
}

function validateRequest() {
  const migrationFile = assertValidRequest({
    ref: process.env.GITHUB_REF,
    version: process.env.MIGRATION_VERSION ?? "",
    confirmation: process.env.MIGRATION_CONFIRMATION ?? "",
    files: readdirSync(migrationDirectory),
  });
  console.log(`Validated request for ${migrationFile}.`);
}

function runDryRun(databaseUrl) {
  const result = spawnSync("supabase", ["db", "push", "--db-url", databaseUrl, "--dry-run", "--yes"], {
    encoding: "utf8",
    maxBuffer: 2 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `Supabase dry-run failed with exit code ${result.status ?? "unknown"}; output suppressed to protect the connection string.`,
    );
  }
  return `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
}

function runPush(databaseUrl) {
  const result = spawnSync("supabase", ["db", "push", "--db-url", databaseUrl, "--yes"], {
    encoding: "utf8",
    maxBuffer: 2 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `Supabase push failed with exit code ${result.status ?? "unknown"}; output suppressed to protect the connection string. Inspect migration history before retrying.`,
    );
  }
}

function applyOneMigration() {
  if (process.env.PRODUCTION_MIGRATIONS_ENABLED !== "true") {
    throw new Error("Production migrations are disabled; configure the protected production environment first.");
  }
  if (!isTargetDatabaseUrl(process.env.SUPABASE_DB_URL ?? "")) {
    throw new Error(`SUPABASE_DB_URL does not identify the approved project ${TARGET_PROJECT_REF}; value suppressed.`);
  }

  const version = process.env.MIGRATION_VERSION ?? "";
  const files = readdirSync(migrationDirectory);
  const migrationFile = migrationFileForVersion(version, files);
  if (process.env.MIGRATION_CONFIRMATION !== `APPLY-${version}`) {
    throw new Error(`Confirmation must be APPLY-${version}.`);
  }

  const databaseUrl = process.env.SUPABASE_DB_URL;
  assertOnlyExpectedMigration(runDryRun(databaseUrl), version);
  console.log(`Dry-run verified: only ${migrationFile} is pending.`);

  runPush(databaseUrl);
  console.log(`Supabase CLI completed the push for ${migrationFile}.`);

  try {
    assertNoPendingMigrations(runDryRun(databaseUrl));
  } catch {
    throw new Error(
      `The push command completed, but postflight could not prove the database is up to date. Do not retry before inspecting production migration history.`,
    );
  }
  console.log(`Postflight verified: no pending migrations remain after ${migrationFile}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const command = process.argv[2];
  try {
    if (command === "validate") {
      validateRequest();
    } else if (command === "apply") {
      applyOneMigration();
    } else {
      throw new Error("Expected command: validate or apply.");
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Migration gate failed.");
    process.exitCode = 1;
  }
}
