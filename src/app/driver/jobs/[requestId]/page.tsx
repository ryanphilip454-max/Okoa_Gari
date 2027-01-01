import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { DashboardPlaceholder } from "@/components/auth/DashboardPlaceholder";
import { Badge, type BadgeStatus } from "@/components/Badge";
import { Card } from "@/components/Card";
import { PageContainer } from "@/components/PageContainer";
import { RoleNav } from "@/components/navigation/RoleNav";
import { RequestRouteMap } from "@/components/tracking/RequestRouteMap";
import { kes } from "@/components/jobs/format";
import { getProfileForUser } from "@/lib/auth/profile";
import { getHomePath, getSignInPath } from "@/lib/auth/roles";
import { getDriverJobDetail } from "@/lib/driver/job-history";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { formatPaymentDateTime } from "@/lib/payments/format";
import { formatReceiptNumber } from "@/lib/payments/history";
import {
  paymentStatusBadge,
  type PaymentKind,
  type PaymentSummary,
} from "@/lib/payments/types";
import historyStyles from "@/components/payments/history.module.css";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Job details | Okoa Gari",
};

type DriverJobPageProps = {
  params: Promise<{ requestId: string }>;
};

function toJobBadgeStatus(status: string): BadgeStatus {
  switch (status) {
    case "completed":
      return "completed";
    case "delivered":
      return "delivered";
    case "towing":
      return "towing";
    case "arrived":
      return "arrived";
    case "on_the_way":
      return "on-the-way";
    case "accepted":
      return "accepted";
    case "awaiting_deposit":
      return "awaiting-deposit";
    case "cancelled":
      return "cancelled";
    default:
      return "searching";
  }
}

