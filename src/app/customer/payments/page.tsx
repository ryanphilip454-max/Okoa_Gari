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
  formatReceiptNumber,
  listCustomerPayments,
} from "@/lib/payments/history";
import { sweepStalePendingPayments } from "@/lib/payments/service";
import styles from "@/components/payments/history.module.css";

export const metadata: Metadata = {
  title: "Payment history | Okoa Gari",
};

function statusLabel(status: string): string {
  return status.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
}

async function CustomerPaymentsContent() {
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
  const items = await listCustomerPayments(admin, userId);

  const latestReceiptHref = items.length
    ? `/customer/receipts/${items[0].requestId}`
    : null;

  return (
    <RoleNav
      role="customer"
      active="payments"
      latestReceiptHref={latestReceiptHref}
    >
      <main className={styles.page}>
        <PageContainer>
          <div className={styles.stack}>
            <header className={styles.header}>
              <div className={styles.headerText}>
                <p className={styles.eyebrow}>Customer</p>
                <h1 className={styles.title}>Payment history</h1>
                <p className={styles.lead}>
                  Every deposit and balance payment on your tow requests, with
                  M-Pesa references and receipts.
                </p>
              </div>
              <Link href="/customer" className={styles.secondaryLink}>
                Back to dashboard
              </Link>
            </header>

            {items.length === 0 ? (
              <Card className={styles.card}>
                <div className={styles.emptyBox}>
                  <strong>No payments yet</strong>
                  <p>
                    Once you pay a deposit or balance with M-Pesa, it will appear
                    here with its receipt link.
                  </p>
                  <div className={styles.actionsRow}>
                    <Link href="/customer" className={styles.primaryLink}>
                      Request a tow
                    </Link>
                  </div>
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
                            {item.vehicleReg}
                            {item.plate ? ` · Truck ${item.plate}` : ""}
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
                          <dt>Receipt number</dt>
                          <dd>{formatReceiptNumber(item.receiptNo)}</dd>
                        </div>
                        <div className={styles.metaRow}>
                          <dt>M-Pesa phone</dt>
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

                      <div className={styles.actionsRow}>
                        <Link
                          href={`/customer/receipts/${item.requestId}`}
                          className={styles.secondaryLink}
                        >
                          View receipt
                        </Link>
                      </div>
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

export default function CustomerPaymentsPage() {
  return (
    <Suspense fallback={<DashboardPlaceholder role="customer" loading />}>
      <CustomerPaymentsContent />
    </Suspense>
  );
}
