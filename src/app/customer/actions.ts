"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { CUSTOMER_CONFIG } from "@/lib/customer/config";
import { checkTruckEligible } from "@/lib/customer/eligibility";
import { getRoadRoute, makeQuote } from "@/lib/customer/osrm";
import {
  expireStaleDepositWindows,
  expireStaleOffers,
  loadCustomerState,
} from "@/lib/customer/state";
import type { CustomerState, PlacePin, Quote } from "@/lib/customer/types";
import {
  cleanText,
  haversineKm,
  isInsideNairobi,
  isValidPin,
} from "@/lib/customer/validation";
import { isTruckType, type TruckType } from "@/lib/driver/trucks";

export type CustomerActionResult<T = undefined> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

type AuthFailure = { ok: false; error: string };

async function getAuthenticatedCustomer(): Promise<
  { userId: string } | AuthFailure
> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    return { ok: false, error: "Your session has expired. Sign in again." };
  }

  const admin = createAdminClient();
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .maybeSingle();

  if (profileError) {
    return {
      ok: false,
      error: "We could not verify your account. Please try again.",
    };
  }
  if (profile?.role !== "customer") {
    return { ok: false, error: "Only customer accounts can request a tow." };
  }

  return { userId: data.user.id };
}

async function priceTrip(
  admin: ReturnType<typeof createAdminClient>,
  pickup: PlacePin,
  dropoff: PlacePin,
  truckType: TruckType,
): Promise<CustomerActionResult<{ quote: Quote }>> {
  if (!isInsideNairobi(pickup)) {
    return {
      ok: false,
      error: "Pickup must be inside Nairobi. Move the pickup pin and try again.",
    };
  }

  if (haversineKm(pickup, dropoff) > CUSTOMER_CONFIG.MAX_TRIP_KM) {
    return {
      ok: false,
      error: `The trip must be at most ${CUSTOMER_CONFIG.MAX_TRIP_KM} km. Choose a closer drop-off.`,
    };
  }

  const routeResult = await getRoadRoute(pickup, dropoff);
  if (!routeResult.ok) return routeResult;

  const { data: rate, error: rateError } = await admin
    .from("rates")
    .select("truck_type, base_fee, included_km, per_km")
    .eq("truck_type", truckType)
    .maybeSingle();

  if (rateError || !rate) {
    return { ok: false, error: "We could not load the pricing rates. Please try again." };
  }

  return {
    ok: true,
    quote: makeQuote(routeResult.distanceKm, rate, routeResult.route),
  };
}

async function syncCustomerExpiry(admin: ReturnType<typeof createAdminClient>, customerId: string) {
  await expireStaleOffers(admin, customerId);
  await expireStaleDepositWindows(admin, customerId);
}

/** Loads the customer's already-open request so duplicate creates show it instead of failing. */
async function loadExistingOpenRequestState(
  admin: ReturnType<typeof createAdminClient>,
  customerId: string,
): Promise<CustomerActionResult<{ state: CustomerState }>> {
  await syncCustomerExpiry(admin, customerId);
  const state = await loadCustomerState(admin, customerId);

  if (!state.request) {
    return {
      ok: false,
      error: "We could not load your open request. Please refresh and try again.",
    };
  }

  revalidatePath("/customer");
  return { ok: true, state };
}

/** Used for client refetch on Realtime events and reconnection. */
export async function getCustomerState(): Promise<
  CustomerActionResult<{ state: CustomerState }>
> {
  const auth = await getAuthenticatedCustomer();
  if ("error" in auth) return auth;

  const admin = createAdminClient();
  await syncCustomerExpiry(admin, auth.userId);
  return { ok: true, state: await loadCustomerState(admin, auth.userId) };
}

