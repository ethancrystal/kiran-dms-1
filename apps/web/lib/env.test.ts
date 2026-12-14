import { describe, expect, it } from "vitest";
import { isConfiguredKey, isConfiguredUrl } from "./env";

describe("single-project Supabase environment guards", () => {
  it("accepts an absolute HTTPS project URL", () => {
    expect(isConfiguredUrl("https://kiran-project.supabase.co")).toBe(true);
  });

  it("accepts an absolute HTTP URL for local development", () => {
    expect(isConfiguredUrl("http://127.0.0.1:54321")).toBe(true);
  });

  it("rejects malformed URLs and placeholders", () => {
    expect(isConfiguredUrl("not-a-url")).toBe(false);
    expect(isConfiguredUrl("https://<project-ref>.supabase.co")).toBe(false);
    expect(isConfiguredUrl("")).toBe(false);
  });

  it("accepts a non-placeholder publishable key", () => {
    expect(isConfiguredKey("local-anon-key")).toBe(true);
  });

  it("rejects empty and placeholder keys", () => {
    expect(isConfiguredKey("")).toBe(false);
    expect(isConfiguredKey("<publishable>")).toBe(false);
  });
});