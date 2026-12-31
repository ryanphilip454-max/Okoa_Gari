import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { DashboardPlaceholder } from "@/components/auth/DashboardPlaceholder";
import { CustomerFlow } from "@/components/customer/CustomerFlow";
import { RoleNav } from "@/components/navigation/RoleNav";
import {
  expireStaleDepositWindows,
  loadCustomerState,
} from "@/lib/customer/state";
import { getProfileForUser } from "@/lib/auth/profile";
import { getHomePath, getSignInPath } from "@/lib/auth/roles";
import { normalizeKenyanPhone } from "@/lib/auth/phone";
import { sweepStalePendingPayments } from "@/lib/payments/service";
import { listCustomerPayments } from "@/lib/payments/history";
import { createAdminClient } from "@/lib/supabase/admin";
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

  const userId = data.claims.sub;
  const profileResult = await getProfileForUser(supabase, userId);

  if (profileResult.status !== "ok") {
    redirect(getSignInPath("customer"));
  }

  if (profileResult.profile.role !== "customer") {
    redirect(getHomePath(profileResult.profile.role));
  }

  const admin = createAdminClient();
  await sweepStalePendingPayments(admin, { customerId: userId });
  await expireStaleDepositWindows(admin, userId);

  const [initialState, profilePhoneRow, customerPayments] = await Promise.all([
    loadCustomerState(admin, userId),
    admin
      .from("profiles")
      .select("phone")
      .eq("id", userId)
      .maybeSingle(),
    listCustomerPayments(admin, userId),
  ]);

  const initialPhone =
    normalizeKenyanPhone(profilePhoneRow.data?.phone ?? "") ?? "+254";

  const latestReceiptHref = customerPayments.length
    ? `/customer/receipts/${customerPayments[0].requestId}`
    : null;

  return (
    <RoleNav
      role="customer"
      active="home"
      latestReceiptHref={latestReceiptHref}
    >
      <CustomerFlow
        customerId={userId}
        name={profileResult.profile.fullName ?? undefined}
        email={
          typeof data.claims.email === "string" ? data.claims.email : undefined
        }
        initialPhone={initialPhone}
        initialState={initialState}
      />
    </RoleNav>
  );
}

export default function CustomerPage() {
  return (
    <Suspense fallback={<DashboardPlaceholder role="customer" loading />}>
      <CustomerDashboard />
    </Suspense>
  );
}
