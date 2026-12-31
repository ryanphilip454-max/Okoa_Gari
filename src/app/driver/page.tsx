import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { DashboardPlaceholder } from "@/components/auth/DashboardPlaceholder";
import { DriverDashboard } from "@/components/driver/DriverDashboard";
import { RoleNav } from "@/components/navigation/RoleNav";
import { getProfileForUser } from "@/lib/auth/profile";
import { getHomePath, getSignInPath } from "@/lib/auth/roles";
import { sweepStalePendingPayments } from "@/lib/payments/service";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  DRIVER_JOB_HISTORY_PAGE_SIZE,
  listDriverJobHistoryPage,
  type DriverJobHistoryItem,
} from "@/lib/driver/job-history";
import {
  EMPTY_DRIVER_JOB_STATE,
  loadDriverJobState,
} from "@/lib/driver/jobs";
import {
  isTruckType,
  toTruckSummary,
  type TruckSummary,
} from "@/lib/driver/trucks";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Driver dashboard | Okoa Gari",
};

async function DriverDashboardPage() {
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims.sub) {
    redirect(getSignInPath("driver"));
  }

  const userId = data.claims.sub;
  const profileResult = await getProfileForUser(supabase, userId);

  if (profileResult.status !== "ok") {
    redirect(getSignInPath("driver"));
  }

  if (profileResult.profile.role !== "driver") {
    redirect(getHomePath(profileResult.profile.role));
  }

  const { data: truckRow } = await supabase
    .from("trucks")
    .select("id, plate, type, is_approved, is_available")
    .eq("driver_id", userId)
    .maybeSingle();

  let truck: TruckSummary | null = null;
  if (
    truckRow &&
    isTruckType(truckRow.type) &&
    typeof truckRow.is_approved === "boolean" &&
    typeof truckRow.is_available === "boolean"
  ) {
    truck = toTruckSummary(truckRow);
  }

  let initialJobState = EMPTY_DRIVER_JOB_STATE;
  let initialJobHistory: DriverJobHistoryItem[] = [];
  let initialJobHistoryHasMore = false;
  if (truck) {
    const admin = createAdminClient();
    await sweepStalePendingPayments(admin, { truckId: truck.id });
    initialJobState = await loadDriverJobState(admin, truck.id, userId);
    const historyPage = await listDriverJobHistoryPage(admin, userId, {
      offset: 0,
      limit: DRIVER_JOB_HISTORY_PAGE_SIZE,
    });
    initialJobHistory = historyPage.jobs;
    initialJobHistoryHasMore = historyPage.hasMore;
  }

  return (
    <RoleNav role="driver" active="home">
      <DriverDashboard
        driverId={userId}
        name={profileResult.profile.fullName ?? undefined}
        email={
          typeof data.claims.email === "string" ? data.claims.email : undefined
        }
        truck={truck}
        initialJobState={initialJobState}
        initialJobHistory={initialJobHistory}
        initialJobHistoryHasMore={initialJobHistoryHasMore}
      />
    </RoleNav>
  );
}

export default function DriverPage() {
  return (
    <Suspense fallback={<DashboardPlaceholder role="driver" loading />}>
      <DriverDashboardPage />
    </Suspense>
  );
}