export async function calculateQuote(input: {
  pickup: unknown;
  dropoff: unknown;
  type: unknown;
}): Promise<CustomerActionResult<{ quote: Quote }>> {
  const auth = await getAuthenticatedCustomer();
  if ("error" in auth) return auth;

  if (!isTruckType(input?.type)) {
    return { ok: false, error: "Choose a truck type: flatbed or hook." };
  }
  if (!isValidPin(input?.pickup) || !isValidPin(input?.dropoff)) {
    return { ok: false, error: "Set both a pickup and a drop-off on the map." };
  }

  return priceTrip(createAdminClient(), input.pickup, input.dropoff, input.type);
}

export async function createRequestAndOffer(input: {
  vehicleReg: unknown;
  vehicleModel: unknown;
  problem: unknown;
  type: unknown;
  pickup: unknown;
  dropoff: unknown;
  truckId: unknown;
}): Promise<CustomerActionResult<{ state: CustomerState }>> {
  const auth = await getAuthenticatedCustomer();
  if ("error" in auth) return auth;

  const vehicleReg = cleanText(input?.vehicleReg, 15).toUpperCase();
  const vehicleModel = cleanText(input?.vehicleModel, 80);
  const problem = cleanText(input?.problem, 1000);

  if (vehicleReg.length < 2) {
    return { ok: false, error: "Enter the vehicle registration number." };
  }
  if (vehicleModel.length < 2) {
    return { ok: false, error: "Enter the vehicle model." };
  }
  if (problem.length < 5) {
    return { ok: false, error: "Describe the problem in a few words." };
  }
  if (!isTruckType(input?.type)) {
    return { ok: false, error: "Choose a truck type: flatbed or hook." };
  }
  if (!isValidPin(input?.pickup) || !isValidPin(input?.dropoff)) {
    return { ok: false, error: "Set both a pickup and a drop-off on the map." };
  }
  if (typeof input?.truckId !== "string" || !input.truckId.trim()) {
    return { ok: false, error: "Choose a truck to send the request to." };
  }

  const admin = createAdminClient();
  const { data: existingOpen } = await admin
    .from("requests")
    .select("id")
    .eq("customer_id", auth.userId)
    .in("status", [...CUSTOMER_CONFIG.OPEN_REQUEST_STATUSES])
    .limit(1)
    .maybeSingle();

  if (existingOpen) {
    return loadExistingOpenRequestState(admin, auth.userId);
  }

  // Distance and amounts are always recalculated on the server from the pins.
  const priced = await priceTrip(
    admin,
    input.pickup,
    input.dropoff,
    input.type,
  );
  if (!priced.ok) return priced;

  const eligibility = await checkTruckEligible(admin, {
    truckId: input.truckId,
    truckType: input.type,
  });
  if (!eligibility.ok) return eligibility;

  const { data: createdRequest, error: insertError } = await admin
    .from("requests")
    .insert({
      customer_id: auth.userId,
      truck_id: null,
      truck_type: input.type,
      vehicle_reg: vehicleReg,
      vehicle_model: vehicleModel,
      problem,
      pickup_label: input.pickup.label.trim().slice(0, 160),
      pickup_lat: input.pickup.lat,
      pickup_lng: input.pickup.lng,
      dropoff_label: input.dropoff.label.trim().slice(0, 160),
      dropoff_lat: input.dropoff.lat,
      dropoff_lng: input.dropoff.lng,
      distance_km: priced.quote.distanceKm,
      total_amount: priced.quote.total,
      deposit_amount: priced.quote.deposit,
      status: "searching",
    })
    .select("id")
    .single();

  if (insertError || !createdRequest) {
    // Concurrent creates can both pass the pre-check above; one_open_request_per_customer
    // then rejects the second insert. Return the winning open request so the UI shows it.
    const isOpenRequestConflict =
      insertError?.code === "23505" &&
      (insertError.message?.includes("one_open_request_per_customer") ||
        insertError.details?.includes("one_open_request_per_customer"));

    if (isOpenRequestConflict) {
      return loadExistingOpenRequestState(admin, auth.userId);
    }

    return {
      ok: false,
      error: "We could not create your request. Please try again.",
    };
  }

  const expiresAt = new Date(
    Date.now() + CUSTOMER_CONFIG.OFFER_TTL_MS,
  ).toISOString();
  const { error: offerError } = await admin.from("job_offers").insert({
    request_id: createdRequest.id,
    truck_id: input.truckId,
    status: "pending",
    expires_at: expiresAt,
  });

  if (offerError) {
    // Keep the customer able to retry without leaving an orphan searching request.
    await admin.from("requests").delete().eq("id", createdRequest.id);
    return {
      ok: false,
      error: "We could not send the offer to that driver. Please choose another truck.",
    };
  }

  revalidatePath("/customer");
  return { ok: true, state: await loadCustomerState(admin, auth.userId) };
}

