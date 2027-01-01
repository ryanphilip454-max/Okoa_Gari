import { getRoadRoute } from "@/lib/customer/osrm";
import type { LatLng } from "@/lib/customer/types";
import type { RoutePoint } from "./types";

export type RouteFetchResult = {
  route: RoutePoint[];
  distanceKm: number | null;
};

// Share in-flight/completed OSRM lookups for the same endpoints so multiple map
// views or remounts never issue duplicate requests for a route we already have.
const routeCache = new Map<string, Promise<RouteFetchResult>>();
const MAX_CACHE_ENTRIES = 100;

function cacheKey(from: LatLng, to: LatLng): string {
  return `${from.lat.toFixed(5)},${from.lng.toFixed(5)}>${to.lat.toFixed(5)},${to.lng.toFixed(5)}`;
}

/**
 * Fetch a road route for display. Falls back to a straight line when OSRM is
 * unavailable so tracking and simulation still have a path to draw/follow.
 * Only successful OSRM results are cached (keyed by endpoint coordinates, so
 * live GPS updates never invalidate or recompute a planned route).
 */
export function getDisplayRoute(
  from: LatLng,
  to: LatLng,
): Promise<RouteFetchResult> {
  const key = cacheKey(from, to);
  const cached = routeCache.get(key);
  if (cached) return cached;

  const promise = (async () => {
    const result = await getRoadRoute(from, to);
    if (result.ok && result.route.length > 1) {
      return { route: result.route, distanceKm: result.distanceKm };
    }
    return {
      route: [
        [from.lat, from.lng] as RoutePoint,
        [to.lat, to.lng] as RoutePoint,
      ],
      distanceKm: null,
    };
  })();

  routeCache.set(key, promise);
  void promise.then((value) => {
    if (value.distanceKm === null && routeCache.get(key) === promise) {
      routeCache.delete(key);
    }
  });

  if (routeCache.size > MAX_CACHE_ENTRIES) {
    const oldest = routeCache.keys().next().value;
    if (oldest !== undefined) routeCache.delete(oldest);
  }

  return promise;
}

function segmentMeters(a: RoutePoint, b: RoutePoint): number {
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLng = (b[1] - a[1]) * rad;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * sinLng * sinLng;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Resample a road polyline into evenly spaced points (bounded count) so demo
 * simulation moves at a steady pace and reaches the end of a leg in a sensible
 * time regardless of OSRM vertex density.
 */
export function buildSimulationPoints(
  route: RoutePoint[],
  maxIntervals = 40,
): RoutePoint[] {
  if (route.length < 2) return route;

  const cumulative: number[] = [0];
  for (let i = 1; i < route.length; i += 1) {
    cumulative.push(
      cumulative[i - 1] + segmentMeters(route[i - 1], route[i]),
    );
  }
  const total = cumulative[cumulative.length - 1];
  if (total <= 0) return [route[0], route[route.length - 1]];

  const intervals = Math.max(
    1,
    Math.min(maxIntervals, Math.ceil(total / 150)),
  );
  const step = total / intervals;
  const points: RoutePoint[] = [];
  let seg = 0;

  for (let i = 0; i <= intervals; i += 1) {
    const target = i === intervals ? total : i * step;
    while (
      seg < cumulative.length - 2 &&
      cumulative[seg + 1] < target
    ) {
      seg += 1;
    }
    const segStart = cumulative[seg];
    const segEnd = cumulative[seg + 1];
    const span = segEnd - segStart;
    const t = span > 0 ? Math.min(1, Math.max(0, (target - segStart) / span)) : 0;
    const a = route[seg];
    const b = route[seg + 1];
    points.push([
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
    ]);
  }

  return points;
}

/** Find the index on a route closest to a given coordinate. */
export function nearestRouteIndex(
  route: RoutePoint[],
  point: LatLng | null,
): number {
  if (!point || route.length === 0) return 0;
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < route.length; i += 1) {
    const d = segmentMeters(route[i], [point.lat, point.lng]);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}
