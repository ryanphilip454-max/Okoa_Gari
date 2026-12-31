"use server";

import { revalidatePath } from "next/cache";
import { CUSTOMER_CONFIG } from "@/lib/customer/config";
import { cleanText } from "@/lib/customer/validation";
import { validateKenyanPlate } from "@/lib/driver/plate";
import {
  DRIVER_JOB_HISTORY_PAGE_SIZE,
  listDriverJobHistoryPage,
  type DriverJobHistoryItem,
} from "@/lib/driver/job-history";
import {
  EMPTY_DRIVER_JOB_STATE,
  expireDriverStaleState,
  loadDriverJobState,
  type DriverJobState,
} from "@/lib/driver/jobs";
import {
  isTruckType,
  toTruckSummary,
  type TruckSummary,
} from "@/lib/driver/trucks";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const FLEET_LIMIT = 5;

export type RegisterTruckResult =
  | { ok: true; truck: TruckSummary }
  | { ok: false; error: string };

export type AvailabilityResult =
  | { ok: true; isAvailable: boolean }
  | { ok: false; error: string };

export type DriverActionResult =
  | ({ ok: true; state: DriverJobState } & { message?: string })
  | { ok: false; error: string; state?: DriverJobState };

type AuthError = { error: string };

async function getAuthenticatedDriver(): Promise<
  { userId: string } | AuthError
> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    return { error: "Your session has expired. Sign in again." };
  }

  const admin = createAdminClient();
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .maybeSingle();

  if (profileError) {
    return { error: "We could not verify your account. Please try again." };
  }

  if (profile?.role !== "driver") {
    return { error: "Only driver accounts can perform driver actions." };
  }

  return { userId: data.user.id };
}

async function getDriverTruck(
  admin: ReturnType<typeof createAdminClient>,
  driverId: string,
) {
  const { data, error } = await admin
    .from("trucks")
    .select("id, is_approved, is_available")
    .eq("driver_id", driverId)
    .maybeSingle();

  return { truck: data ?? null, error };
}

function getRegisterErrorMessage(message: string, code?: string): string {
  const detail = message.toLowerCase();

  if (code === "23505" || detail.includes("duplicate key")) {
    if (detail.includes("trucks_driver_id_key") || detail.includes("driver_id")) {
      return "You already have a truck registered. Each driver can register only one truck.";
    }
    if (detail.includes("trucks_plate_key") || detail.includes("plate")) {
      return "That number plate is already registered. Check the plate and try again.";
    }
  }

  if (detail.includes("maximum of 5 trucks") || code === "P0001") {
    return `The fleet limit of ${FLEET_LIMIT} trucks has been reached. Registration is currently closed.`;
  }

  return "We could not register your truck. Please try again.";
}

export async function registerTruck(input: {
  plate: string;
  type: unknown;
}): Promise<RegisterTruckResult> {
  const auth = await getAuthenticatedDriver();
  if ("error" in auth) return { ok: false, error: auth.error };

  const plateResult = validateKenyanPlate(
    typeof input?.plate === "string" ? input.plate : "",
  );
  if (!plateResult.ok) {
    return { ok: false, error: plateResult.error };
  }

  if (!isTruckType(input?.type)) {
    return { ok: false, error: "Choose a truck type: flatbed or hook." };
  }

  const admin = createAdminClient();

  const { data: existingForDriver, error: existingError } = await admin
    .from("trucks")
    .select("id")
    .eq("driver_id", auth.userId)
    .maybeSingle();

  if (existingError) {
    return { ok: false, error: "We could not check your trucks. Please try again." };
  }

  if (existingForDriver) {
    return {
      ok: false,
      error:
        "You already have a truck registered. Each driver can register only one truck.",
    };
  }

  const { data: existingPlate, error: plateCheckError } = await admin
    .from("trucks")
    .select("id")
    .eq("plate", plateResult.plate)
    .maybeSingle();

  if (plateCheckError) {
    return { ok: false, error: "We could not check that plate. Please try again." };
  }

  if (existingPlate) {
    return {
      ok: false,
      error: "That number plate is already registered. Check the plate and try again.",
    };
  }

  const { count, error: countError } = await admin
    .from("trucks")
    .select("id", { count: "exact", head: true });

  if (countError) {
    return { ok: false, error: "We could not check fleet capacity. Please try again." };
  }

  if ((count ?? 0) >= FLEET_LIMIT) {
    return {
      ok: false,
      error: `The fleet limit of ${FLEET_LIMIT} trucks has been reached. Registration is currently closed.`,
    };
  }

  // driver_id comes only from the verified session. is_approved and
  // is_available are never accepted from the client.
  const { data, error } = await admin
    .from("trucks")
    .insert({
      driver_id: auth.userId,
      plate: plateResult.plate,
      type: input.type,
      is_approved: false,
      is_available: false,
    })
    .select("id, plate, type, is_approved, is_available")
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: error
        ? getRegisterErrorMessage(error.message, error.code)
        : "We could not register your truck. Please try again.",
    };
  }

  revalidatePath("/driver");
  return { ok: true, truck: toTruckSummary(data) };
}

