import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "./env";
import { supabaseServerFetch } from "./fetch";

/**
 * Server-only Supabase client using the secret key. Bypasses Row Level Security,
 * so every call must verify the signed-in user and their role first.
 */
export function createAdminClient() {
  if (typeof window !== "undefined") {
    throw new Error("SUPABASE_SECRET_KEY must only be used on the server.");
  }

  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) {
    throw new Error(
      "Missing SUPABASE_SECRET_KEY. Set it in .env.local on the server only.",
    );
  }

  const { url } = getSupabaseEnv();

  return createClient(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      fetch: supabaseServerFetch,
    },
  });
}
