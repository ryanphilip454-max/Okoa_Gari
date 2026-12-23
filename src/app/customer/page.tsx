import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { DashboardPlaceholder } from "@/components/auth/DashboardPlaceholder";
import { getProfileForUser } from "@/lib/auth/profile";
import { getHomePath, getSignInPath } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Customer dashboard | Okoa Gari",
};

async function CustomerDashboard() {
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims.sub) {
    redirect(getSignInPath("customer"));
  }

  const profileResult = await getProfileForUser(supabase, data.claims.sub);

  if (profileResult.status !== "ok") {
    redirect(getSignInPath("customer"));
  }

  if (profileResult.profile.role !== "customer") {
    redirect(getHomePath(profileResult.profile.role));
  }

  return (
    <DashboardPlaceholder
      role="customer"
      name={profileResult.profile.fullName ?? undefined}
      email={data.claims.email}
    />
  );
}

export default function CustomerPage() {
  return (
    <Suspense fallback={<DashboardPlaceholder role="customer" loading />}>
      <CustomerDashboard />
    </Suspense>
  );
}
