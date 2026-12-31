import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getProfileForUser } from "@/lib/auth/profile";
import {
  getHomePath,
  getSignInPath,
  type UserRole,
} from "@/lib/auth/roles";
import { getSupabaseEnv } from "./env";
import { supabaseServerFetch } from "./fetch";

function getRequiredRole(pathname: string): UserRole | null {
  if (
    pathname === "/customer/sign-in" ||
    pathname === "/customer/sign-up" ||
    pathname === "/driver/sign-in" ||
    pathname === "/driver/sign-up"
  ) {
    return null;
  }

  if (pathname === "/customer" || pathname.startsWith("/customer/")) {
    return "customer";
  }

  if (pathname === "/driver" || pathname.startsWith("/driver/")) {
    return "driver";
  }

  return null;
}

function withRefreshedSession(
  source: NextResponse,
  target: NextResponse,
): NextResponse {
  for (const cookie of source.cookies.getAll()) {
    target.cookies.set(cookie);
  }

  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = source.headers.get(header);
    if (value) target.headers.set(header, value);
  }

  return target;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  // Create a new client for each request; never store it in a module global.
  const { url: supabaseUrl, publishableKey } = getSupabaseEnv();
  const supabase = createServerClient(supabaseUrl, publishableKey, {
    global: {
      fetch: supabaseServerFetch,
    },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options),
        );
        Object.entries(headers).forEach(([key, value]) =>
          supabaseResponse.headers.set(key, value),
        );
      },
    },
  });

  // Do not run code between createServerClient and getClaims().
  // Removing getClaims() can cause users to be randomly signed out.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;

  const requiredRole = getRequiredRole(request.nextUrl.pathname);
  if (requiredRole) {
    if (!claims?.sub) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = getSignInPath(requiredRole);
      redirectUrl.search = "";
      return withRefreshedSession(
        supabaseResponse,
        NextResponse.redirect(redirectUrl),
      );
    }

    const profileResult = await getProfileForUser(supabase, claims.sub);

    if (profileResult.status !== "ok") {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = getSignInPath(requiredRole);
      redirectUrl.search = "";
      return withRefreshedSession(
        supabaseResponse,
        NextResponse.redirect(redirectUrl),
      );
    }

    if (profileResult.profile.role !== requiredRole) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = getHomePath(profileResult.profile.role);
      redirectUrl.search = "";
      return withRefreshedSession(
        supabaseResponse,
        NextResponse.redirect(redirectUrl),
      );
    }
  }

  // IMPORTANT: Return this response as-is so refreshed cookies reach the browser.
  return supabaseResponse;
}
