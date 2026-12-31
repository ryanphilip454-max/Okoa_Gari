import type { SupabaseClient } from "@supabase/supabase-js";
import { CUSTOMER_CONFIG } from "@/lib/customer/config";
import type {
  LatLng,
  PlacePin,
  RequestStatus,
} from "@/lib/customer/types";
import { isTruckType, type TruckType } from "@/lib/driver/trucks";
import { sweepStalePendingPayments } from "@/lib/payments/service";

export type DriverOfferRequest = {
  id: string;
  status: RequestStatus;
  truckType: TruckType;
  vehicleReg: string;
  vehicleModel: string;
  problem: string;
  pickup: PlacePin;
  dropoff: PlacePin;
  distanceKm: number;
  totalAmount: number;
  depositAmount: number;
};

export type DriverOffer = {
  id: string;
  requestId: string;
  truckId: string;
  expiresAt: string;
  createdAt: string;
  request: DriverOfferRequest;
};

export type DriverJob = DriverOfferRequest & {
  depositDueAt: string | null;
  updatedAt: string;
  customer: { fullName: string; phone: string } | null;
  customerLocation: LatLng | null;
};

export type DriverJobState = {
  offer: DriverOffer | null;
  job: DriverJob | null;
};

export const EMPTY_DRIVER_JOB_STATE: DriverJobState = {
  offer: null,
  job: null,
};

/** Statuses shown on the driver dashboard, including the final delivered step. */
export const DRIVER_DISPLAY_JOB_STATUSES = [
  ...CUSTOMER_CONFIG.ACTIVE_JOB_STATUSES,
  "delivered",
] as const;

const REQUEST_COLUMNS =
  "id, customer_id, status, truck_type, vehicle_reg, vehicle_model, problem, pickup_label, pickup_lat, pickup_lng, dropoff_label, dropoff_lat, dropoff_lng, distance_km, total_amount, deposit_amount, deposit_due_at, customer_lat, customer_lng, updated_at";

type RequestRow = {
  id: string;
  customer_id: string;
  status: string;
  truck_type: string;
  vehicle_reg: string;
  vehicle_model: string;
  problem: string;
  pickup_label: string;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_label: string;
  dropoff_lat: number;
  dropoff_lng: number;
  distance_km: number;
  total_amount: number;
  deposit_amount: number;
  deposit_due_at: string | null;
  customer_lat: number | null;
  customer_lng: number | null;
  updated_at: string;
};

function toOfferRequest(row: RequestRow): DriverOfferRequest | null {
  if (
    !CUSTOMER_CONFIG.OPEN_REQUEST_STATUSES.includes(
      row.status as (typeof CUSTOMER_CONFIG.OPEN_REQUEST_STATUSES)[number],
    )
  ) {
    return null;
  }

  return {
    id: row.id,
    status: row.status as RequestStatus,
    truckType: isTruckType(row.truck_type) ? row.truck_type : "flatbed",
    vehicleReg: row.vehicle_reg,
    vehicleModel: row.vehicle_model,
    problem: row.problem,
    pickup: {
      lat: Number(row.pickup_lat),
      lng: Number(row.pickup_lng),
      label: row.pickup_label,
    },
    dropoff: {
      lat: Number(row.dropoff_lat),
      lng: Number(row.dropoff_lng),
      label: row.dropoff_label,
    },
    distanceKm: Number(row.distance_km),
    totalAmount: row.total_amount,
    depositAmount: row.deposit_amount,
  };
}

/**
 * Treats expired offers and unpaid, overdue deposit windows as expired even
 * when the expire-stale cron has not run yet.
 */
