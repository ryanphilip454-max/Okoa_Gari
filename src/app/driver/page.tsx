import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { DashboardPlaceholder } from "@/components/auth/DashboardPlaceholder";
import { getProfileForUser } from "@/lib/auth/profile";
import { getHomePath, getSignInPath } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Driver dashboard | Okoa Gari",
};

async function DriverDashboard() {
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims.sub) {
    redirect(getSignInPath("driver"));
  }

  const profileResult = await getProfileForUser(supabase, data.claims.sub);

  if (profileResult.status !== "ok") {
    redirect(getSignInPath("driver"));
  }

  if (profileResult.profile.role !== "driver") {
    redirect(getHomePath(profileResult.profile.role));
  }

  return (
    <DashboardPlaceholder
      role="driver"
      name={profileResult.profile.fullName ?? undefined}
      email={data.claims.email}
    />
  );
}

export default function DriverPage() {
  return (
    <Suspense fallback={<DashboardPlaceholder role="driver" loading />}>
      <DriverDashboard />
    </Suspense>
  );
}
