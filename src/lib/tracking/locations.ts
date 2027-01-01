import type { SupabaseClient } from "@supabase/supabase-js";
import type { RoutePoint } from "./types";

/**
 * Loads the recorded truck path for a request in chronological order.
 * Callers must verify request ownership (or use an RLS-scoped client) first.
 */
export async function loadTravelledRoute(
  admin: SupabaseClient,
  requestId: string,
): Promise<RoutePoint[]> {
  const { data, error } = await admin
    .from("request_locations")
    .select("lat, lng")
    .eq("request_id", requestId)
    .order("recorded_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(10000);

  if (error || !data) return [];

  const points: RoutePoint[] = [];
  for (const row of data) {
    if (typeof row.lat === "number" && typeof row.lng === "number") {
      points.push([row.lat, row.lng]);
    }
  }
  return points;
}