export async function expireDriverStaleState(
  admin: SupabaseClient,
  truckId: string,
): Promise<void> {
  const nowIso = new Date().toISOString();

  await admin
    .from("job_offers")
    .update({ status: "expired" })
    .eq("truck_id", truckId)
    .eq("status", "pending")
    .lt("expires_at", nowIso);

  const { data: overdue } = await admin
    .from("requests")
    .select("id")
    .eq("truck_id", truckId)
    .eq("status", "awaiting_deposit")
    .lt("deposit_due_at", nowIso);

  for (const row of overdue ?? []) {
    // Verify stale pending payments first so a stuck row that Paystack already
    // confirmed failed does not hold a truck forever, while genuinely pending or
    // late-succeeded payments always block release.
    await sweepStalePendingPayments(admin, {
      truckId,
      requestId: row.id,
    });

    const { data: payment } = await admin
      .from("payments")
      .select("id")
      .eq("request_id", row.id)
      .neq("status", "failed")
      .limit(1)
      .maybeSingle();

    if (payment) continue;

    const { data: released } = await admin
      .from("requests")
      .update({
        status: "searching",
        truck_id: null,
        deposit_due_at: null,
      })
      .eq("id", row.id)
      .eq("status", "awaiting_deposit")
      .eq("truck_id", truckId)
      .lt("deposit_due_at", nowIso)
      .select("id")
      .maybeSingle();

    if (released) {
      await admin
        .from("job_offers")
        .update({
          status: "expired",
          reason: CUSTOMER_CONFIG.DEPOSIT_EXPIRED_REASON,
        })
        .eq("request_id", row.id)
        .eq("truck_id", truckId)
        .eq("status", "accepted");
    }
  }

  // Requests already released by cron are left untouched here: deriving their
  // state in the loaders avoids a read-then-write race with an in-flight
  // acceptOffer (offer accepted in step 1, request set awaiting_deposit in step 2).
}

export async function loadDriverJobState(
  admin: SupabaseClient,
  truckId: string,
  driverId: string,
): Promise<DriverJobState> {
  await expireDriverStaleState(admin, truckId);

  const { data: offerRow } = await admin
    .from("job_offers")
    .select("id, request_id, truck_id, status, expires_at, created_at")
    .eq("truck_id", truckId)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let offer: DriverOffer | null = null;
  if (offerRow) {
    const { data: requestRow } = await admin
      .from("requests")
      .select(REQUEST_COLUMNS)
      .eq("id", offerRow.request_id)
      .maybeSingle();

    if (
      requestRow &&
      requestRow.customer_id !== driverId &&
      requestRow.status === "searching"
    ) {
      const parsed = toOfferRequest(requestRow as RequestRow);
      if (parsed) {
        offer = {
          id: offerRow.id,
          requestId: offerRow.request_id,
          truckId: offerRow.truck_id,
          expiresAt: offerRow.expires_at,
          createdAt: offerRow.created_at,
          request: parsed,
        };
      }
    }
  }

  const { data: jobRow } = await admin
    .from("requests")
    .select(REQUEST_COLUMNS)
    .eq("truck_id", truckId)
    .in("status", [...DRIVER_DISPLAY_JOB_STATUSES])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let job: DriverJob | null = null;
  if (jobRow) {
    const parsed = toOfferRequest(jobRow as RequestRow);
    if (parsed) {
      let customer: DriverJob["customer"] = null;

      // Contact details are revealed only once the customer has accepted the
      // driver (request status 'accepted' or later), never before the deposit.
      if (
        parsed.status !== "awaiting_deposit" &&
        parsed.status !== "searching"
      ) {
        const { data: profile } = await admin
          .from("profiles")
          .select("full_name, phone")
          .eq("id", jobRow.customer_id)
          .maybeSingle();
        if (profile) {
          customer = {
            fullName: profile.full_name ?? "Customer",
            phone: profile.phone ?? "",
          };
        }
      }

      const lat = jobRow.customer_lat;
      const lng = jobRow.customer_lng;

      job = {
        ...parsed,
        depositDueAt: jobRow.deposit_due_at ?? null,
        updatedAt: jobRow.updated_at,
        customer,
        customerLocation:
          typeof lat === "number" && typeof lng === "number"
            ? { lat, lng }
            : null,
      };
    }
  }

  return { offer, job };
}
