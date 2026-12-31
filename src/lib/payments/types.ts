export type PaymentKind = "deposit" | "balance";

export type PaymentStatus = "pending" | "success" | "failed";

/** Sanitized payment data safe to send to either the customer or assigned driver. */
export type PaymentSummary = {
  id: string;
  requestId: string;
  kind: PaymentKind;
  amount: number;
  phone: string;
  reference: string;
  status: PaymentStatus;
  paidAt: string | null;
  createdAt: string;
  failureReason: string | null;
};

export const STALE_PAYMENT_AGE_MS = 3 * 60 * 1000;

export const NON_REFUNDABLE_DEPOSIT_NOTE =
  "The deposit is non-refundable once paid. If the driver cancels, we refund it manually.";

export function isPaymentKind(value: unknown): value is PaymentKind {
  return value === "deposit" || value === "balance";
}

export function isPaymentStatus(value: unknown): value is PaymentStatus {
  return value === "pending" || value === "success" || value === "failed";
}

export function toPaymentSummary(row: {
  id: string;
  request_id: string;
  kind: string;
  amount: number;
  phone: string;
  reference: string;
  status: string;
  paid_at: string | null;
  created_at: string;
}): PaymentSummary {
  return {
    id: row.id,
    requestId: row.request_id,
    kind: isPaymentKind(row.kind) ? row.kind : "deposit",
    amount: row.amount,
    phone: row.phone,
    reference: row.reference,
    status: isPaymentStatus(row.status) ? row.status : "pending",
    paidAt: row.paid_at ?? null,
    createdAt: row.created_at,
    failureReason: null,
  };
}

/** Expects payments sorted newest first; returns the most recent row of that kind. */
export function latestPaymentForKind(
  payments: readonly PaymentSummary[],
  kind: PaymentKind,
  requestId?: string,
): PaymentSummary | null {
  return (
    payments.find(
      (payment) =>
        payment.kind === kind &&
        (requestId === undefined || payment.requestId === requestId),
    ) ?? null
  );
}

export function hasLivePayment(
  payments: readonly PaymentSummary[],
  kind?: PaymentKind,
): boolean {
  return payments.some(
    (payment) =>
      (kind === undefined || payment.kind === kind) &&
      payment.status !== "failed",
  );
}

export function hasPendingPayment(
  payments: readonly PaymentSummary[],
  kind?: PaymentKind,
  requestId?: string,
): boolean {
  return payments.some(
    (payment) =>
      (kind === undefined || payment.kind === kind) &&
      (requestId === undefined || payment.requestId === requestId) &&
      payment.status === "pending",
  );
}

export function paymentStatusBadge(status: PaymentStatus): {
  status: "payment-pending" | "payment-success" | "payment-failed";
  label: string;
} {
  if (status === "success") return { status: "payment-success", label: "Paid" };
  if (status === "failed") return { status: "payment-failed", label: "Failed" };
  return { status: "payment-pending", label: "Pending" };
}
