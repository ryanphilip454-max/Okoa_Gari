import type { SupabaseClient } from "@supabase/supabase-js";
import { CUSTOMER_CONFIG } from "./config";
import type { TruckType } from "@/lib/driver/trucks";

type TruckRow = {
  id: string;
  plate: string;
  type: string;
  is_approved: boolean;
  is_available: boolean;
  lat: number | null;
  lng: number | null;
  location_at: string | null;
};

export type EligibilityResult =
  | { ok: true; plate: string }
  | { ok: false; error: string };

/**
 * Verifies every condition enforced by nearby_trucks plus per-request exclusions
 * before a server action creates a pending job offer.
 */
export async function checkTruckEligible(
  admin: SupabaseClient,
  input: {
    truckId: string;
    truckType: TruckType;
    requestId?: string;
    offeredTruckIds?: string[];
  },
): Promise<EligibilityResult> {
  const { data: truck, error: truckError } = await admin
    .from("trucks")
    .select(
      "id, plate, type, is_approved, is_available, lat, lng, location_at",
    )
    .eq("id", input.truckId)
    .maybeSingle();

  if (truckError || !truck) {
    return { ok: false, error: "That truck is no longer available. Refresh the list." };
  }

  const row = truck as TruckRow;
  if (row.type !== input.truckType) {
    return { ok: false, error: "That truck does not match your chosen truck type." };
  }
  if (!row.is_approved || !row.is_available) {
    return { ok: false, error: "That truck is not available right now. Refresh the list." };
  }
  if (row.lat === null || row.lng === null || !row.location_at) {
    return { ok: false, error: "That truck has not shared a location recently. Refresh the list." };
  }

  const ageMs = Date.now() - Date.parse(row.location_at);
  if (!Number.isFinite(ageMs) || ageMs > CUSTOMER_CONFIG.RECENT_LOCATION_MINUTES * 60_000) {
    return { ok: false, error: "That truck has not shared a location recently. Refresh the list." };
  }

  if (input.offeredTruckIds?.includes(row.id)) {
    return { ok: false, error: "That truck was already offered for this request." };
  }

  const { data: activeJob, error: activeError } = await admin
    .from("requests")
    .select("id")
    .eq("truck_id", row.id)
    .in("status", [...CUSTOMER_CONFIG.ACTIVE_JOB_STATUSES])
    .limit(1)
    .maybeSingle();

  if (activeError) {
    return { ok: false, error: "We could not check that truck's availability. Please try again." };
  }
  if (activeJob) {
    return { ok: false, error: "That truck is busy with another job. Refresh the list." };
  }

  if (input.requestId) {
    const { data: existingOffer, error: offerError } = await admin
      .from("job_offers")
      .select("id")
      .eq("request_id", input.requestId)
      .eq("truck_id", row.id)
      .limit(1)
      .maybeSingle();

    if (offerError) {
      return { ok: false, error: "We could not check previous offers. Please try again." };
    }
    if (existingOffer) {
      return { ok: false, error: "That truck was already offered for this request." };
    }
  }

  return { ok: true, plate: row.plate };
}
