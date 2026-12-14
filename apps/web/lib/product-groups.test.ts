import { describe, expect, it } from "vitest";
import { mayEditProductGroups } from "./product-groups";

// B-41 / D-62 (MJ, 2026-11-19): a manager may add and change product groups.
// The page calls this predicate, then app.office_upsert_product_group. A rep is not an office role.
describe("mayEditProductGroups", () => {
  it("shows the product-group controls to the owner and the manager", () => {
    expect(mayEditProductGroups("owner")).toBe(true);
    expect(mayEditProductGroups("manager")).toBe(true);
  });

  it("hides the product-group controls from a rep, a salon, and a signed-out visitor", () => {
    expect(mayEditProductGroups("rep")).toBe(false);
    expect(mayEditProductGroups("salon")).toBe(false);
    expect(mayEditProductGroups(null)).toBe(false);
    expect(mayEditProductGroups(undefined)).toBe(false);
  });
});