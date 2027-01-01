"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { RoutePoint } from "./types";

export type TravelPoint = {
  id: number;
  lat: number;
  lng: number;
  status: string;
  recordedAt: string;
};

type RequestLocationsState = {
  requestId: string | null;
  points: TravelPoint[];
};

function toTravelPoint(row: unknown): (TravelPoint & { requestId: string }) | null {
  if (typeof row !== "object" || row === null) return null;
  const r = row as Record<string, unknown>;
  const id = typeof r.id === "number" ? r.id : Number(r.id);
  if (
    !Number.isFinite(id) ||
    typeof r.lat !== "number" ||
    !Number.isFinite(r.lat) ||
    typeof r.lng !== "number" ||
    !Number.isFinite(r.lng) ||
    typeof r.recorded_at !== "string" ||
    typeof r.request_id !== "string"
  ) {
    return null;
  }
  return {
    id,
    lat: r.lat,
    lng: r.lng,
    status: typeof r.status === "string" ? r.status : "",
    recordedAt: r.recorded_at,
    requestId: r.request_id,
  };
}

function mergePoints(base: TravelPoint[], extra: TravelPoint[]): TravelPoint[] {
  const byId = new Map<number, TravelPoint>();
  for (const point of base) byId.set(point.id, point);
  for (const point of extra) byId.set(point.id, point);
  if (base.length > 0 && byId.size === base.length) return base;
  return [...byId.values()].sort(
    (a, b) => a.recordedAt.localeCompare(b.recordedAt) || a.id - b.id,
  );
}

export function toTravelRoute(points: TravelPoint[]): RoutePoint[] {
  return points.map((point) => [point.lat, point.lng]);
}

/**
 * Loads request_locations for a request and appends live Realtime INSERTs.
 * Full history is reloaded on mount/reload and when the channel subscribes so
 * the travelled path survives reloads and never misses points between initial
 * load and subscription attach. RLS restricts rows to the customer or driver.
 */
export function useRequestLocations(requestId: string | null): {
  points: TravelPoint[];
} {
  const [state, setState] = useState<RequestLocationsState>({
    requestId: null,
    points: [],
  });

  useEffect(() => {
    if (!requestId) return;

    let cancelled = false;
    const supabase = createClient();

    async function load() {
      const { data } = await supabase
        .from("request_locations")
        .select("id, request_id, lat, lng, status, recorded_at")
        .eq("request_id", requestId)
        .order("recorded_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(10000);

      if (cancelled || !data) return;
      const loaded: TravelPoint[] = [];
      for (const row of data) {
        const point = toTravelPoint(row);
        if (point && point.requestId === requestId) loaded.push(point);
      }

      setState((current) => {
        const existing =
          current.requestId === requestId ? current.points : [];
        const merged = mergePoints(existing, loaded);
        return merged === existing && current.requestId === requestId
          ? current
          : { requestId: requestId!, points: merged };
      });
    }

    void load();

    const channel = supabase
      .channel(`request-locations-${requestId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "request_locations",
        },
        (payload) => {
          const point = toTravelPoint(payload.new);
          if (!point || point.requestId !== requestId) return;
          setState((current) => {
            const existing =
              current.requestId === requestId ? current.points : [];
            const merged = mergePoints(existing, [point]);
            return merged === existing
              ? current
              : { requestId: requestId!, points: merged };
          });
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void load();
      });

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [requestId]);

  return {
    points: requestId && state.requestId === requestId ? state.points : [],
  };
}
