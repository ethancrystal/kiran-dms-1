import { describe, expect, it } from "vitest";
import { createRouteProjector, isValidLatLng, unwrapLngDelta } from "./route-map";

// The projector is pure, so these pin the geometry the route map depends on rather than the page.

const BOX = { width: 600, height: 300, padding: 40 } as const;

describe("isValidLatLng", () => {
  it("accepts real coordinates and rejects the rest", () => {
    expect(isValidLatLng({ lat: 24.86, lng: 67.01 })).toBe(true);
    expect(isValidLatLng({ lat: 91, lng: 0 })).toBe(false);
    expect(isValidLatLng({ lat: 0, lng: 181 })).toBe(false);
    expect(isValidLatLng({ lat: Number.NaN, lng: 0 })).toBe(false);
    expect(isValidLatLng({ lat: "24", lng: 67 })).toBe(false);
  });
});

describe("unwrapLngDelta", () => {
  it("wraps to the shortest way round", () => {
    expect(unwrapLngDelta(179, -179)).toBe(-2);
    expect(unwrapLngDelta(-179, 179)).toBe(2);
    expect(unwrapLngDelta(10, 0)).toBe(10);
  });
});

describe("createRouteProjector", () => {
  it("puts everything in the centre when there is nothing to plot", () => {
    const { project } = createRouteProjector([], BOX);
    expect(project(24, 67)).toEqual({ x: 300, y: 150 });
  });

  it("centres a single pin instead of dividing by a zero span", () => {
    const { project } = createRouteProjector([{ lat: 24.86, lng: 67.01 }], BOX);
    const p = project(24.86, 67.01);
    expect(Number.isFinite(p.x)).toBe(true);
    expect(Number.isFinite(p.y)).toBe(true);
    expect(p.x).toBeCloseTo(300, 6);
    expect(p.y).toBeCloseTo(150, 6);
  });

  it("keeps a purely vertical corridor inside the padded box", () => {
    const { project } = createRouteProjector(
      [
        { lat: 24.8, lng: 67 },
        { lat: 24.9, lng: 67 },
      ],
      BOX,
    );
    // The extremes sit exactly on the padding edge, so allow for float error in the scale.
    const EPS = 1e-6;
    for (const lat of [24.8, 24.9]) {
      const p = project(lat, 67);
      expect(p.x).toBeGreaterThanOrEqual(40 - EPS);
      expect(p.x).toBeLessThanOrEqual(560 + EPS);
      expect(p.y).toBeGreaterThanOrEqual(40 - EPS);
      expect(p.y).toBeLessThanOrEqual(260 + EPS);
    }
  });

  it("preserves shape: a north-east run keeps its bearing", () => {
    const { project } = createRouteProjector(
      [
        { lat: 24.8, lng: 67 },
        { lat: 24.9, lng: 67.1 },
      ],
      BOX,
    );
    const a = project(24.8, 67);
    const b = project(24.9, 67.1);
    // North is up, east is right.
    expect(b.y).toBeLessThan(a.y);
    expect(b.x).toBeGreaterThan(a.x);
  });

  it("treats an antimeridian crossing as the short way round", () => {
    // The property is not "close together in pixels" — any two-point route fills the box. It is that
    // a crossing pair is separated by the same angle, and so the same pixels, as an ordinary pair
    // the same distance apart. Without unwrapping, 179.9 to -179.9 would read as 359.8 degrees.
    const crossing = createRouteProjector(
      [
        { lat: 0, lng: 179.9 },
        { lat: 0, lng: -179.9 },
      ],
      BOX,
    ).project;
    const ordinary = createRouteProjector(
      [
        { lat: 0, lng: 10 },
        { lat: 0, lng: 10.2 },
      ],
      BOX,
    ).project;

    const crossed = Math.abs(crossing(0, 179.9).x - crossing(0, -179.9).x);
    const plain = Math.abs(ordinary(0, 10).x - ordinary(0, 10.2).x);
    expect(crossed).toBeCloseTo(plain, 6);
  });

  it("survives polar latitudes without collapsing to a point", () => {
    const { project } = createRouteProjector(
      [
        { lat: 89.9, lng: 0 },
        { lat: 89.9, lng: 90 },
      ],
      BOX,
    );
    const a = project(89.9, 0);
    const b = project(89.9, 90);
    expect(Number.isFinite(a.x) && Number.isFinite(b.x)).toBe(true);
    expect(Math.abs(a.x - b.x)).toBeGreaterThan(1);
  });
});