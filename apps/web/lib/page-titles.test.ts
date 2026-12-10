import { describe, expect, it } from "vitest";
import { titleFor } from "./page-titles";

describe("titleFor", () => {
  it("titles the sign-in recovery pages and the shop", () => {
    expect(titleFor("/forgot-password")).toBe("Forgot password · Kiran DMS");
    expect(titleFor("/change-password")).toBe("Change password · Kiran DMS");
    expect(titleFor("/shop")).toBe("Catalogue · Kiran DMS");
  });

  it("keeps the section prefixes and the default", () => {
    expect(titleFor("/office/unlisted-page")).toBe("Office · Kiran DMS");
    expect(titleFor("/nowhere")).toBe("Kiran DMS · Kiran DMS");
  });
});
