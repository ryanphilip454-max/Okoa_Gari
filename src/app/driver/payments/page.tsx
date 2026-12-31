import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { DashboardPlaceholder } from "@/components/auth/DashboardPlaceholder";
import { Badge } from "@/components/Badge";
import { Card } from "@/components/Card";
import { PageContainer } from "@/components/PageContainer";
import { RoleNav } from "@/components/navigation/RoleNav";
import { kes } from "@/components/jobs/format";
import { getProfileForUser } from "@/lib/auth/profile";
import { getHomePath, getSignInPath } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { formatPaymentDateTime } from "@/lib/payments/format";
import {
  getDriverTruckId,
  listDriverJobPayments,
} from "@/lib/payments/history";
import { sweepStalePendingPayments } from "@/lib/payments/service";
import styles from "@/components/payments/history.module.css";

export const metadata: Metadata = {
  title: "Job payments | Okoa Gari",
};

type DriverPaymentsPageProps = {
  searchParams: Promise<{ kind?: string | string[] | undefined }>;
};

function statusLabel(status: string): string {
  return status.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
}

async function DriverPaymentsContent({
  searchParams,
}: DriverPaymentsPageProps) {
  await connection();
  const params = await searchParams;
  const rawKind = Array.isArray(params.kind) ? params.kind[0] : params.kind;
  const kindFilter: "all" | "deposit" | "balance" =
    rawKind === "deposit" || rawKind === "balance" ? rawKind : "all";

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

  const admin = createAdminClient();
  const truckId = await getDriverTruckId(admin, userId);
  if (truckId) {
    // Verify stale pending payments on the driver's jobs on page load.
    await sweepStalePendingPayments(admin, { truckId });
  }

  const truckResult = await listDriverJobPayments(admin, userId);
  const { items: allItems } = truckResult;
  const items =
    kindFilter === "all"
      ? allItems
      : allItems.filter((item) => item.kind === kindFilter);

  return (
    <RoleNav
      role="driver"
      active={kindFilter === "deposit" ? "deposits" : "payments"}
    >
      <main className={styles.page}>
        <PageContainer>
          <div className={styles.stack}>
            <header className={styles.header}>
              <div className={styles.headerText}>
                <p className={styles.eyebrow}>Driver</p>
                <h1 className={styles.title}>Job payments</h1>
                <p className={styles.lead}>
                  Deposits and balances paid by customers on your assigned jobs
                  {truckResult.plate ? ` (${truckResult.plate})` : ""}.
                </p>
              </div>
              <Link href="/driver" className={styles.secondaryLink}>
                Back to jobs
              </Link>
            </header>

            <nav aria-label="Filter payments" className={styles.filterRow}>
              <Link
                href="/driver/payments"
                className={
                  kindFilter === "all"
                    ? `${styles.filterLink} ${styles.filterLinkActive}`
                    : styles.filterLink
                }
              >
                All payments
              </Link>
              <Link
                href="/driver/payments?kind=deposit"
                className={
                  kindFilter === "deposit"
                    ? `${styles.filterLink} ${styles.filterLinkActive}`
                    : styles.filterLink
                }
              >
                Deposits
              </Link>
              <Link
                href="/driver/payments?kind=balance"
                className={
                  kindFilter === "balance"
                    ? `${styles.filterLink} ${styles.filterLinkActive}`
                    : styles.filterLink
                }
              >
                Balances
              </Link>
            </nav>

            {!truckResult.hasTruck ? (
              <Card className={styles.card}>
                <div className={styles.emptyBox}>
                  <strong>No truck registered</strong>
                  <p>
                    Register and get your tow truck approved on your dashboard to
                    start receiving jobs and payments.
                  </p>
                  <div className={styles.actionsRow}>
                    <Link href="/driver" className={styles.primaryLink}>
                      Go to driver dashboard
                    </Link>
                  </div>
                </div>
              </Card>
            ) : items.length === 0 ? (
              <Card className={styles.card}>
                <div className={styles.emptyBox}>
                  <strong>
                    {kindFilter === "all"
                      ? "No job payments yet"
                      : kindFilter === "deposit"
                        ? "No deposit payments yet"
                        : "No balance payments yet"}
                  </strong>
                  <p>
                    Payments appear here once a customer pays a deposit or
                    balance on one of your jobs.
                  </p>
                </div>
              </Card>
            ) : (
              <ul className={styles.list}>
                {items.map((item) => (
                  <li key={item.id}>
                    <Card className={styles.itemCard}>
                      <div className={styles.itemTop}>
                        <div className={styles.itemTitleGroup}>
                          <p className={styles.itemKind}>
                            {item.kind === "deposit"
                              ? "Deposit payment"
                              : "Balance payment"}
                          </p>
                          <p className={styles.lead}>
                            {item.customerName ?? "Customer"} · {item.vehicleReg}
                          </p>
                        </div>
                        <Badge
                          status={
                            item.status === "success"
                              ? "payment-success"
                              : item.status === "failed"
                                ? "payment-failed"
                                : "payment-pending"
                          }
                        />
                      </div>

                      <p className={styles.itemAmount}>{kes(item.amount)}</p>

                      <dl className={styles.metaList}>
                        <div className={styles.metaRow}>
                          <dt>Payment reference</dt>
                          <dd className={styles.reference}>{item.reference}</dd>
                        </div>
                        <div className={styles.metaRow}>
                          <dt>Customer phone</dt>
                          <dd>{item.phone}</dd>
                        </div>
                        <div className={styles.metaRow}>
                          <dt>Started</dt>
                          <dd>{formatPaymentDateTime(item.createdAt)}</dd>
                        </div>
                        {item.paidAt ? (
                          <div className={styles.metaRow}>
                            <dt>Paid at</dt>
                            <dd>{formatPaymentDateTime(item.paidAt)}</dd>
                          </div>
                        ) : null}
                        <div className={styles.metaRow}>
                          <dt>Job status</dt>
                          <dd>{statusLabel(item.requestStatus)}</dd>
                        </div>
                      </dl>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </PageContainer>
      </main>
    </RoleNav>
  );
}

export default function DriverPaymentsPage(props: DriverPaymentsPageProps) {
  return (
    <Suspense fallback={<DashboardPlaceholder role="driver" loading />}>
      <DriverPaymentsContent {...props} />
    </Suspense>
  );
}
