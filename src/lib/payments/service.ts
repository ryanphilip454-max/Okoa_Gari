import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isPaymentKind,
  isPaymentStatus,
  type PaymentKind,
  type PaymentSummary,
  toPaymentSummary,
  STALE_PAYMENT_AGE_MS,
} from "./types";
import { verifyTransaction } from "./paystack";

const PAYMENT_COLUMNS =
  "id, request_id, kind, amount, phone, reference, status, paid_at, created_at";

const LATE_REFUND_MESSAGE =
  (reference: string) =>
    `Your deposit was paid, but the truck had already been released or this request was cancelled, so it is now closed. A manual refund is due to your M-Pesa line — please quote payment reference ${reference}.`;

const POST_DEPOSIT_STATUSES = [
  "accepted",
  "on_the_way",
  "arrived",
  "towing",
  "delivered",
  "completed",
];

export type ConfirmPaymentResult = {
  found: boolean;
  status: "pending" | "success" | "failed";
  failureReason: string | null;
  refundDue: boolean;
  refundMessage: string | null;
  requestId: string | null;
  requestStatus: string | null;
};

type PaymentRow = {
  id: string;
  request_id: string;
  kind: string;
  amount: number;
  phone: string;
  reference: string;
  status: string;
  paid_at: string | null;
  created_at: string;
};

type RequestRow = {
  id: string;
  status: string;
  customer_id?: string;
  truck_id?: string | null;
  deposit_due_at: string | null;
  total_amount?: number;
  deposit_amount?: number;
};

// Short-lived in-memory cache of failure reasons from Verify. The payments table
// has no failure-reason column and we are not changing schema, so reasons are
// surfaced from Verify and cached briefly to avoid hammering Paystack.
const failureReasonCache = new Map<
  string,
  { reason: string; expiresAt: number }
>();
const FAILURE_CACHE_TTL_MS = 10 * 60 * 1000;

function cacheFailureReason(reference: string, reason: string) {
  if (failureReasonCache.size > 500) {
    const now = Date.now();
    for (const [key, entry] of failureReasonCache) {
      if (entry.expiresAt <= now) failureReasonCache.delete(key);
    }
    if (failureReasonCache.size > 500) failureReasonCache.clear();
  }
  failureReasonCache.set(reference, {
    reason,
    expiresAt: Date.now() + FAILURE_CACHE_TTL_MS,
  });
}

export async function getFailureReasonForReference(
  reference: string,
): Promise<string | null> {
  const cached = failureReasonCache.get(reference);
  if (cached && cached.expiresAt > Date.now()) return cached.reason;

  try {
    const verified = await Promise.race([
      verifyTransaction(reference),
      new Promise<{ kind: "unavailable" }>((resolve) =>
        setTimeout(() => resolve({ kind: "unavailable" }), 5000),
      ),
    ]);
    if (verified.kind === "failed") {
      cacheFailureReason(reference, verified.reason);
      return verified.reason;
    }
  } catch {
    // Reason lookup is best-effort; never block page render on it.
  }
  return null;
}

function emptyResult(overrides: Partial<ConfirmPaymentResult> = {}): ConfirmPaymentResult {
  return {
    found: true,
    status: "pending",
    failureReason: null,
    refundDue: false,
    refundMessage: null,
    requestId: null,
    requestStatus: null,
    ...overrides,
  };
}

async function loadPaymentByReference(
  admin: SupabaseClient,
  reference: string,
): Promise<PaymentRow | null> {
  const { data } = await admin
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .eq("reference", reference)
    .maybeSingle();
  return (data as PaymentRow | null) ?? null;
}

async function loadRequestForPayment(
  admin: SupabaseClient,
  requestId: string,
): Promise<RequestRow | null> {
  const { data } = await admin
    .from("requests")
    .select("id, status, deposit_due_at")
    .eq("id", requestId)
    .maybeSingle();
  return (data as RequestRow | null) ?? null;
}

async function expireOffersForClosedRequest(
  admin: SupabaseClient,
  requestId: string,
) {
  await admin
    .from("job_offers")
    .update({
      status: "expired",
      reason: "Request closed after a late deposit payment; manual refund due.",
    })
    .eq("request_id", requestId)
    .in("status", ["pending", "accepted"]);
}

/**
 * Handles a deposit that succeeded at Paystack when the request had already been
 * released back to searching or cancelled. Payment stays `success` (money moved),
 * an open request is cancelled, and the customer is told a manual refund is due
 * with the payment reference. Idempotent and safe to repeat.
 */
