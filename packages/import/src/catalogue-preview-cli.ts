import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { type ExistingCatalogue, previewCatalogueCsv } from "./catalogue-preview.ts";

const defaultCsv = fileURLToPath(new URL("../catalogue/anonymous-inventory.csv", import.meta.url));
const args = process.argv.slice(2);
const existingFlag = args.indexOf("--existing");
const existingPath = existingFlag >= 0 ? args[existingFlag + 1] : undefined;
const csvPath = args.find((arg) => !arg.startsWith("--")) ?? defaultCsv;

try {
  if (existingFlag >= 0 && !existingPath) throw new Error("--existing requires a JSON file path.");
  const [csv, snapshotText] = await Promise.all([
    readFile(csvPath, "utf8"),
    existingPath ? readFile(existingPath, "utf8") : Promise.resolve(""),
  ]);
  const existing = snapshotText ? (JSON.parse(snapshotText) as ExistingCatalogue) : {};
  const result = previewCatalogueCsv(csv, existing);
  console.log("LOCAL CATALOGUE DRY RUN — no database connection or writes were made.");
  console.log(
    `Rows: ${result.rows.length}; creates: ${result.creates}; updates: ${result.updates}; errors: ${result.errors.length}`,
  );
  console.log("Quantity is blank for every row; this preview never records a receipt.");
  for (const error of result.errors) console.error(`ERROR: ${error}`);
  for (const row of result.rows) {
    console.log(
      `${row.action.toUpperCase()} ${row.sku} · ${row.brand} / ${row.group} / ${row.product} · ` +
        `${row.variant} ${row.size} ${row.unit} · Rs. ${(row.pricePaisa / 100).toFixed(2)} · quantity: blank`,
    );
  }
  if (!result.clean) process.exitCode = 1;
} catch (error) {
  console.error(`Catalogue preview failed: ${(error as Error).message}`);
  process.exitCode = 1;
}
