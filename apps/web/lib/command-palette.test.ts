import { describe, expect, it } from "vitest";
import { DEFAULT_OFFICE_COMMANDS, filterCommands } from "./command-palette";

describe("command-palette logic", () => {
  it("returns all non-owner commands when query is empty and isOwner is false", () => {
    const results = filterCommands(DEFAULT_OFFICE_COMMANDS, "", false);
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((c) => !c.ownerOnly)).toBe(true);
  });

  it("includes owner commands when isOwner is true", () => {
    const managerResults = filterCommands(DEFAULT_OFFICE_COMMANDS, "", false);
    const ownerResults = filterCommands(DEFAULT_OFFICE_COMMANDS, "", true);

    expect(ownerResults.length).toBeGreaterThan(managerResults.length);
    const auditCmd = ownerResults.find((c) => c.id === "gov-audit");
    expect(auditCmd).toBeDefined();
    expect(auditCmd?.ownerOnly).toBe(true);
  });

  it("filters commands by keyword", () => {
    const results = filterCommands(DEFAULT_OFFICE_COMMANDS, "tanaza", false);
    expect(results.length).toBe(1);
    expect(results[0]?.id).toBe("action-72h-disputes");
  });

  it("filters commands by title substring", () => {
    const results = filterCommands(DEFAULT_OFFICE_COMMANDS, "reconciliation", false);
    expect(results.length).toBe(1);
    expect(results[0]?.id).toBe("action-bank-recon");
  });

  it("filters commands by description substring", () => {
    const results = filterCommands(DEFAULT_OFFICE_COMMANDS, "missed sales", false);
    expect(results.length).toBe(1);
    expect(results[0]?.id).toBe("action-lost-demand");
  });

  it("hides owner-only commands from managers even if query directly matches", () => {
    const managerResults = filterCommands(DEFAULT_OFFICE_COMMANDS, "audit", false);
    expect(managerResults.some((c) => c.id === "gov-audit")).toBe(false);

    const ownerResults = filterCommands(DEFAULT_OFFICE_COMMANDS, "audit", true);
    expect(ownerResults.some((c) => c.id === "gov-audit")).toBe(true);
  });
});
