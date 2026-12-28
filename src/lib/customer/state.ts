import type { SupabaseClient } from "@supabase/supabase-js";
import { CUSTOMER_CONFIG } from "./config";
import type {
  CustomerState,
  OfferStatus,
  OfferSummary,
  RequestStatus,
  RequestSummary,
} from "./types";
import { isTruckType, type TruckType } from "@/lib/driver/trucks";

const EMPTY_STATE: CustomerState = {
  request: null,
  offers: [],
  activeOffer: null,
  latestInactiveOffer: null,
};

export function isOpenRequestStatus(value: unknown): value is RequestStatus {
  return (
    typeof value === "string" &&
    (CUSTOMER_CONFIG.OPEN_REQUEST_STATUSES as readonly string[]).includes(value)
  );
}

export function effectiveOfferStatus(
  status: unknown,
  expiresAt: string,
): OfferStatus | null {
  if (
    status !== "pending" &&
    status !== "accepted" &&
    status !== "rejected" &&
    status !== "expired"
  ) {
    return null;
  }

  if (status === "pending" && Date.parse(expiresAt) <= Date.now()) {
    return "expired";
  }
  return status;
}

/**
 * Marks pending offers whose expiry time has passed as expired so the database
 * agrees with what the customer sees even before the cron job runs.
 */
export async function expireStaleOffers(
  admin: SupabaseClient,
  customerId: string,
): Promise<void> {
  const { data: openRequests, error: requestError } = await admin
    .from("requests")
    .select("id")
    .eq("customer_id", customerId)
    .in("status", [...CUSTOMER_CONFIG.OPEN_REQUEST_STATUSES]);

  if (requestError || !openRequests?.length) return;

  await admin
    .from("job_offers")
    .update({ status: "expired" })
    .in(
      "request_id",
      openRequests.map((row) => row.id),
    )
    .eq("status", "pending")
    .lt("expires_at", new Date().toISOString());
}

export async function loadCustomerState(
  admin: SupabaseClient,
  customerId: string,
): Promise<CustomerState> {
  const { data: requestRow, error: requestError } = await admin
    .from("requests")
    .select(
      "id, status, truck_type, vehicle_reg, vehicle_model, problem, pickup_label, pickup_lat, pickup_lng, dropoff_label, dropoff_lat, dropoff_lng, distance_km, total_amount, deposit_amount, created_at",
    )
    .eq("customer_id", customerId)
    .in("status", [...CUSTOMER_CONFIG.OPEN_REQUEST_STATUSES])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (requestError) return EMPTY_STATE;
  if (!requestRow || !isOpenRequestStatus(requestRow.status)) return EMPTY_STATE;

  const { data: offerRows } = await admin
    .from("job_offers")
    .select("id, request_id, truck_id, status, reason, expires_at, created_at")
    .eq("request_id", requestRow.id)
    .order("created_at", { ascending: true });

  const truckIds = Array.from(
    new Set((offerRows ?? []).map((row) => row.truck_id)),
  );

  const truckInfo = new Map<
    string,
    { plate: string; driverName: string }
  >();

  if (truckIds.length) {
    const { data: trucks } = await admin
      .from("trucks")
      .select("id, plate, driver_id")
      .in("id", truckIds);

    const driverIds = Array.from(new Set((trucks ?? []).map((t) => t.driver_id)));
    const { data: profiles } = driverIds.length
      ? await admin
          .from("profiles")
          .select("id, full_name")
          .in("id", driverIds)
      : { data: [] };

    const names = new Map(
      (profiles ?? []).map((p) => [p.id, p.full_name ?? "Tow driver"]),
    );
    for (const truck of trucks ?? []) {
      truckInfo.set(truck.id, {
        plate: truck.plate,
        driverName: names.get(truck.driver_id) ?? "Tow driver",
      });
    }
  }

  const offers: OfferSummary[] = (offerRows ?? []).flatMap((row) => {
    const status = effectiveOfferStatus(row.status, row.expires_at);
    if (!status) return [];
    const info = truckInfo.get(row.truck_id);
    return [
      {
        id: row.id,
        truckId: row.truck_id,
        status,
        reason: typeof row.reason === "string" ? row.reason : null,
        expiresAt: row.expires_at,
        createdAt: row.created_at,
        plate: info?.plate ?? "",
        driverName: info?.driverName ?? "Tow driver",
      },
    ];
  });

  const request: RequestSummary = {
    id: requestRow.id,
    status: requestRow.status,
    truckType: isTruckType(requestRow.truck_type)
      ? (requestRow.truck_type as TruckType)
      : "flatbed",
    vehicleReg: requestRow.vehicle_reg,
    vehicleModel: requestRow.vehicle_model,
    problem: requestRow.problem,
    pickup: {
      lat: Number(requestRow.pickup_lat),
      lng: Number(requestRow.pickup_lng),
      label: requestRow.pickup_label,
    },
    dropoff: {
      lat: Number(requestRow.dropoff_lat),
      lng: Number(requestRow.dropoff_lng),
      label: requestRow.dropoff_label,
    },
    distanceKm: Number(requestRow.distance_km),
    totalAmount: requestRow.total_amount,
    depositAmount: requestRow.deposit_amount,
    createdAt: requestRow.created_at,
  };

  const activeOffer =
    offers.find((offer) => offer.status === "pending") ?? null;
  const latestInactiveOffer =
    [...offers]
      .reverse()
      .find((offer) => offer.status === "rejected" || offer.status === "expired") ??
    null;

  return { request, offers, activeOffer, latestInactiveOffer };
}