export async function setDriverAvailability(
  isAvailable: boolean,
): Promise<AvailabilityResult> {
  if (typeof isAvailable !== "boolean") {
    return { ok: false, error: "Invalid availability value." };
  }

  const auth = await getAuthenticatedDriver();
  if ("error" in auth) return { ok: false, error: auth.error };

  const admin = createAdminClient();
  const { truck, error: truckError } = await getDriverTruck(admin, auth.userId);

  if (truckError) {
    return { ok: false, error: "We could not load your truck. Please try again." };
  }

  if (!truck) {
    return { ok: false, error: "Register your truck before setting availability." };
  }

  if (!truck.is_approved) {
    return {
      ok: false,
      error:
        "Your truck is awaiting approval. You can go available once the owner approves it.",
    };
  }

  if (!isAvailable) {
    const { data: activeJob } = await admin
      .from("requests")
      .select("id")
      .eq("truck_id", truck.id)
      .in("status", [...CUSTOMER_CONFIG.ACTIVE_JOB_STATUSES])
      .limit(1)
      .maybeSingle();

    if (activeJob) {
      return {
        ok: false,
        error: "You cannot go unavailable while you have an active job.",
      };
    }
  }

  const { error } = await admin
    .from("trucks")
    .update({ is_available: isAvailable })
    .eq("id", truck.id);

  if (error) {
    return {
      ok: false,
      error: "We could not update your availability. Please try again.",
    };
  }

  revalidatePath("/driver");
  return { ok: true, isAvailable };
}

async function getOfferLoadFailure(
  admin: ReturnType<typeof createAdminClient>,
  offerId: string,
  truckId: string,
): Promise<string> {
  const { data: offer } = await admin
    .from("job_offers")
    .select("id, status, expires_at, truck_id, request_id")
    .eq("id", offerId)
    .maybeSingle();

  if (!offer || offer.truck_id !== truckId) {
    return "That offer does not belong to your truck.";
  }
  if (offer.status === "accepted") {
    return "You already responded to this offer.";
  }
  if (offer.status === "rejected" || offer.status === "expired") {
    return "That offer is no longer pending.";
  }
  if (Date.parse(offer.expires_at) <= Date.now()) {
    return "That offer has expired. Wait for a new request.";
  }

  const { data: request } = await admin
    .from("requests")
    .select("status")
    .eq("id", offer.request_id)
    .maybeSingle();

  if (!request || request.status !== "searching") {
    return "That request is no longer searching for a truck.";
  }

  return "That offer is no longer pending. Refresh and try again.";
}

/** Used for client refetch on Realtime events, reconnection and tab visibility. */
export async function getDriverState(): Promise<DriverActionResult> {
  const auth = await getAuthenticatedDriver();
  if ("error" in auth) return { ok: false, error: auth.error };

  const admin = createAdminClient();
  const { truck, error } = await getDriverTruck(admin, auth.userId);
  if (error) return { ok: false, error: "We could not load your truck." };
  if (!truck) return { ok: true, state: EMPTY_DRIVER_JOB_STATE };

  return {
    ok: true,
    state: await loadDriverJobState(admin, truck.id, auth.userId),
  };
}

