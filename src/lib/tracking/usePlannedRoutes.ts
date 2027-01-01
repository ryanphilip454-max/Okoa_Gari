"use client";

import { useEffect, useState } from "react";
import type { LatLng } from "@/lib/customer/types";
import { getDisplayRoute, type RouteFetchResult } from "./route";
import type { RoutePoint } from "./types";

type PlannedRoutes = {
  pickupToDropoff: RoutePoint[];
  truckToPickup: RoutePoint[];
};

type RouteState = { key: string; route: RoutePoint[] };

// Locked once per request + pickup/drop-off pair so live GPS updates never
// recompute the planned route or move its origin on later renders.
const truckAnchors = new Map<string, LatLng>();
const truckRoutePromises = new Map<string, Promise<RouteFetchResult>>();

function rememberBounded<K, V>(map: Map<K, V>, key: K, value: V, max = 100) {
  map.set(key, value);
  if (map.size > max) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}

function coordKey(lat: number | null, lng: number | null): string {
  if (lat === null || lng === null) return "";
  return `${lat.toFixed(5)},${lng.toFixed(5)}`;
}

/**
 * Plans OSRM road routes (with straight-line fallback inside getDisplayRoute):
 * - pickup -> drop-off depends only on pickup/drop-off coordinates.
 * - truck -> pickup is anchored once per request + pickup pair to the first
 *   truck position available and cached, so live location ticks never re-plan.
 */
export function usePlannedRoutes(input: {
  requestId: string | null;
  pickup: LatLng | null;
  dropoff: LatLng | null;
  truck: LatLng | null;
}): PlannedRoutes {
  const pickupLat = input.pickup?.lat ?? null;
  const pickupLng = input.pickup?.lng ?? null;
  const dropoffLat = input.dropoff?.lat ?? null;
  const dropoffLng = input.dropoff?.lng ?? null;
  const truckLat = input.truck?.lat ?? null;
  const truckLng = input.truck?.lng ?? null;

  const [pdRoute, setPdRoute] = useState<RouteState>({ key: "", route: [] });
  const [tpRoute, setTpRoute] = useState<RouteState>({ key: "", route: [] });

  const pickupKey = coordKey(pickupLat, pickupLng);
  const dropoffKey = coordKey(dropoffLat, dropoffLng);
  const pdKey =
    pickupKey && dropoffKey ? `${pickupKey}|${dropoffKey}` : "";
  const tpKey = input.requestId && pdKey ? `${input.requestId}|${pdKey}` : "";

  useEffect(() => {
    if (
      !pdKey ||
      pickupLat === null ||
      pickupLng === null ||
      dropoffLat === null ||
      dropoffLng === null
    ) {
      return;
    }

    let cancelled = false;
    void getDisplayRoute(
      { lat: pickupLat, lng: pickupLng },
      { lat: dropoffLat, lng: dropoffLng },
    ).then((res) => {
      if (!cancelled) {
        setPdRoute((prev) =>
          prev.key === pdKey ? prev : { key: pdKey, route: res.route },
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [pdKey, pickupLat, pickupLng, dropoffLat, dropoffLng]);

  useEffect(() => {
    if (!tpKey || pickupLat === null || pickupLng === null) return;

    let promise = truckRoutePromises.get(tpKey);
    if (!promise) {
      let from = truckAnchors.get(tpKey);
      if (!from) {
        if (truckLat === null || truckLng === null) return;
        from = { lat: truckLat, lng: truckLng };
        rememberBounded(truckAnchors, tpKey, from);
      }

      promise = getDisplayRoute(from, { lat: pickupLat, lng: pickupLng });
      rememberBounded(truckRoutePromises, tpKey, promise);
    }

    let cancelled = false;
    void promise.then((res) => {
      if (!cancelled) {
        setTpRoute((prev) =>
          prev.key === tpKey ? prev : { key: tpKey, route: res.route },
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [tpKey, pickupLat, pickupLng, truckLat, truckLng]);

  return {
    pickupToDropoff: pdKey && pdRoute.key === pdKey ? pdRoute.route : [],
    truckToPickup: tpKey && tpRoute.key === tpKey ? tpRoute.route : [],
  };
}
