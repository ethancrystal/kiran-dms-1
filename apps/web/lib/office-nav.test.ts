import { describe, expect, it } from "vitest";
import { DEFAULT_OFFICE_COMMANDS, filterCommands } from "./command-palette";
import { currentHref, navFor, OFFICE_NAV } from "./office-nav";
import { titleFor } from "./page-titles";

describe("office navigation, command palette, and page titles", () => {
  it("gives owners full navigation including My account, Settings, and Daily checks", () => {
    const groups = navFor("owner", true);
    const items = groups.flatMap((g) => g.items);
    const labels = items.map((i) => i.label);

    expect(labels).toContain("My account");
    expect(labels).toContain("Settings");
    expect(labels).toContain("Daily checks");
    expect(labels).toContain("Supplier vault");
    expect(items.some((i) => i.href === "/office/account")).toBe(true);
  });

  it("gives managers My account and operational pages while hiding owner-only governance items", () => {
    const noGrantItems = navFor("manager", false).flatMap((g) => g.items);
    const noGrantLabels = noGrantItems.map((i) => i.label);

    expect(noGrantLabels).toContain("My account");
    expect(noGrantLabels).toContain("Reports & Accountant pack");
    expect(noGrantLabels).not.toContain("Settings");
    expect(noGrantLabels).not.toContain("Daily checks");
    expect(noGrantLabels).not.toContain("Supplier vault");

    const withGrantLabels = navFor("manager", true)
      .flatMap((g) => g.items)
      .map((i) => i.label);
    expect(withGrantLabels).toContain("Supplier vault");
    expect(withGrantLabels).not.toContain("Settings");
  });

  it("matches longest route prefix cleanly in currentHref", () => {
    const groups = navFor("owner", true);
    expect(currentHref("/office", groups)).toBe("/office");
    expect(currentHref("/office/account", groups)).toBe("/office/account");
    expect(currentHref("/office/salons/approvals", groups)).toBe("/office/salons/approvals");
    expect(currentHref("/office/receipts/abc-123", groups)).toBe("/office/invoices");
  });

  it("resolves every navigation and command-palette route to a dedicated page title without retired rep paths", () => {
    const retired = ["/app/stock", "/app/handovers", "/app/deliveries"];
    const navHrefs = OFFICE_NAV.flatMap((g) => g.items.map((i) => i.href));
    const cmdHrefs = DEFAULT_OFFICE_COMMANDS.map((c) => c.href).filter((h): h is string => Boolean(h));

    for (const href of [...navHrefs, ...cmdHrefs]) {
      expect(retired).not.toContain(href);
      const title = titleFor(href);
      expect(title).not.toBe("Kiran DMS · Kiran DMS");
      if (href !== "/office" && href.startsWith("/office/")) {
        expect(title).not.toBe("Office · Kiran DMS");
      }
    }
  });

  it("filters command palette items by role while keeping My Account accessible to managers", () => {
    const managerCmds = filterCommands(DEFAULT_OFFICE_COMMANDS, "", false);
    const managerIds = managerCmds.map((c) => c.id);
    expect(managerIds).toContain("nav-account");
    expect(managerIds).not.toContain("gov-settings");
    expect(managerIds).not.toContain("gov-digest");

    const ownerAccount = filterCommands(DEFAULT_OFFICE_COMMANDS, "password", false);
    expect(ownerAccount.some((c) => c.id === "nav-account")).toBe(true);

    const ownerSettings = filterCommands(DEFAULT_OFFICE_COMMANDS, "settings", true);
    expect(ownerSettings.some((c) => c.id === "gov-settings")).toBe(true);
  });
});