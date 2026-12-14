import { describe, expect, it } from "vitest";
import { buildSyncIndicatorView } from "./sync-indicator";

describe("buildSyncIndicatorView", () => {
  it("returns null when online with empty queue and not draining items", () => {
    expect(
      buildSyncIndicatorView({
        online: true,
        waiting: 0,
        refused: 0,
        sync: { syncing: false, held: "none", progress: null },
      }),
    ).toBeNull();

    // Even during idle background check with 0 items, do not flash the bar
    expect(
      buildSyncIndicatorView({
        online: true,
        waiting: 0,
        refused: 0,
        sync: { syncing: true, held: "none", progress: null },
      }),
    ).toBeNull();
  });

  it("keeps offline copy intact for existing E2E checks", () => {
    const view = buildSyncIndicatorView({
      online: false,
      waiting: 1,
      refused: 0,
      sync: { syncing: false, held: "none", progress: null },
    });

    expect(view).not.toBeNull();
    expect(view?.mode).toBe("offline");
    expect(view?.label).toBe("Offline — saving on this phone · 1 waiting");
    expect(view?.percent).toBe(0);
    expect(view?.active).toBe(false);
  });

  it("shows indeterminate syncing bar while connecting before item progress arrives", () => {
    const view = buildSyncIndicatorView({
      online: true,
      waiting: 2,
      refused: 0,
      sync: { syncing: true, held: "none", progress: null },
    });

    expect(view).not.toBeNull();
    expect(view?.mode).toBe("syncing");
    expect(view?.label).toBe("Syncing · 2 waiting…");
    expect(view?.percent).toBeNull();
    expect(view?.active).toBe(true);
  });

  it("shows determinate progress percentage and current step while draining items", () => {
    const step1 = buildSyncIndicatorView({
      online: true,
      waiting: 3,
      refused: 0,
      sync: { syncing: true, held: "none", progress: { completed: 0, total: 3, currentLabel: "Check in" } },
    });
    expect(step1).toMatchObject({
      mode: "syncing",
      label: "Syncing 1 of 3 (Check in)…",
      percent: 0,
      active: true,
    });

    const step2 = buildSyncIndicatorView({
      online: true,
      waiting: 2,
      refused: 1,
      sync: { syncing: true, held: "none", progress: { completed: 1, total: 3, currentLabel: "Visit" } },
    });
    expect(step2).toMatchObject({
      mode: "syncing",
      label: "Syncing 2 of 3 (Visit)… · 1 needs attention",
      percent: 33,
      active: true,
    });
  });

  it("communicates weak connection retry state clearly when online pass stops on transient error", () => {
    const view = buildSyncIndicatorView({
      online: true,
      waiting: 2,
      refused: 0,
      sync: { syncing: false, held: "offline", progress: null },
    });

    expect(view).toMatchObject({
      mode: "weak",
      label: "Weak connection — retrying · 2 waiting",
      percent: null,
      active: true,
    });
  });

  it("shows auth hold and refused attention states", () => {
    const auth = buildSyncIndicatorView({
      online: true,
      waiting: 2,
      refused: 0,
      sync: { syncing: false, held: "auth", progress: null },
    });
    expect(auth?.mode).toBe("auth");
    expect(auth?.label).toContain("Sign in needed to sync");

    const refused = buildSyncIndicatorView({
      online: true,
      waiting: 0,
      refused: 1,
      sync: { syncing: false, held: "none", progress: null },
    });
    expect(refused).toMatchObject({
      mode: "refused",
      label: "Signal back · 1 needs attention",
      percent: 100,
    });
  });
});