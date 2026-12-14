// Harvested from kiran-dms-google (2026-11-24, P1-55). A pure, aspect-preserving equirectangular
// projection for the rep route map. It replaces per-axis scaling that stretched the route to fill
// the box and could not survive a single pin, a vertical corridor, or an antimeridian crossing.

export type LatLng = {
  lat: number;
  lng: number;
};

export type ProjectedPoint = {
  x: number;
  y: number;
};

export type RouteProjectionOptions = {
  width?: number;
  height?: number;
  padding?: number;
  minSpanDeg?: number;
};

export const DEFAULT_ROUTE_MAP_BOUNDS = {
  width: 600,
  height: 300,
  padding: 40,
  minSpanDeg: 0.002,
} as const;

export function isValidLatLng(point: { lat: unknown; lng: unknown }): point is LatLng {
  return (
    typeof point.lat === "number" &&
    typeof point.lng === "number" &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    point.lat >= -90 &&
    point.lat <= 90 &&
    point.lng >= -180 &&
    point.lng <= 180
  );
}

/**
 * Shortest angular delta in degrees, wrapped to [-180, 180], so a route that crosses the antimeridian
 * stays compact instead of spanning the globe.
 */
export function unwrapLngDelta(lng: number, refLng: number): number {
  return ((((lng - refLng + 180) % 360) + 360) % 360) - 180;
}

/**
 * Builds an aspect-ratio-preserving equirectangular projector centred inside the padded SVG
 * viewport. Handles no points, one point, co-located points, purely vertical or horizontal
 * corridors, polar latitudes, and antimeridian crossings.
 */
export function createRouteProjector(points: ReadonlyArray<LatLng>, options: RouteProjectionOptions = {}) {
  const width = options.width ?? DEFAULT_ROUTE_MAP_BOUNDS.width;
  const height = options.height ?? DEFAULT_ROUTE_MAP_BOUNDS.height;
  const padding = options.padding ?? DEFAULT_ROUTE_MAP_BOUNDS.padding;
  const minSpanDeg = options.minSpanDeg ?? DEFAULT_ROUTE_MAP_BOUNDS.minSpanDeg;

  const plotW = Math.max(1, width - padding * 2);
  const plotH = Math.max(1, height - padding * 2);
  const centerX = width / 2;
  const centerY = height / 2;

  const valid = points.filter(isValidLatLng);
  if (valid.length === 0) {
    return {
      width,
      height,
      padding,
      project: (_lat: number, _lng: number): ProjectedPoint => ({ x: centerX, y: centerY }),
    };
  }

  let minLat = valid[0].lat;
  let maxLat = valid[0].lat;
  for (const p of valid) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
  }
  const midLat = (minLat + maxLat) / 2;
  // Clamp cosine at extreme polar latitudes so east-west projection never collapses to zero.
  const cosLat = Math.max(0.05, Math.cos((midLat * Math.PI) / 180));

  const refLng = valid[0].lng;
  const relLngs = valid.map((p) => unwrapLngDelta(p.lng, refLng));
  let minRelLng = relLngs[0];
  let maxRelLng = relLngs[0];
  for (const d of relLngs) {
    if (d < minRelLng) minRelLng = d;
    if (d > maxRelLng) maxRelLng = d;
  }
  const midRelLng = (minRelLng + maxRelLng) / 2;

  const rawSpanX = (maxRelLng - minRelLng) * cosLat;
  const rawSpanY = maxLat - minLat;

  const spanX = Math.max(minSpanDeg, rawSpanX);
  const spanY = Math.max(minSpanDeg, rawSpanY);

  // One uniform scale preserves true geographic shape and bearings.
  const scale = Math.min(plotW / spanX, plotH / spanY);

  const project = (lat: number, lng: number): ProjectedPoint => {
    const dx = (unwrapLngDelta(lng, refLng) - midRelLng) * cosLat;
    const dy = lat - midLat;
    return {
      x: centerX + dx * scale,
      y: centerY - dy * scale,
    };
  };

  return { width, height, padding, project };
}