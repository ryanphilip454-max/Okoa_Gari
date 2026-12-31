import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { CUSTOMER_CONFIG } from "./config";
import type {
  AssignedTruck,
  CustomerState,
  OfferStatus,
  OfferSummary,
  RequestStatus,
  RequestSummary,
} from "./types";
import { isTruckType, type TruckType } from "@/lib/driver/trucks";
import { listPaymentsForRequest } from "@/lib/payments/service";

const EMPTY_STATE: CustomerState = {
  request: null,
  offers: [],
  activeOffer: null,
  latestInactiveOffer: null,
  assignedTruck: null,
  payments: [],
  refundDue: false,
  refundMessage: null,
};

const RECENT_COMPLETED_WINDOW_MS = 2 * 60 * 60 * 1000;

// Cookie-backed dismissal of completed jobs on /customer so "Request another tow"
// survives page reloads without changing the database schema. HTTP-only, written
// only by the dismissCompletedRequest Server Action after an ownership check.
export const DISMISSED_COMPLETED_COOKIE = "okoa_dismissed_completed_jobs";
export const MAX_DISMISSED_COMPLETED_IDS = 30;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseDismissedCompletedIds(
  raw: string | undefined | null,
): string[] {
  if (!raw) return [];
  const ids = new Set<string>();
  for (const part of raw.split(",")) {
    const id = part.trim();
    if (UUID_PATTERN.test(id)) ids.add(id);
  }
  return [...ids].slice(-MAX_DISMISSED_COMPLETED_IDS);
}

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

/**
 * Releases requests whose 5-minute deposit window expired even if the cron job
 * has not run yet, and annotates the offer released by that same atomic update.
 * Requests already released by cron are surfaced in loadCustomerState instead of
 * a separate read-then-write pass, so we never race with an in-flight acceptOffer
 * (which sets the offer accepted just before setting the request awaiting_deposit).
 */
export async function expireStaleDepositWindows(
  admin: SupabaseClient,
  customerId: string,
): Promise<void> {
  const nowIso = new Date().toISOString();

  const { data: overdue } = await admin
    .from("requests")
    .select("id")
    .eq("customer_id", customerId)
    .eq("status", "awaiting_deposit")
    .lt("deposit_due_at", nowIso);

  for (const row of overdue ?? []) {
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
        .eq("status", "accepted");
    }
  }
}

