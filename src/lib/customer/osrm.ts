import { CUSTOMER_CONFIG } from "./config";
import type { LatLng, Quote } from "./types";
import { haversineKm } from "./validation";

export type RoadRouteResult =
  | { ok: true; distanceKm: number; route: [number, number][] }
  | { ok: false; error: string };

const RETRY_MESSAGE =
  "We could not calculate the road distance right now. Please try again.";

type OsrmResponse = {
  code?: string;
  routes?: Array<{
    distance?: number;
    geometry?: { coordinates?: [number, number][] };
  }>;
};

/**
 * Fetches the driving route from the OSRM public demo server.
 * Never falls back to straight-line distance for pricing.
 */
export async function getRoadRoute(
  pickup: LatLng,
  dropoff: LatLng,
): Promise<RoadRouteResult> {
  if (haversineKm(pickup, dropoff) > CUSTOMER_CONFIG.MAX_TRIP_KM + 5) {
    return {
      ok: false,
      error: `This trip is over ${CUSTOMER_CONFIG.MAX_TRIP_KM} km. Choose a closer drop-off.`,
    };
  }

  const url =
    `${CUSTOMER_CONFIG.OSRM_BASE_URL}/route/v1/driving/` +
    `${pickup.lng},${pickup.lat};${dropoff.lng},${dropoff.lat}` +
    `?overview=full&geometries=geojson`;

  try {
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": CUSTOMER_CONFIG.USER_AGENT,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(CUSTOMER_CONFIG.OSRM_TIMEOUT_MS),
    });

    if (!response.ok) return { ok: false, error: RETRY_MESSAGE };

    const data = (await response.json()) as OsrmResponse;
    const first = data.routes?.[0];
    if (data.code !== "Ok" || !first || typeof first.distance !== "number") {
      return { ok: false, error: RETRY_MESSAGE };
    }

    const distanceKm = Math.round((first.distance / 1000) * 100) / 100;
    if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
      return { ok: false, error: RETRY_MESSAGE };
    }

    if (distanceKm > CUSTOMER_CONFIG.MAX_TRIP_KM) {
      return {
        ok: false,
        error: `This trip is over ${CUSTOMER_CONFIG.MAX_TRIP_KM} km. Choose a closer drop-off.`,
      };
    }

    const coordinates = first.geometry?.coordinates ?? [];
    const route: [number, number][] = coordinates
      .filter(
        (pair) =>
          Array.isArray(pair) &&
          pair.length >= 2 &&
          typeof pair[0] === "number" &&
          typeof pair[1] === "number",
      )
      .map((pair) => [pair[1], pair[0]]);

    return { ok: true, distanceKm, route };
  } catch {
    return { ok: false, error: RETRY_MESSAGE };
  }
}

export function makeQuote(
  distanceKm: number,
  rate: { base_fee: number; included_km: number | string; per_km: number },
  route: [number, number][],
): Quote {
  const extraKm = Math.max(0, distanceKm - Number(rate.included_km));
  const total = Math.round(rate.base_fee + extraKm * rate.per_km);
  const deposit = Math.min(
    total - 1,
    Math.max(1, Math.round(total * CUSTOMER_CONFIG.DEPOSIT_RATE)),
  );
  return {
    distanceKm,
    total,
    deposit,
    balance: total - deposit,
    route,
  };
}
