import { beforeEach, describe, expect, it, vi } from "vitest";

const { createSignedUrls } = vi.hoisted(() => ({ createSignedUrls: vi.fn() }));

vi.mock("./supabase/browser", () => ({
  supabaseBrowser: () => ({
    storage: {
      from: () => ({ createSignedUrls }),
    },
  }),
}));

import { signedImageUrls } from "./product-images";

describe("signedImageUrls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses only signed URLs returned for uploaded Storage objects", async () => {
    createSignedUrls.mockResolvedValue({
      data: [
        { path: "products/real.png", signedUrl: "https://storage.example/real.png", error: null },
        { path: "products/missing.png", signedUrl: null, error: "Object not found" },
      ],
      error: null,
    });

    await expect(signedImageUrls(["products/real.png", "products/missing.png"])).resolves.toEqual({
      "products/real.png": "https://storage.example/real.png",
    });
  });

  it("returns no image URLs when Storage cannot provide signed URLs", async () => {
    createSignedUrls.mockResolvedValue({ data: null, error: new Error("Storage unavailable") });

    await expect(signedImageUrls(["products/not-uploaded.png"])).resolves.toEqual({});
  });

  it("returns no image URLs when the Storage request throws", async () => {
    createSignedUrls.mockRejectedValue(new Error("Storage unavailable"));

    await expect(signedImageUrls(["products/not-uploaded.png"])).resolves.toEqual({});
  });

  it("does not call Storage when there are no image paths", async () => {
    await expect(signedImageUrls([null, undefined, ""])).resolves.toEqual({});
    expect(createSignedUrls).not.toHaveBeenCalled();
  });
});