export async function loadCustomerState(
  admin: SupabaseClient,
  customerId: string,
  extraDismissedCompletedIds: readonly string[] = [],
): Promise<CustomerState> {
  const fetchOpenRow = () =>
    admin
      .from("requests")
      .select(
        "id, status, truck_id, truck_type, vehicle_reg, vehicle_model, problem, pickup_label, pickup_lat, pickup_lng, dropoff_label, dropoff_lat, dropoff_lng, distance_km, total_amount, deposit_amount, deposit_due_at, created_at, updated_at",
      )
      .eq("customer_id", customerId)
      .in("status", [...CUSTOMER_CONFIG.OPEN_REQUEST_STATUSES])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

  let { data: openRow, error: requestError } = await fetchOpenRow();
  if (requestError) {
    // One short retry smooths over transient network blips before giving up.
    await new Promise((resolve) => setTimeout(resolve, 350));
    ({ data: openRow, error: requestError } = await fetchOpenRow());
  }

  if (requestError) return EMPTY_STATE;

  let requestRow = openRow ?? null;
  if (!requestRow) {
    // Surface a just-finished job so the completed view and its receipt link stay
    // visible after payment and page reloads. `completed` is intentionally not in
    // OPEN_REQUEST_STATUSES so it never blocks starting a new request.
    const sinceIso = new Date(
      Date.now() - RECENT_COMPLETED_WINDOW_MS,
    ).toISOString();
    const cookieStore = await cookies();
    const dismissedCompletedIds = [
      ...new Set([
        ...parseDismissedCompletedIds(
          cookieStore.get(DISMISSED_COMPLETED_COOKIE)?.value,
        ),
        ...extraDismissedCompletedIds,
      ]),
    ].filter((id) => UUID_PATTERN.test(id));

    let completedQuery = admin
      .from("requests")
      .select(
        "id, status, truck_id, truck_type, vehicle_reg, vehicle_model, problem, pickup_label, pickup_lat, pickup_lng, dropoff_label, dropoff_lat, dropoff_lng, distance_km, total_amount, deposit_amount, deposit_due_at, created_at, updated_at",
      )
      .eq("customer_id", customerId)
      .eq("status", "completed")
      .gt("updated_at", sinceIso)
      .order("updated_at", { ascending: false });

    if (dismissedCompletedIds.length > 0) {
      completedQuery = completedQuery.not(
        "id",
        "in",
        `(${dismissedCompletedIds.join(",")})`,
      );
    }

    const { data: completedRow } = await completedQuery
      .limit(1)
      .maybeSingle();
    requestRow = completedRow ?? null;
  }

  let lateRefundRequest = false;
  if (!requestRow) {
    // A late deposit that succeeded after release/cancellation stays visible so
    // the customer always sees the manual refund notice and reference.
    const { data: cancelledCandidates } = await admin
      .from("requests")
      .select("id")
      .eq("customer_id", customerId)
      .eq("status", "cancelled")
      .order("updated_at", { ascending: false })
      .limit(20);

    const candidateIds = (cancelledCandidates ?? []).map(
      (row) => row.id as string,
    );
    if (candidateIds.length) {
      const { data: paidDepositRows } = await admin
        .from("payments")
        .select("request_id")
        .in("request_id", candidateIds)
        .eq("kind", "deposit")
        .eq("status", "success");

      const paidRequestIds = new Set(
        (paidDepositRows ?? []).map((row) => row.request_id as string),
      );
      const lateRequestId = candidateIds.find((id) => paidRequestIds.has(id));
      if (lateRequestId) {
        const { data: cancelledRow } = await admin
          .from("requests")
          .select(
            "id, status, truck_id, truck_type, vehicle_reg, vehicle_model, problem, pickup_label, pickup_lat, pickup_lng, dropoff_label, dropoff_lat, dropoff_lng, distance_km, total_amount, deposit_amount, deposit_due_at, created_at, updated_at",
          )
          .eq("id", lateRequestId)
          .eq("customer_id", customerId)
          .eq("status", "cancelled")
          .maybeSingle();
        if (cancelledRow) {
          requestRow = cancelledRow;
          lateRefundRequest = true;
        }
      }
    }
  }

  if (!requestRow || (!isOpenRequestStatus(requestRow.status) && requestRow.status !== "completed" && requestRow.status !== "cancelled")) {
    return EMPTY_STATE;
  }

  const { data: offerRows } = await admin
    .from("job_offers")
    .select("id, request_id, truck_id, status, reason, expires_at, created_at")
    .eq("request_id", requestRow.id)
    .order("created_at", { ascending: true });

  const truckIds = Array.from(
    new Set(
      [
        ...(offerRows ?? []).map((row) => row.truck_id),
        ...(requestRow.truck_id ? [requestRow.truck_id] : []),
      ].filter((id): id is string => typeof id === "string"),
    ),
  );

  const truckInfo = new Map<
    string,
    { plate: string; driverName: string; driverPhone: string }
  >();
  const truckLocations = new Map<
    string,
    { lat: number | null; lng: number | null; locationAt: string | null }
  >();

  if (truckIds.length) {
    const { data: trucks } = await admin
      .from("trucks")
      .select("id, plate, driver_id, lat, lng, location_at")
      .in("id", truckIds);

    const driverIds = Array.from(new Set((trucks ?? []).map((t) => t.driver_id)));
    const { data: profiles } = driverIds.length
      ? await admin
          .from("profiles")
          .select("id, full_name, phone")
          .in("id", driverIds)
      : { data: [] };

    const names = new Map(
      (profiles ?? []).map((p) => [
        p.id,
        {
          fullName: p.full_name ?? "Tow driver",
          phone: p.phone ?? "",
        },
      ]),
    );
    for (const truck of trucks ?? []) {
      truckInfo.set(truck.id, {
        plate: truck.plate,
        driverName: names.get(truck.driver_id)?.fullName ?? "Tow driver",
        driverPhone: names.get(truck.driver_id)?.phone ?? "",
      });
      truckLocations.set(truck.id, {
        lat: typeof truck.lat === "number" ? truck.lat : null,
        lng: typeof truck.lng === "number" ? truck.lng : null,
        locationAt: truck.location_at ?? null,
      });
    }
  }

  const offers: OfferSummary[] = (offerRows ?? []).flatMap((row) => {
    // An accepted offer on a request that is searching again (or assigned to a
    // different truck) was released when its deposit window expired — possibly
    // by cron, which leaves the offer row itself accepted.
    const releasedByDepositExpiry =
      row.status === "accepted" &&
      (requestRow.status === "searching" ||
        row.truck_id !== requestRow.truck_id);
    const status = releasedByDepositExpiry
      ? "expired"
      : effectiveOfferStatus(row.status, row.expires_at);
    if (!status) return [];
    const info = truckInfo.get(row.truck_id);
    const reason = releasedByDepositExpiry
      ? (typeof row.reason === "string" && row.reason
          ? row.reason
          : CUSTOMER_CONFIG.DEPOSIT_EXPIRED_REASON)
      : typeof row.reason === "string"
        ? row.reason
        : null;
    return [
      {
        id: row.id,
        truckId: row.truck_id,
        status,
        reason,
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
    depositDueAt: requestRow.deposit_due_at ?? null,
    createdAt: requestRow.created_at,
    updatedAt: requestRow.updated_at,
  };

  let assignedTruck: AssignedTruck | null = null;
  if (
    requestRow.truck_id &&
    (requestRow.status === "delivered" ||
      requestRow.status === "completed" ||
      CUSTOMER_CONFIG.ACTIVE_JOB_STATUSES.includes(
        requestRow.status as (typeof CUSTOMER_CONFIG.ACTIVE_JOB_STATUSES)[number],
      ))
  ) {
    const info = truckInfo.get(requestRow.truck_id);
    const location = truckLocations.get(requestRow.truck_id);
    if (info && location) {
      assignedTruck = {
        truckId: requestRow.truck_id,
        plate: info.plate,
        driverName: info.driverName,
        driverPhone: info.driverPhone,
        lat: location.lat,
        lng: location.lng,
        locationAt: location.locationAt,
      };
    }
  }

  const activeOffer =
    offers.find((offer) => offer.status === "pending") ?? null;
  const latestInactiveOffer =
    [...offers]
      .reverse()
      .find((offer) => offer.status === "rejected" || offer.status === "expired") ??
    null;

  const payments = await listPaymentsForRequest(admin, requestRow.id);
  const paidDeposit = payments.find(
    (payment) => payment.kind === "deposit" && payment.status === "success",
  );
  const refundDue = Boolean(
    lateRefundRequest && requestRow.status === "cancelled" && paidDeposit,
  );
  const refundMessage =
    refundDue && paidDeposit
      ? `Your deposit was paid, but the truck had already been released or this request was cancelled, so it is now closed. A manual refund is due to your M-Pesa line — please quote payment reference ${paidDeposit.reference}.`
      : null;

  return {
    request,
    offers,
    activeOffer,
    latestInactiveOffer,
    assignedTruck,
    payments,
    refundDue,
    refundMessage,
  };
}