export async function chooseAnotherTruck(input: {
  truckId: unknown;
}): Promise<CustomerActionResult<{ state: CustomerState }>> {
  const auth = await getAuthenticatedCustomer();
  if ("error" in auth) return auth;

  if (typeof input?.truckId !== "string" || !input.truckId.trim()) {
    return { ok: false, error: "Choose a truck to send the request to." };
  }

  const admin = createAdminClient();
  await syncCustomerExpiry(admin, auth.userId);
  const state = await loadCustomerState(admin, auth.userId);

  if (!state.request) {
    return { ok: false, error: "We could not find your open request." };
  }
  if (state.request.status !== "searching") {
    return { ok: false, error: "This request is no longer searching for a truck." };
  }
  if (state.activeOffer) {
    return {
      ok: false,
      error: "Wait for the current driver to respond before choosing another truck.",
    };
  }

  const eligibility = await checkTruckEligible(admin, {
    truckId: input.truckId,
    truckType: state.request.truckType,
    requestId: state.request.id,
    offeredTruckIds: state.offers.map((offer) => offer.truckId),
  });
  if (!eligibility.ok) return eligibility;

  const expiresAt = new Date(
    Date.now() + CUSTOMER_CONFIG.OFFER_TTL_MS,
  ).toISOString();
  const { error } = await admin.from("job_offers").insert({
    request_id: state.request.id,
    truck_id: input.truckId,
    status: "pending",
    expires_at: expiresAt,
  });

  if (error) {
    return {
      ok: false,
      error: "We could not send the offer to that driver. Please try again.",
    };
  }

  revalidatePath("/customer");
  return { ok: true, state: await loadCustomerState(admin, auth.userId) };
}

export async function cancelOpenRequest(): Promise<
  CustomerActionResult<{ state: CustomerState }>
> {
  const auth = await getAuthenticatedCustomer();
  if ("error" in auth) return auth;

  const admin = createAdminClient();
  await syncCustomerExpiry(admin, auth.userId);
  const state = await loadCustomerState(admin, auth.userId);

  if (!state.request) {
    return { ok: false, error: "There is no open request to cancel." };
  }
  if (
    state.request.status !== "searching" &&
    state.request.status !== "awaiting_deposit"
  ) {
    return {
      ok: false,
      error: "You can only cancel while searching for a truck or waiting for the deposit.",
    };
  }

  const { error: requestError } = await admin
    .from("requests")
    .update({ status: "cancelled", truck_id: null, deposit_due_at: null })
    .eq("id", state.request.id)
    .eq("customer_id", auth.userId);

  if (requestError) {
    return { ok: false, error: "We could not cancel your request. Please try again." };
  }

  // Expire any pending or accepted offer when the request is cancelled.
  await admin
    .from("job_offers")
    .update({ status: "expired" })
    .eq("request_id", state.request.id)
    .in("status", ["pending", "accepted"]);

  revalidatePath("/customer");
  return { ok: true, state: await loadCustomerState(admin, auth.userId) };
}

export async function expireStaleOffer(): Promise<
  CustomerActionResult<{ state: CustomerState }>
> {
  const auth = await getAuthenticatedCustomer();
  if ("error" in auth) return auth;

  const admin = createAdminClient();
  await syncCustomerExpiry(admin, auth.userId);
  return { ok: true, state: await loadCustomerState(admin, auth.userId) };
}
