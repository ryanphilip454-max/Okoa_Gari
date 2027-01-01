import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { DashboardPlaceholder } from "@/components/auth/DashboardPlaceholder";
import { Badge } from "@/components/Badge";
import { Card } from "@/components/Card";
import { PageContainer } from "@/components/PageContainer";
import { PrintButton } from "@/components/payments/PrintButton";
import { RequestRouteMap } from "@/components/tracking/RequestRouteMap";
import { RoleNav } from "@/components/navigation/RoleNav";
import { kes } from "@/components/jobs/format";
import { getProfileForUser } from "@/lib/auth/profile";
import { getHomePath, getSignInPath } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { formatPaymentDateTime } from "@/lib/payments/format";
import {
  formatReceiptNumber,
  getCustomerReceipt,
} from "@/lib/payments/history";

import styles from "@/components/payments/history.module.css";

export const metadata: Metadata = {
  title: "Payment receipt | Okoa Gari",
};

type ReceiptPageProps = {
  params: Promise<{ requestId: string }>;
};

async function ReceiptContent({ params }: ReceiptPageProps) {
  await connection();
  const { requestId } = await params;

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
  const receipt = await getCustomerReceipt(admin, userId, requestId);
  if (!receipt) {
    notFound();
  }

  const receiptNumber = formatReceiptNumber(receipt.receiptNo);
  const depositPayment =
    receipt.payments.find(
      (payment) => payment.kind === "deposit" && payment.status === "success",
    ) ?? null;
  const balancePayment =
    receipt.payments.find(
      (payment) => payment.kind === "balance" && payment.status === "success",
    ) ?? null;

  const depositPaid = Boolean(depositPayment) || receipt.requestStatus === "completed";
  const balancePaid = Boolean(balancePayment) || receipt.requestStatus === "completed";
  const paidInFull = depositPaid && balancePaid;
  const receiptDateIso =
    balancePayment?.paidAt ??
    depositPayment?.paidAt ??
    receipt.updatedAt;

  return (
    <RoleNav
      role="customer"
      active="receipt"
      latestReceiptHref={`/customer/receipts/${receipt.requestId}`}
    >
      <main className={styles.page}>
        <PageContainer>
          <div className={styles.stack}>
            <div className={`${styles.header} ${styles.noPrint}`}>
              <div className={styles.headerText}>
                <p className={styles.eyebrow}>Receipt</p>
                <h1 className={styles.title}>{receiptNumber}</h1>
                <p className={styles.lead}>
                  Official Okoa Gari payment receipt. Print or save as PDF from
                  your browser.
                </p>
              </div>
              <div className={styles.actionsRow}>
                <Link href="/customer/payments" className={styles.secondaryLink}>
                  All payments
                </Link>
                <Link href="/customer" className={styles.secondaryLink}>
                  Dashboard
                </Link>
              </div>
            </div>

            <Card className={styles.card}>
              <div className={styles.receiptPaper}>
                <div className={styles.receiptHeader}>
                  <div className={styles.headerText}>
                    <p className={styles.brandTitle}>Okoa Gari</p>
                    <p className={styles.receiptSubtitle}>
                      Towing &amp; roadside assistance payment receipt
                    </p>
                  </div>
                  <div className={styles.headerText}>
                    <strong>Receipt No.</strong>
                    <span>{receiptNumber}</span>
                  </div>
                </div>

                {paidInFull ? (
                  <p className={styles.bannerPaid} role="status">
                    Paid in full via M-Pesa ({kes(receipt.totalAmount)})
                  </p>
                ) : (
                  <p className={styles.bannerDue} role="status">
                    {depositPaid
                      ? `Deposit paid (${kes(receipt.depositAmount)}). Balance outstanding: ${kes(receipt.balanceAmount)}.`
                      : "No confirmed payment yet for this request."}
                  </p>
                )}

                <div className={styles.twoCol}>
                  <section className={styles.sectionBlock}>
                    <h2 className={styles.sectionTitle}>Receipt details</h2>
                    <dl className={styles.metaList}>
                      <div className={styles.metaRow}>
                        <dt>Receipt number</dt>
                        <dd>{receiptNumber}</dd>
                      </div>
                      <div className={styles.metaRow}>
                        <dt>Date</dt>
                        <dd>{formatPaymentDateTime(receiptDateIso)}</dd>
                      </div>
                      <div className={styles.metaRow}>
                        <dt>Customer</dt>
                        <dd>
                          {receipt.customerName}
                          {receipt.customerPhone
                            ? ` (${receipt.customerPhone})`
                            : ""}
                        </dd>
                      </div>
                      <div className={styles.metaRow}>
                        <dt>Driver</dt>
                        <dd>
                          {receipt.driverName}
                          {receipt.driverPhone
                            ? ` (${receipt.driverPhone})`
                            : ""}
                        </dd>
                      </div>
                      <div className={styles.metaRow}>
                        <dt>Truck plate</dt>
                        <dd>{receipt.plate}</dd>
                      </div>
                    </dl>
                  </section>

                  <section className={styles.sectionBlock}>
                    <h2 className={styles.sectionTitle}>Trip details</h2>
                    <dl className={styles.metaList}>
                      <div className={styles.metaRow}>
                        <dt>Vehicle</dt>
                        <dd>
                          {receipt.vehicleReg} · {receipt.vehicleModel}
                        </dd>
                      </div>
                      <div className={styles.metaRow}>
                        <dt>Tow truck type</dt>
                        <dd>{receipt.truckTypeLabel}</dd>
                      </div>
                      <div className={styles.metaRow}>
                        <dt>Pickup</dt>
                        <dd>{receipt.pickupLabel}</dd>
                      </div>
                      <div className={styles.metaRow}>
                        <dt>Drop-off</dt>
                        <dd>{receipt.dropoffLabel}</dd>
                      </div>
                      <div className={styles.metaRow}>
                        <dt>Distance</dt>
                        <dd>{receipt.distanceKm.toFixed(2)} km</dd>
                      </div>
                    </dl>
                  </section>
                </div>

                <section className={styles.sectionBlock}>
                  <h2 className={styles.sectionTitle}>Charges &amp; payments</h2>
                  <dl className={styles.metaList}>
                    <div className={styles.metaRow}>
                      <dt>Total</dt>
                      <dd>{kes(receipt.totalAmount)}</dd>
                    </div>
                    <div className={styles.metaRow}>
                      <dt>Deposit (30%)</dt>
                      <dd>
                        {kes(receipt.depositAmount)} ·{" "}
                        {depositPaid
                          ? "Paid"
                          : receipt.payments.some(
                                (p) =>
                                  p.kind === "deposit" && p.status === "pending",
                              )
                            ? "Pending"
                            : "Unpaid"}
                      </dd>
                    </div>
                    <div className={styles.metaRow}>
                      <dt>Balance</dt>
                      <dd>
                        {kes(receipt.balanceAmount)} ·{" "}
                        {balancePaid
                          ? "Paid"
                          : receipt.payments.some(
                                (p) =>
                                  p.kind === "balance" && p.status === "pending",
                              )
                            ? "Pending"
                            : "Unpaid"}
                      </dd>
                    </div>
                  </dl>
                </section>

                <section className={styles.sectionBlock}>
                  <h2 className={styles.sectionTitle}>Payment references</h2>
                  {receipt.payments.length === 0 ? (
                    <p className={styles.lead}>
                      No M-Pesa payment attempts have been recorded for this
                      request.
                    </p>
                  ) : (
                    <ul className={styles.list}>
                      {receipt.payments.map((payment) => (
                        <li key={payment.id} className={styles.sectionBlock}>
                          <div className={styles.itemTop}>
                            <strong>
                              {payment.kind === "deposit" ? "Deposit" : "Balance"}{" "}
                              · {kes(payment.amount)}
                            </strong>
                            <Badge
                              status={
                                payment.status === "success"
                                  ? "payment-success"
                                  : payment.status === "failed"
                                    ? "payment-failed"
                                    : "payment-pending"
                              }
                            />
                          </div>
                          <dl className={styles.metaList}>
                            <div className={styles.metaRow}>
                              <dt>Reference</dt>
                              <dd className={styles.reference}>
                                {payment.reference}
                              </dd>
                            </div>
                            <div className={styles.metaRow}>
                              <dt>M-Pesa line</dt>
                              <dd>{payment.phone}</dd>
                            </div>
                            <div className={styles.metaRow}>
                              <dt>Date</dt>
                              <dd>
                                {formatPaymentDateTime(
                                  payment.paidAt ?? payment.createdAt,
                                )}
                              </dd>
                            </div>
                          </dl>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </Card>

            <Card className={`${styles.card} ${styles.noPrint}`}>
              <div className={styles.sectionBlock}>
                <h2 className={styles.sectionTitle}>
                  Trip route &amp; actual path
                </h2>
                <RequestRouteMap
                  pickup={{ lat: receipt.pickupLat, lng: receipt.pickupLng }}
                  dropoff={{
                    lat: receipt.dropoffLat,
                    lng: receipt.dropoffLng,
                  }}
                  travelled={receipt.travelledRoute}
                />
              </div>
            </Card>

            <div className={`${styles.actionsRow} ${styles.noPrint}`}>
              <PrintButton />
              <Link
                href={`/customer/payments`}
                className={styles.secondaryLink}
              >
                Back to payment history
              </Link>
            </div>
          </div>
        </PageContainer>
      </main>
    </RoleNav>
  );
}

export default function ReceiptPage(props: ReceiptPageProps) {
  return (
    <Suspense fallback={<DashboardPlaceholder role="customer" loading />}>
      <ReceiptContent {...props} />
    </Suspense>
  );
}