function PaymentGroup({
  kind,
  expectedAmount,
  fallbackPaid,
  payments,
}: {
  kind: PaymentKind;
  expectedAmount: number;
  fallbackPaid: boolean;
  payments: PaymentSummary[];
}) {
  const attempts = payments.filter((payment) => payment.kind === kind);
  const title = kind === "deposit" ? "Deposit payment" : "Balance payment";

  return (
    <section className={styles.paymentGroup} aria-label={title}>
      <div className={historyStyles.itemTop}>
        <h3 className={historyStyles.sectionTitle}>{title}</h3>
        <span className={historyStyles.lead}>
          Expected {kes(expectedAmount)}
        </span>
      </div>

      {attempts.length === 0 ? (
        <dl className={historyStyles.metaList}>
          <div className={historyStyles.metaRow}>
            <dt>Status</dt>
            <dd>{fallbackPaid ? "Paid" : "Unpaid"}</dd>
          </div>
          <div className={historyStyles.metaRow}>
            <dt>Reference</dt>
            <dd className={historyStyles.reference}>—</dd>
          </div>
          <div className={historyStyles.metaRow}>
            <dt>Amount</dt>
            <dd>{kes(expectedAmount)}</dd>
          </div>
        </dl>
      ) : (
        <ul className={historyStyles.list}>
          {attempts.map((payment) => {
            const badge = paymentStatusBadge(payment.status);
            return (
              <li key={payment.id} className={styles.paymentItem}>
                <div className={historyStyles.itemTop}>
                  <strong>
                    {kind === "deposit" ? "Deposit" : "Balance"} ·{" "}
                    {kes(payment.amount)}
                  </strong>
                  <Badge status={badge.status}>{badge.label}</Badge>
                </div>
                <dl className={historyStyles.metaList}>
                  <div className={historyStyles.metaRow}>
                    <dt>Status</dt>
                    <dd>{badge.label}</dd>
                  </div>
                  <div className={historyStyles.metaRow}>
                    <dt>Reference</dt>
                    <dd className={historyStyles.reference}>
                      {payment.reference}
                    </dd>
                  </div>
                  <div className={historyStyles.metaRow}>
                    <dt>M-Pesa line</dt>
                    <dd>{payment.phone}</dd>
                  </div>
                  <div className={historyStyles.metaRow}>
                    <dt>Date</dt>
                    <dd>
                      {formatPaymentDateTime(
                        payment.paidAt ?? payment.createdAt,
                      )}
                    </dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

async function DriverJobDetailsContent({ params }: DriverJobPageProps) {
  await connection();
  const { requestId } = await params;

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
  const job = await getDriverJobDetail(admin, userId, requestId);
  if (!job) {
    notFound();
  }

  const jobNumber = formatReceiptNumber(job.receiptNo);

  return (
    <RoleNav role="driver" active="home">
      <main className={historyStyles.page}>
        <PageContainer>
          <div className={historyStyles.stack}>
            <header className={historyStyles.header}>
              <div className={historyStyles.headerText}>
                <p className={historyStyles.eyebrow}>Job history</p>
                <h1 className={historyStyles.title}>Job details</h1>
                <p className={historyStyles.lead}>
                  {jobNumber} · {formatPaymentDateTime(job.createdAt)}
                </p>
              </div>
              <div className={historyStyles.actionsRow}>
                <Link
                  href="/driver"
                  className={historyStyles.secondaryLink}
                >
                  Back to jobs
                </Link>
              </div>
            </header>

            {job.balancePaid ? (
              <p className={historyStyles.bannerPaid} role="status">
                Paid — balance settled via M-Pesa ({kes(job.totalAmount)})
              </p>
            ) : (
              <p className={historyStyles.bannerDue} role="status">
                Balance due from customer: {kes(job.balanceAmount)} (total{" "}
                {kes(job.totalAmount)})
              </p>
            )}

            <Card className={historyStyles.card}>
              <div className={historyStyles.cardStack}>
                <div className={historyStyles.itemTop}>
                  <strong>{jobNumber}</strong>
                  <Badge status={toJobBadgeStatus(job.status)} />
                </div>

                <div className={historyStyles.twoCol}>
                  <section className={historyStyles.sectionBlock}>
                    <h2 className={historyStyles.sectionTitle}>
                      Job &amp; customer
                    </h2>
                    <dl className={historyStyles.metaList}>
                      <div className={historyStyles.metaRow}>
                        <dt>Job number</dt>
                        <dd>{jobNumber}</dd>
                      </div>
                      <div className={historyStyles.metaRow}>
                        <dt>Date</dt>
                        <dd>{formatPaymentDateTime(job.createdAt)}</dd>
                      </div>
                      <div className={historyStyles.metaRow}>
                        <dt>Customer name</dt>
                        <dd>{job.customerName}</dd>
                      </div>
                      <div className={historyStyles.metaRow}>
                        <dt>Customer phone</dt>
                        <dd>
                          {job.customerPhone ? (
                            <a
                              href={`tel:${job.customerPhone}`}
                              className={styles.phoneLink}
                            >
                              {job.customerPhone}
                            </a>
                          ) : (
                            "Not available"
                          )}
                        </dd>
                      </div>
                    </dl>
                  </section>

                  <section className={historyStyles.sectionBlock}>
                    <h2 className={historyStyles.sectionTitle}>
                      Vehicle &amp; trip
                    </h2>
                    <dl className={historyStyles.metaList}>
                      <div className={historyStyles.metaRow}>
                        <dt>Vehicle registration</dt>
                        <dd>{job.vehicleReg}</dd>
                      </div>
                      <div className={historyStyles.metaRow}>
                        <dt>Vehicle model</dt>
                        <dd>{job.vehicleModel}</dd>
                      </div>
                      <div className={historyStyles.metaRow}>
                        <dt>Problem</dt>
                        <dd className={styles.problemValue}>{job.problem}</dd>
                      </div>
                      <div className={historyStyles.metaRow}>
                        <dt>Pickup</dt>
                        <dd>{job.pickupLabel}</dd>
                      </div>
                      <div className={historyStyles.metaRow}>
                        <dt>Drop-off</dt>
                        <dd>{job.dropoffLabel}</dd>
                      </div>
                      <div className={historyStyles.metaRow}>
                        <dt>Distance</dt>
                        <dd>{job.distanceKm.toFixed(2)} km</dd>
                      </div>
                      <div className={historyStyles.metaRow}>
                        <dt>Total</dt>
                        <dd>{kes(job.totalAmount)}</dd>
                      </div>
                    </dl>
                  </section>
                </div>
              </div>
            </Card>

            <Card className={`${historyStyles.card} ${historyStyles.noPrint}`}>
              <div className={historyStyles.cardStack}>
                <h2 className={historyStyles.sectionTitle}>
                  Trip route &amp; actual path
                </h2>
                <RequestRouteMap
                  pickup={{ lat: job.pickupLat, lng: job.pickupLng }}
                  dropoff={{ lat: job.dropoffLat, lng: job.dropoffLng }}
                  travelled={job.travelledRoute}
                />
              </div>
            </Card>

            <Card className={historyStyles.card}>
              <div className={historyStyles.cardStack}>
                <h2 className={historyStyles.sectionTitle}>Payments</h2>
                <PaymentGroup
                  kind="deposit"
                  expectedAmount={job.depositAmount}
                  fallbackPaid={job.depositPaid}
                  payments={job.payments}
                />
                <PaymentGroup
                  kind="balance"
                  expectedAmount={job.balanceAmount}
                  fallbackPaid={job.balancePaid}
                  payments={job.payments}
                />
              </div>
            </Card>
          </div>
        </PageContainer>
      </main>
    </RoleNav>
  );
}

export default function DriverJobDetailsPage(props: DriverJobPageProps) {
  return (
    <Suspense fallback={<DashboardPlaceholder role="driver" loading />}>
      <DriverJobDetailsContent {...props} />
    </Suspense>
  );
}