async function applyLateDepositState(
  admin: SupabaseClient,
  payment: PaymentRow,
  requestStatus: string,
): Promise<ConfirmPaymentResult> {
  let currentStatus = requestStatus;

  if (currentStatus !== "cancelled" && currentStatus !== "completed") {
    const { data: cancelled } = await admin
      .from("requests")
      .update({ status: "cancelled", truck_id: null, deposit_due_at: null })
      .eq("id", payment.request_id)
      .eq("status", currentStatus)
      .select("id, status")
      .maybeSingle();

    if (cancelled) {
      currentStatus = "cancelled";
      await expireOffersForClosedRequest(admin, payment.request_id);
    } else {
      const fresh = await loadRequestForPayment(admin, payment.request_id);
      currentStatus = fresh?.status ?? currentStatus;
    }
  } else {
    // Also make sure any leftover pending/accepted offers are expired on a
    // cancelled request (idempotent cleanup for repeated webhooks).
    await expireOffersForClosedRequest(admin, payment.request_id);
  }

  // `searching` after a release is closed above and becomes `cancelled`.
  // If a concurrent transition already moved it to an active status, it is not
  // a late payment anymore and no refund is due.
  if (POST_DEPOSIT_STATUSES.includes(currentStatus)) {
    return emptyResult({
      status: "success",
      requestId: payment.request_id,
      requestStatus: currentStatus,
    });
  }

  return emptyResult({
    status: "success",
    refundDue: true,
    refundMessage: LATE_REFUND_MESSAGE(payment.reference),
    requestId: payment.request_id,
    requestStatus: currentStatus,
  });
}

/**
 * Advances the request after a verified (or already DB-confirmed) payment.
 * Conditional updates on the current status make repeating harmless and let a
 * later call finish a half-done update.
 */
async function advanceRequestForPayment(
  admin: SupabaseClient,
  payment: PaymentRow,
): Promise<ConfirmPaymentResult> {
  const request = await loadRequestForPayment(admin, payment.request_id);
  if (!request) {
    return emptyResult({
      status: "success",
      requestId: payment.request_id,
    });
  }

  if (payment.kind === "balance") {
    if (request.status === "delivered") {
      await admin
        .from("requests")
        .update({ status: "completed" })
        .eq("id", payment.request_id)
        .eq("status", "delivered");
    }
    const after = await loadRequestForPayment(admin, payment.request_id);
    return emptyResult({
      status: "success",
      requestId: payment.request_id,
      requestStatus: after?.status ?? request.status,
    });
  }

  // Deposit
  if (POST_DEPOSIT_STATUSES.includes(request.status)) {
    if (request.deposit_due_at) {
      await admin
        .from("requests")
        .update({ deposit_due_at: null })
        .eq("id", payment.request_id)
        .not("deposit_due_at", "is", null);
    }
    return emptyResult({
      status: "success",
      requestId: payment.request_id,
      requestStatus: request.status,
    });
  }

  if (request.status === "awaiting_deposit") {
    await admin
      .from("requests")
      .update({ status: "accepted", deposit_due_at: null })
      .eq("id", payment.request_id)
      .eq("status", "awaiting_deposit");
  }

  const after = await loadRequestForPayment(admin, payment.request_id);
  const afterStatus = after?.status ?? request.status;

  if (afterStatus === "searching" || afterStatus === "cancelled") {
    return applyLateDepositState(admin, payment, afterStatus);
  }

  return emptyResult({
    status: "success",
    requestId: payment.request_id,
    requestStatus: afterStatus,
  });
}

/**
 * Single idempotent confirmation routine shared by the webhook, initiation and
 * polling. Verifies the reference with Paystack (when not already recorded as
 * `success` locally) and checks status, amount and currency before updating.
 */