export async function acceptOffer(offerId: unknown): Promise<DriverActionResult> {
  if (typeof offerId !== "string" || !offerId.trim()) {
    return { ok: false, error: "That offer is not available." };
  }

  const auth = await getAuthenticatedDriver();
  if ("error" in auth) return { ok: false, error: auth.error };

  const admin = createAdminClient();
  const { truck, error: truckError } = await getDriverTruck(admin, auth.userId);
  if (truckError) {
    return { ok: false, error: "We could not load your truck. Please try again." };
  }
  if (!truck) {
    return { ok: false, error: "Register your truck before accepting jobs." };
  }
  if (!truck.is_approved) {
    return {
      ok: false,
      error: "Your truck is awaiting approval and cannot accept jobs yet.",
    };
  }

  await expireDriverStaleState(admin, truck.id);
  const nowIso = new Date().toISOString();

  // First step: the offer must still be pending and unexpired for this truck.
  const { data: offer, error: offerError } = await admin
    .from("job_offers")
    .update({ status: "accepted" })
    .eq("id", offerId)
    .eq("truck_id", truck.id)
    .eq("status", "pending")
    .gt("expires_at", nowIso)
    .select("id, request_id")
    .maybeSingle();

  if (offerError || !offer) {
    return {
      ok: false,
      error: await getOfferLoadFailure(admin, offerId, truck.id),
      state: await loadDriverJobState(admin, truck.id, auth.userId),
    };
  }

  // Second step: the request must still be searching.
  const depositDueAt = new Date(
    Date.now() + CUSTOMER_CONFIG.DEPOSIT_WINDOW_MS,
  ).toISOString();
  const { data: updatedRequest, error: requestError } = await admin
    .from("requests")
    .update({
      status: "awaiting_deposit",
      truck_id: truck.id,
      deposit_due_at: depositDueAt,
    })
    .eq("id", offer.request_id)
    .eq("status", "searching")
    .select("id")
    .maybeSingle();

  if (requestError || !updatedRequest) {
    // Check whether the request was already claimed by this same truck
    // (a repeated/delayed tap) before rolling the offer back.
    const { data: currentRequest } = await admin
      .from("requests")
      .select("status, truck_id")
      .eq("id", offer.request_id)
      .maybeSingle();

    if (
      currentRequest?.status === "awaiting_deposit" &&
      currentRequest.truck_id === truck.id
    ) {
      return {
        ok: true,
        state: await loadDriverJobState(admin, truck.id, auth.userId),
      };
    }

    // Undo the first step so the customer is not left with an accepted offer
    // on a request that is no longer searching.
    const { error: rollbackError } = await admin
      .from("job_offers")
      .update({ status: "pending" })
      .eq("id", offer.id)
      .eq("status", "accepted");

    revalidatePath("/driver");
    return {
      ok: false,
      error: rollbackError
        ? "We could not accept this request, and the offer could not be reset. Refresh to see the latest status."
        : "This request is no longer searching for a truck, or your truck is already on another job. The offer was reset.",
      state: await loadDriverJobState(admin, truck.id, auth.userId),
    };
  }

  revalidatePath("/driver");
  revalidatePath("/customer");
  return {
    ok: true,
    state: await loadDriverJobState(admin, truck.id, auth.userId),
  };
}

export async function rejectOffer(
  offerId: unknown,
  reasonInput: unknown,
): Promise<DriverActionResult> {
  if (typeof offerId !== "string" || !offerId.trim()) {
    return { ok: false, error: "That offer is not available." };
  }

  const reason = cleanText(reasonInput, 500);
  if (reason.length < 3) {
    return { ok: false, error: "Give a short reason for rejecting this request." };
  }

  const auth = await getAuthenticatedDriver();
  if ("error" in auth) return { ok: false, error: auth.error };

  const admin = createAdminClient();
  const { truck, error: truckError } = await getDriverTruck(admin, auth.userId);
  if (truckError) {
    return { ok: false, error: "We could not load your truck. Please try again." };
  }
  if (!truck) {
    return { ok: false, error: "Register your truck before responding to jobs." };
  }

  await expireDriverStaleState(admin, truck.id);

  const { data: rejected, error: rejectError } = await admin
    .from("job_offers")
    .update({ status: "rejected", reason })
    .eq("id", offerId)
    .eq("truck_id", truck.id)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .select("id")
    .maybeSingle();

  if (rejectError || !rejected) {
    return {
      ok: false,
      error: await getOfferLoadFailure(admin, offerId, truck.id),
      state: await loadDriverJobState(admin, truck.id, auth.userId),
    };
  }

  revalidatePath("/driver");
  revalidatePath("/customer");
  return {
    ok: true,
    state: await loadDriverJobState(admin, truck.id, auth.userId),
  };
}

const NEXT_JOB_STATUS = {
  accepted: "on_the_way",
  on_the_way: "arrived",
  arrived: "towing",
  towing: "delivered",
} as const;

