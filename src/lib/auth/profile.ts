import type { SupabaseClient } from "@supabase/supabase-js";
import { isUserRole, type UserRole } from "./roles";

export type UserProfile = {
  role: UserRole;
  fullName: string | null;
};

export type ProfileResult =
  | { status: "ok"; profile: UserProfile }
  | { status: "missing" }
  | { status: "error" };

export async function getProfileForUser(
  supabase: SupabaseClient,
  userId: string,
): Promise<ProfileResult> {
  const { data, error } = await supabase
    .from("profiles")
    .select("role, full_name")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    return { status: "error" };
  }

  if (!data) {
    return { status: "missing" };
  }

  const role: unknown = data.role;
  if (!isUserRole(role)) {
    return { status: "missing" };
  }

  const fullName: unknown = data.full_name;

  return {
    status: "ok",
    profile: {
      role,
      fullName:
        typeof fullName === "string" && fullName.trim()
          ? fullName.trim()
          : null,
    },
  };
}