export async function confirmPaymentByReference(
  admin: SupabaseClient,
  reference: string,
): Promise<ConfirmPaymentResult> {
  if (!reference.trim()) {
    return emptyResult({ found: false });
  }

  const payment = await loadPaymentByReference(admin, reference);
  if (!payment) {
    return emptyResult({ found: false });
  }

  // Already confirmed locally: only finish request transitions / late handling.
  if (payment.status === "success") {
    return advanceRequestForPayment(admin, payment);
  }

  // Locally marked failed: never resurrect a failed attempt row (retries use a
  // fresh row and reference because of one_live_payment).
  if (payment.status === "failed") {
    const reason = await getFailureReasonForReference(payment.reference);
    return emptyResult({
      status: "failed",
      failureReason: reason,
      requestId: payment.request_id,
    });
  }

  const request = await loadRequestForPayment(admin, payment.request_id);
  if (!request) {
    return emptyResult({
      requestId: payment.request_id,
    });
  }

  const verified = await verifyTransaction(payment.reference);

  if (verified.kind === "success") {
    // Paystack amounts are in subunits (KES × 100).
    const amountMatches =
      verified.amount !== null &&
      Number.isInteger(verified.amount) &&
      verified.amount === payment.amount * 100;
    const currencyMatches = verified.currency === "KES";
    const referenceMatches =
      verified.reference === null || verified.reference === payment.reference;

    if (!amountMatches || !currencyMatches || !referenceMatches) {
      console.error("[payments] verify mismatch", {
        code: "VERIFY_MISMATCH",
        kind: isPaymentKind(payment.kind) ? payment.kind : "unknown",
      });
      return emptyResult({
        status: "pending",
        requestId: payment.request_id,
        requestStatus: request.status,
      });
    }

    const paidAt =
      verified.paidAt && !Number.isNaN(Date.parse(verified.paidAt))
        ? new Date(verified.paidAt).toISOString()
        : (payment.paid_at ?? new Date().toISOString());

    await admin
      .from("payments")
      .update({ status: "success", paid_at: paidAt })
      .eq("id", payment.id)
      .eq("status", "pending");

    const afterPayment = await loadPaymentByReference(admin, payment.reference);
    if (afterPayment?.status === "success") {
      return advanceRequestForPayment(admin, afterPayment);
    }

    return emptyResult({
      status: isPaymentStatus(afterPayment?.status)
        ? afterPayment.status
        : "pending",
      requestId: payment.request_id,
      requestStatus: request.status,
    });
  }

  if (verified.kind === "failed") {
    cacheFailureReason(payment.reference, verified.reason);
    // Never downgrade a row that concurrently became `success`.
    await admin
      .from("payments")
      .update({ status: "failed" })
      .eq("id", payment.id)
      .eq("status", "pending");

    const afterPayment = await loadPaymentByReference(admin, payment.reference);
    if (afterPayment?.status === "success") {
      return advanceRequestForPayment(admin, afterPayment);
    }

    return emptyResult({
      status: "failed",
      failureReason: verified.reason,
      requestId: payment.request_id,
      requestStatus: request.status,
    });
  }

  // pending, pay_offline, not_found or unavailable: never guess failure.
  return emptyResult({
    status: "pending",
    requestId: payment.request_id,
    requestStatus: request.status,
  });
}

export type SweepScope = {
  customerId?: string;
  truckId?: string;
  requestId?: string;
  minAgeMs?: number;
  limit?: number;
};

/**
 * Verifies stale pending payments (older than 3 minutes by default) for a
 * customer, driver's truck or a specific request.
 */
export async function sweepStalePendingPayments(
  admin: SupabaseClient,
  scope: SweepScope,
): Promise<ConfirmPaymentResult[]> {
  const minAgeMs = scope.minAgeMs ?? STALE_PAYMENT_AGE_MS;
  const limit = Math.min(Math.max(scope.limit ?? 8, 1), 25);
  const cutoff = new Date(Date.now() - minAgeMs).toISOString();

  const { data: pendingRows, error } = await admin
    .from("payments")
    .select("id, request_id, reference")
    .eq("status", "pending")
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(50);

  if (error || !pendingRows?.length) return [];

  const requestIds = Array.from(
    new Set(pendingRows.map((row) => row.request_id as string)),
  );
  const { data: requests } = await admin
    .from("requests")
    .select("id, customer_id, truck_id")
    .in("id", requestIds);

  const requestMap = new Map(
    (requests ?? []).map((row) => [
      row.id as string,
      row as { id: string; customer_id: string; truck_id: string | null },
    ]),
  );

  const targets = pendingRows
    .filter((row) => {
      if (scope.requestId && row.request_id !== scope.requestId) return false;
      const req = requestMap.get(row.request_id as string);
      if (!req) return false;
      if (scope.customerId && req.customer_id !== scope.customerId) return false;
      if (scope.truckId && req.truck_id !== scope.truckId) return false;
      return true;
    })
    .slice(0, limit);

  const settled = await Promise.allSettled(
    targets.map((row) =>
      confirmPaymentByReference(admin, row.reference as string),
    ),
  );

  return settled.flatMap((item) =>
    item.status === "fulfilled" ? [item.value] : [],
  );
}

export async function listPaymentsForRequests(
  admin: SupabaseClient,
  requestIds: string[],
): Promise<PaymentSummary[]> {
  if (!requestIds.length) return [];
  const { data, error } = await admin
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .in("request_id", requestIds)
    .order("created_at", { ascending: false });

  if (error || !data) return [];
  return data.map((row) => toPaymentSummary(row));
}

export async function listPaymentsForRequest(
  admin: SupabaseClient,
  requestId: string,
): Promise<PaymentSummary[]> {
  return listPaymentsForRequests(admin, [requestId]);
}

/** Returns non-failed payment rows for a request (at most one per kind). */
export async function listLivePaymentsForRequest(
  admin: SupabaseClient,
  requestId: string,
): Promise<PaymentSummary[]> {
  const { data } = await admin
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .eq("request_id", requestId)
    .neq("status", "failed")
    .order("created_at", { ascending: false });
  return (data ?? []).map((row) => toPaymentSummary(row));
}

export type { PaymentKind, PaymentSummary };