const JOB_STATUS_ORDER = [
  "awaiting_deposit",
  "accepted",
  "on_the_way",
  "arrived",
  "towing",
  "delivered",
] as const;

export async function advanceJobStatus(
  targetStatus: unknown,
): Promise<DriverActionResult> {
  if (
    targetStatus !== "on_the_way" &&
    targetStatus !== "arrived" &&
    targetStatus !== "towing" &&
    targetStatus !== "delivered"
  ) {
    return { ok: false, error: "Invalid job status." };
  }

  const auth = await getAuthenticatedDriver();
  if ("error" in auth) return { ok: false, error: auth.error };

  const admin = createAdminClient();
  const { truck, error: truckError } = await getDriverTruck(admin, auth.userId);
  if (truckError) {
    return { ok: false, error: "We could not load your truck. Please try again." };
  }
  if (!truck) {
    return { ok: false, error: "Register your truck before updating a job." };
  }

  await expireDriverStaleState(admin, truck.id);

  const { data: job } = await admin
    .from("requests")
    .select("id, status")
    .eq("truck_id", truck.id)
    .in("status", ["awaiting_deposit", ...JOB_STATUS_ORDER])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!job) {
    return {
      ok: false,
      error: "There is no active job to update.",
      state: await loadDriverJobState(admin, truck.id, auth.userId),
    };
  }

  const currentStatus = job.status as (typeof JOB_STATUS_ORDER)[number];
  const expectedNext =
    currentStatus in NEXT_JOB_STATUS
      ? NEXT_JOB_STATUS[currentStatus as keyof typeof NEXT_JOB_STATUS]
      : null;

  // A repeated tap or stale client request is harmless once the step is done.
  const currentIndex = JOB_STATUS_ORDER.indexOf(currentStatus);
  const targetIndex = JOB_STATUS_ORDER.indexOf(targetStatus);
  if (currentIndex >= targetIndex) {
    return {
      ok: true,
      state: await loadDriverJobState(admin, truck.id, auth.userId),
    };
  }

  if (expectedNext !== targetStatus) {
    return {
      ok: false,
      error:
        currentStatus === "awaiting_deposit"
          ? "Wait for the deposit to be paid before starting the trip."
          : "Complete the current step before moving to the next one.",
      state: await loadDriverJobState(admin, truck.id, auth.userId),
    };
  }

  const { data: updated, error: updateError } = await admin
    .from("requests")
    .update({ status: targetStatus })
    .eq("id", job.id)
    .eq("truck_id", truck.id)
    .eq("status", currentStatus)
    .select("id")
    .maybeSingle();

  if (updateError || !updated) {
    const state = await loadDriverJobState(admin, truck.id, auth.userId);
    const latestIndex = state.job
      ? JOB_STATUS_ORDER.indexOf(
          state.job.status as (typeof JOB_STATUS_ORDER)[number],
        )
      : -1;
    if (latestIndex >= targetIndex) {
      return { ok: true, state };
    }
    return {
      ok: false,
      error: "This job changed. Refresh and try again.",
      state,
    };
  }

  revalidatePath("/driver");
  revalidatePath("/customer");
  return {
    ok: true,
    state: await loadDriverJobState(admin, truck.id, auth.userId),
  };
}

export type DriverJobHistoryPageResult =
  | { ok: true; jobs: DriverJobHistoryItem[]; hasMore: boolean }
  | { ok: false; error: string };

/**
 * Server-side paginated loader for the dashboard Job history "Load more" button.
 * Re-checks session and driver role on every call and scopes strictly to the
 * signed-in driver's own truck.
 */
export async function loadDriverJobHistoryPage(input: {
  offset: unknown;
}): Promise<DriverJobHistoryPageResult> {
  const auth = await getAuthenticatedDriver();
  if ("error" in auth) return { ok: false, error: auth.error };

  const rawOffset = typeof input?.offset === "number" ? input.offset : NaN;
  const offset =
    Number.isInteger(rawOffset) && rawOffset >= 0
      ? Math.min(rawOffset, 100_000)
      : 0;

  const admin = createAdminClient();
  const page = await listDriverJobHistoryPage(admin, auth.userId, {
    offset,
    limit: DRIVER_JOB_HISTORY_PAGE_SIZE,
  });

  return { ok: true, jobs: page.jobs, hasMore: page.hasMore };
}
