import assert from "node:assert/strict";
import test from "node:test";
import {
  assertNoPendingMigrations,
  assertOnlyExpectedMigration,
  assertValidRequest,
  isTargetDatabaseUrl,
  migrationFileForVersion,
  plannedVersions,
  TARGET_PROJECT_REF,
} from "./production-migration-gate.mjs";

const migrationFiles = ["20261127100000_order_invoiced_enum.sql"];

const databaseUrl = (username, host) => {
  const url = new URL(`postgresql://${host}:5432/postgres`);
  url.username = username;
  url.password = "placeholder";
  return url.toString();
};

test("requires one exact local migration file for the selected version", () => {
  assert.equal(
    migrationFileForVersion("20261127100000", [
      "20261127100000_order_invoiced_enum.sql",
      "20261127100100_order_issuance_schema.sql",
    ]),
    "20261127100000_order_invoiced_enum.sql",
  );
  assert.throws(() => migrationFileForVersion("bad", []), /14 digits/);
  assert.throws(() => migrationFileForVersion("20261127100000", ["20261127100000_a.sql", "20261127100000_b.sql"]), /exactly one/);
});

test("request validation requires main, an existing migration, and its exact confirmation", () => {
  const request = {
    ref: "refs/heads/main",
    version: "20261127100000",
    confirmation: "APPLY-20261127100000",
    files: migrationFiles,
  };
  assert.equal(assertValidRequest(request), migrationFiles[0]);
  assert.throws(() => assertValidRequest({ ...request, ref: "refs/heads/feature" }), /only be dispatched from main/);
  assert.throws(() => assertValidRequest({ ...request, confirmation: "APPLY-OTHER" }), /Confirmation must be/);
});

test("accepts only direct or pooler database URLs that identify the approved project", () => {
  assert.equal(isTargetDatabaseUrl(databaseUrl("postgres", `db.${TARGET_PROJECT_REF}.supabase.co`)), true);
  assert.equal(isTargetDatabaseUrl(databaseUrl(`postgres.${TARGET_PROJECT_REF}`, "aws-0-us-east-1.pooler.supabase.com")), true);
  assert.equal(isTargetDatabaseUrl(databaseUrl("postgres", "aws-0-us-east-1.pooler.supabase.com")), false);
  assert.equal(isTargetDatabaseUrl("not-a-url"), false);
});

test("dry-run allows exactly the selected pending migration and rejects drift", () => {
  const oneMigration = "Would push these migrations:\n  20261127100000_order_invoiced_enum.sql";
  assert.deepEqual(plannedVersions(oneMigration), ["20261127100000"]);
  assert.doesNotThrow(() => assertOnlyExpectedMigration(oneMigration, "20261127100000"));
  assert.throws(
    () => assertOnlyExpectedMigration(`${oneMigration}\n  20261127100100_order_issuance_schema.sql`, "20261127100000"),
    /Refusing production push/,
  );
  assert.throws(() => assertOnlyExpectedMigration("Remote database is up to date.", "20261127100000"));
});

test("postflight requires the dry-run to report no pending migration versions", () => {
  assert.doesNotThrow(() => assertNoPendingMigrations("Remote database is up to date."));
  assert.throws(
    () => assertNoPendingMigrations("Would push these migrations:\n  20261127100100_order_issuance_schema.sql"),
    /Postflight found pending migrations/,
  );
});
