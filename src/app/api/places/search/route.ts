import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { CUSTOMER_CONFIG } from "@/lib/customer/config";
import type { PlaceSearchResult } from "@/lib/customer/types";

// Rate-limit outbound Nominatim requests to at most 1 per second.
let lastRequestAt = 0;
let queue: Promise<void> = Promise.resolve();

function fetchThrottled(url: string): Promise<Response> {
  const run = async () => {
    const waitMs = Math.max(
      0,
      lastRequestAt + CUSTOMER_CONFIG.NOMINATIM_MIN_INTERVAL_MS - Date.now(),
    );
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastRequestAt = Date.now();
    return fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": CUSTOMER_CONFIG.USER_AGENT,
        "Accept-Language": "en",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(CUSTOMER_CONFIG.NOMINATIM_TIMEOUT_MS),
    });
  };

  const next = queue.then(run, run);
  queue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

type NominatimItem = {
  place_id?: number;
  display_name?: string;
  lat?: string;
  lon?: string;
};

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    return NextResponse.json(
      { error: "Your session has expired. Sign in again." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .maybeSingle();

  if (profile?.role !== "customer") {
    return NextResponse.json(
      { error: "Only customer accounts can search for places." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 3) {
    return NextResponse.json(
      { error: "Enter at least 3 letters to search for a place." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const url =
    `${CUSTOMER_CONFIG.NOMINATIM_BASE_URL}/search?format=jsonv2&limit=5` +
    `&countrycodes=ke&q=${encodeURIComponent(q.slice(0, 120))}`;

  try {
    const response = await fetchThrottled(url);
    if (!response.ok) {
      return NextResponse.json(
        { error: "Place search is unavailable right now. Please try again, or tap the map." },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      );
    }

    const items = (await response.json()) as NominatimItem[];
    const results: PlaceSearchResult[] = (Array.isArray(items) ? items : [])
      .flatMap((item) => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lng) ||
          typeof item.display_name !== "string"
        ) {
          return [];
        }
        return [
          {
            id: String(item.place_id ?? `${lat},${lng}`),
            label: item.display_name.slice(0, 160),
            lat,
            lng,
          },
        ];
      });

    return NextResponse.json(
      { results },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Place search is unavailable right now. Please try again, or tap the map." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
