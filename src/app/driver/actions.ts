"use server";

import { revalidatePath } from "next/cache";
import { validateKenyanPlate } from "@/lib/driver/plate";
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
    return { error: "Only driver accounts can register a truck." };
  }

  return { userId: data.user.id };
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
  const { data: truck, error: truckError } = await admin
    .from("trucks")
    .select("id, is_approved")
    .eq("driver_id", auth.userId)
    .maybeSingle();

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
