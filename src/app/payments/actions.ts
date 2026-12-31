"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { normalizeKenyanPhone } from "@/lib/auth/phone";
import {
  expireStaleDepositWindows,
  loadCustomerState,
} from "@/lib/customer/state";
import type { CustomerState } from "@/lib/customer/types";
import {
  chargeMpesa,
  getPaystackTestSecret,
  verifyTransaction,
} from "@/lib/payments/paystack";
import {
  confirmPaymentByReference,
  getFailureReasonForReference,
  listPaymentsForRequest,
  sweepStalePendingPayments,
} from "@/lib/payments/service";
import {
  isPaymentKind,
  type PaymentKind,
  type PaymentSummary,
  toPaymentSummary,
} from "@/lib/payments/types";

const PAYMENT_COLUMNS =
  "id, request_id, kind, amount, phone, reference, status, paid_at, created_at";

export type PaymentActionResult = {
  ok: boolean;
  error?: string;
  message?: string;
  payment: PaymentSummary | null;
  payments: PaymentSummary[];
  failureReason: string | null;
  refundDue: boolean;
  refundMessage: string | null;
  requestStatus: string | null;
  /** Fresh customer state when the caller is the owning customer. */
  state?: CustomerState;
};

type RequestContextRow = {
  id: string;
  customer_id: string;
  status: string;
  truck_id: string | null;
  deposit_due_at: string | null;
  total_amount: number;
  deposit_amount: number;
};

function failResult(
  error: string,
  extras: Partial<PaymentActionResult> = {},
): PaymentActionResult {
  return {
    ok: false,
    error,
    payment: null,
    payments: [],
    failureReason: null,
    refundDue: false,
    refundMessage: null,
    requestStatus: null,
    ...extras,
  };
}

function makeReference(kind: PaymentKind): string {
  // Paystack allows only alphanumeric, hyphen and dot. Use alphanumeric only.
  return `OKG${kind === "deposit" ? "D" : "B"}${Date.now().toString(36).toUpperCase()}${randomBytes(7).toString("hex").toUpperCase()}`;
}

function revalidatePaymentPaths(requestId?: string) {
  revalidatePath("/customer");
  revalidatePath("/customer/payments");
  if (requestId) {
    revalidatePath(`/customer/receipts/${requestId}`);
  }
  revalidatePath("/driver");
  revalidatePath("/driver/payments");
}

async function getAuthUserAndRole() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("role, phone")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!profile || (profile.role !== "customer" && profile.role !== "driver")) {
    return null;
  }

  return {
    admin,
    userId: data.user.id as string,
    email: typeof data.user.email === "string" ? data.user.email : null,
    role: profile.role as "customer" | "driver",
    profilePhone: (profile.phone as string | null) ?? null,
  };
}

async function loadRequestContext(
  admin: SupabaseClient,
  requestId: string,
): Promise<RequestContextRow | null> {
  const { data } = await admin
    .from("requests")
    .select(
      "id, customer_id, status, truck_id, deposit_due_at, total_amount, deposit_amount",
    )
    .eq("id", requestId)
    .maybeSingle();
  return (data as RequestContextRow | null) ?? null;
}

async function findLatestPaymentForKind(
  admin: SupabaseClient,
  requestId: string,
  kind: PaymentKind,
) {
  const { data } = await admin
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .eq("request_id", requestId)
    .eq("kind", kind)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? toPaymentSummary(data) : null;
}

async function findLivePaymentForKind(
  admin: SupabaseClient,
  requestId: string,
  kind: PaymentKind,
): Promise<PaymentSummary | null> {
  const { data } = await admin
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .eq("request_id", requestId)
    .eq("kind", kind)
    .neq("status", "failed")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? toPaymentSummary(data) : null;
}

async function buildCustomerStateFor(
  admin: SupabaseClient,
  userId: string,
  role: "customer" | "driver",
): Promise<CustomerState | undefined> {
  if (role !== "customer") return undefined;
  return loadCustomerState(admin, userId);
}

/**
 * Starts an M-Pesa STK push through Paystack in test mode.
 * Amount is always read from the database, never from the browser.
 */
export async function initiateMpesaPayment(input: {
  requestId: unknown;
  kind: unknown;
  phone: unknown;
}): Promise<PaymentActionResult> {
  const auth = await getAuthUserAndRole();
  if (!auth) {
    return failResult("Your session has expired. Sign in again.");
  }
  if (auth.role !== "customer") {
    return failResult("Only customer accounts can make payments.");
  }
  if (!auth.email) {
    return failResult(
      "Your account does not have an email address, which Paystack requires for receipts.",
    );
  }

  const requestId =
    typeof input?.requestId === "string" ? input.requestId.trim() : "";
  const kind = input?.kind;

  if (!requestId || !isPaymentKind(kind)) {
    return failResult("Invalid payment request.");
  }

  const rawPhone =
    typeof input?.phone === "string" && input.phone.trim()
      ? input.phone
      : (auth.profilePhone ?? "");
  const normalizedPhone = normalizeKenyanPhone(rawPhone);
  if (!normalizedPhone) {
    return failResult(
      "Enter a valid M-Pesa phone number, for example +254712345678.",
    );
  }

  const admin = auth.admin;
  const initialRequest = await loadRequestContext(admin, requestId);
  if (!initialRequest || initialRequest.customer_id !== auth.userId) {
    return failResult("You do not have access to this request.");
  }

  // Verify stale pending attempts first so a failed old attempt cannot block a retry.
  await sweepStalePendingPayments(admin, {
    requestId,
    minAgeMs: 3 * 60 * 1000,
  }).catch(() => []);

  if (kind === "deposit") {
    await expireStaleDepositWindows(admin, auth.userId).catch(() => {});
  }

  const request = await loadRequestContext(admin, requestId);
  if (!request || request.customer_id !== auth.userId) {
    return failResult("You do not have access to this request.");
  }

  // Idempotent handling of an existing live payment (double tap, retry, reload).
  const existingLive = await findLivePaymentForKind(admin, requestId, kind);
  if (existingLive) {
    const payments = await listPaymentsForRequest(admin, requestId);
    const state = await buildCustomerStateFor(admin, auth.userId, auth.role);
    if (existingLive.status === "pending") {
      return {
        ok: true,
        message: "Check your phone and enter your PIN",
        payment: existingLive,
        payments,
        failureReason: null,
        refundDue: false,
        refundMessage: null,
        requestStatus: request.status,
        state,
      };
    }
    // Already `success`: finish any half-done request advance.
    const confirmed = await confirmPaymentByReference(
      admin,
      existingLive.reference,
    ).catch(() => null);
    const freshPayments = await listPaymentsForRequest(admin, requestId);
    const freshPayment =
      freshPayments.find((p) => p.id === existingLive.id) ?? existingLive;
    revalidatePaymentPaths(requestId);
    return {
      ok: true,
      message: "This payment is already confirmed.",
      payment: freshPayment,
      payments: freshPayments.length ? freshPayments : payments,
      failureReason: confirmed?.failureReason ?? null,
      refundDue: confirmed?.refundDue ?? false,
      refundMessage: confirmed?.refundMessage ?? null,
      requestStatus: confirmed?.requestStatus ?? request.status,
      state: await buildCustomerStateFor(admin, auth.userId, auth.role),
    };
  }

  // Validate status and compute amount from DB (never from browser).
  let amountKes = 0;
  if (kind === "deposit") {
    const unexpired =
      request.deposit_due_at !== null &&
      Date.parse(request.deposit_due_at) > Date.now();
    if (request.status !== "awaiting_deposit" || !unexpired) {
      const state = await buildCustomerStateFor(admin, auth.userId, auth.role);
      revalidatePaymentPaths(requestId);
      return failResult(
        request.status === "awaiting_deposit"
          ? "The 5-minute deposit window expired. If your payment went through, it will be confirmed automatically; otherwise choose a truck again."
          : "This request is not waiting for a deposit right now.",
        {
          payments: await listPaymentsForRequest(admin, requestId),
          requestStatus: request.status,
          state,
        },
      );
    }
    amountKes = request.deposit_amount;
  } else {
    if (request.status !== "delivered") {
      const state = await buildCustomerStateFor(admin, auth.userId, auth.role);
      return failResult(
        request.status === "completed"
          ? "This job is already completed and fully paid."
          : "The balance can be paid once the driver has marked the vehicle delivered.",
        {
          payments: await listPaymentsForRequest(admin, requestId),
          requestStatus: request.status,
          state,
        },
      );
    }
    amountKes = request.total_amount - request.deposit_amount;
  }

  if (!Number.isInteger(amountKes) || amountKes <= 0) {
    return failResult("There is no payable amount for this step.");
  }

  // Test-mode key check before inserting a pending row so a missing key never
  // leaves a stuck pending payment behind.
  if (!getPaystackTestSecret()) {
    return failResult(
      "M-Pesa payments are temporarily unavailable right now. Please try again later.",
      {
        payments: await listPaymentsForRequest(admin, requestId),
        requestStatus: request.status,
      },
    );
  }

  // Insert pending row FIRST. The unique index one_live_payment prevents two
  // concurrent taps from both reaching Paystack.
  let insertedId: string | null = null;
  let reference = makeReference(kind);
  let paymentRow = null as Awaited<ReturnType<typeof findLatestPaymentForKind>>;

  for (let attempt = 0; attempt < 2; attempt++) {
    const { data: inserted, error: insertError } = await admin
      .from("payments")
      .insert({
        request_id: requestId,
        kind,
        amount: amountKes,
        phone: normalizedPhone,
        reference,
        status: "pending",
      })
      .select(PAYMENT_COLUMNS)
      .single();

    if (!insertError && inserted) {
      insertedId = inserted.id as string;
      paymentRow = toPaymentSummary(inserted);
      break;
    }

    if (insertError?.code === "23505") {
      // Lost a double-tap race or reference collision: check one_live_payment first.
      const concurrentLive = await findLivePaymentForKind(admin, requestId, kind);
      if (concurrentLive) {
        const payments = await listPaymentsForRequest(admin, requestId);
        const state = await buildCustomerStateFor(admin, auth.userId, auth.role);
        return {
          ok: true,
          message: "Check your phone and enter your PIN",
          payment: concurrentLive,
          payments,
          failureReason: null,
          refundDue: false,
          refundMessage: null,
          requestStatus: request.status,
          state,
        };
      }
      // Otherwise it was a reference collision; retry once with a new reference.
      reference = makeReference(kind);
      continue;
    }

    return failResult(
      "We could not start the payment. Please check your connection and try again.",
      { requestStatus: request.status },
    );
  }

  if (!insertedId || !paymentRow) {
    return failResult("We could not start the payment. Please try again.", {
      requestStatus: request.status,
    });
  }

  const chargeResult = await chargeMpesa({
    email: auth.email,
    amountKes,
    reference,
    phone: normalizedPhone,
  }).catch(() => ({ kind: "uncertain" as const }));

  if (chargeResult.kind === "success") {
    // Independently verify via Verify Transaction before confirming success.
    const confirmed = await confirmPaymentByReference(admin, reference).catch(
      () => null,
    );
    const payments = await listPaymentsForRequest(admin, requestId);
    const payment =
      payments.find((p) => p.reference === reference) ?? paymentRow;
    const state = await buildCustomerStateFor(admin, auth.userId, auth.role);
    revalidatePaymentPaths(requestId);
    return {
      ok: payment.status === "success" || payment.status === "pending",
      payment,
      payments,
      failureReason: confirmed?.failureReason ?? null,
      refundDue: confirmed?.refundDue ?? false,
      refundMessage: confirmed?.refundMessage ?? null,
      message:
        payment.status === "success"
          ? "Payment confirmed."
          : "We are confirming your payment with M-Pesa.",
      requestStatus:
        confirmed?.requestStatus ?? state?.request?.status ?? request.status,
      state,
    };
  }

  if (chargeResult.kind === "pending") {
    const payments = await listPaymentsForRequest(admin, requestId);
    const payment =
      payments.find((p) => p.reference === reference) ?? paymentRow;
    const state = await buildCustomerStateFor(admin, auth.userId, auth.role);
    revalidatePaymentPaths(requestId);
    return {
      ok: true,
      message: "Check your phone and enter your PIN",
      payment,
      payments,
      failureReason: null,
      refundDue: false,
      refundMessage: null,
      requestStatus: request.status,
      state,
    };
  }

  if (chargeResult.kind === "failed") {
    const confirmed = await confirmPaymentByReference(admin, reference).catch(
      () => null,
    );
    const payments = await listPaymentsForRequest(admin, requestId);
    let payment =
      payments.find((p) => p.reference === reference) ?? paymentRow;
    const failureReason =
      confirmed?.failureReason ?? chargeResult.reason ?? null;

    if (payment.status === "pending") {
      // Paystack's charge response itself confirmed a failed transaction for
      // this reference; ensure the row does not stay stuck when Verify lagged.
      await admin
        .from("payments")
        .update({ status: "failed" })
        .eq("id", insertedId)
        .eq("status", "pending");
      payment = { ...payment, status: "failed" };
    }
    payment = { ...payment, failureReason };

    const state = await buildCustomerStateFor(admin, auth.userId, auth.role);
    revalidatePaymentPaths(requestId);
    return failResult(
      failureReason ?? "The M-Pesa payment was declined. You can try again.",
      {
        payment,
        payments: payments.map((p) =>
          p.id === payment.id ? payment : p,
        ),
        failureReason,
        requestStatus: request.status,
        state,
      },
    );
  }

  if (chargeResult.kind === "rejected") {
    // Paystack rejected the request before creating a transaction. Confirm with
    // Verify that no transaction exists before marking failed so retry is safe.
    const verified = await verifyTransaction(reference).catch(() => ({
      kind: "unavailable" as const,
    }));

    if (verified.kind === "not_found" || verified.kind === "failed") {
      await admin
        .from("payments")
        .update({ status: "failed" })
        .eq("id", insertedId)
        .eq("status", "pending");
      const failedSummary: PaymentSummary = {
        ...paymentRow,
        status: "failed",
        failureReason: chargeResult.message,
      };
      const state = await buildCustomerStateFor(admin, auth.userId, auth.role);
      revalidatePaymentPaths(requestId);
      return failResult(
        "We could not send the M-Pesa prompt to that phone number. Check the number and try again.",
        {
          payment: failedSummary,
          payments: [failedSummary, ...(await listPaymentsForRequest(admin, requestId)).filter((p) => p.id !== insertedId)],
          failureReason: chargeResult.message,
          requestStatus: request.status,
          state,
        },
      );
    }

    if (verified.kind === "success") {
      const confirmed = await confirmPaymentByReference(admin, reference).catch(
        () => null,
      );
      const state = await buildCustomerStateFor(admin, auth.userId, auth.role);
      return {
        ok: true,
        payment: confirmed?.status
          ? { ...paymentRow, status: confirmed.status }
          : paymentRow,
        payments: await listPaymentsForRequest(admin, requestId),
        failureReason: null,
        refundDue: confirmed?.refundDue ?? false,
        refundMessage: confirmed?.refundMessage ?? null,
        requestStatus: confirmed?.requestStatus ?? request.status,
        state,
      };
    }
  }

  // `uncertain` (or rejected with Verify unavailable): charge may be in flight.
  // Keep `pending` and let polling + Verify resolve it.
  const payments = await listPaymentsForRequest(admin, requestId);
  const payment = payments.find((p) => p.reference === reference) ?? paymentRow;
  const state = await buildCustomerStateFor(admin, auth.userId, auth.role);
  revalidatePaymentPaths(requestId);
  return {
    ok: true,
    message:
      "We sent your payment request and are confirming it. Check your phone and enter your PIN if prompted.",
    payment,
    payments,
    failureReason: null,
    refundDue: false,
    refundMessage: null,
    requestStatus: request.status,
    state,
  };
}

/**
 * Returns live payment status for the owning customer (or assigned driver's
 * truck). For `pending` rows it verifies with Paystack so polling never depends
 * on the webhook arriving.
 */
export async function getPaymentStatus(input: {
  requestId: unknown;
  kind?: unknown;
  reference?: unknown;
}): Promise<PaymentActionResult> {
  const auth = await getAuthUserAndRole();
  if (!auth) {
    return failResult("Your session has expired. Sign in again.");
  }

  const requestId =
    typeof input?.requestId === "string" ? input.requestId.trim() : "";
  if (!requestId) return failResult("Invalid payment request.");

  const admin = auth.admin;
  const request = await loadRequestContext(admin, requestId);
  if (!request) {
    return failResult("We could not find that request.");
  }

  if (auth.role === "customer") {
    if (request.customer_id !== auth.userId) {
      return failResult("You do not have access to these payments.");
    }
  } else {
    if (!request.truck_id) {
      return failResult("You do not have access to these payments.");
    }
    const { data: truck } = await admin
      .from("trucks")
      .select("id")
      .eq("driver_id", auth.userId)
      .eq("id", request.truck_id)
      .maybeSingle();
    if (!truck) {
      return failResult("You do not have access to these payments.");
    }
  }

  let targetId: string | null = null;
  let targetReference: string | null = null;

  if (typeof input.reference === "string" && input.reference.trim()) {
    const { data: byRef } = await admin
      .from("payments")
      .select("id, request_id, reference")
      .eq("reference", input.reference.trim())
      .maybeSingle();
    if (byRef && byRef.request_id === requestId) {
      targetId = byRef.id as string;
      targetReference = byRef.reference as string;
    }
  } else if (isPaymentKind(input.kind)) {
    const latest = await findLatestPaymentForKind(admin, requestId, input.kind);
    targetId = latest?.id ?? null;
    targetReference = latest?.reference ?? null;
  } else {
    const { data: latestAny } = await admin
      .from("payments")
      .select("id, reference")
      .eq("request_id", requestId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    targetId = (latestAny?.id as string | undefined) ?? null;
    targetReference = (latestAny?.reference as string | undefined) ?? null;
  }

  let confirmOutcome: Awaited<
    ReturnType<typeof confirmPaymentByReference>
  > | null = null;

  if (targetReference) {
    confirmOutcome = await confirmPaymentByReference(
      admin,
      targetReference,
    ).catch(() => null);
  }

  const payments = await listPaymentsForRequest(admin, requestId);
  let payment = targetId
    ? (payments.find((p) => p.id === targetId) ?? null)
    : null;

  if (payment && payment.status === "failed") {
    const reason =
      confirmOutcome?.failureReason ??
      payment.failureReason ??
      (await getFailureReasonForReference(payment.reference));
    payment = { ...payment, failureReason: reason };
  }

  if (confirmOutcome && (confirmOutcome.refundDue || confirmOutcome.failureReason || confirmOutcome.status === "success")) {
    revalidatePaymentPaths(requestId);
  }

  const freshRequest = await loadRequestContext(admin, requestId);
  const state = await buildCustomerStateFor(admin, auth.userId, auth.role);

  return {
    ok: true,
    payment,
    payments,
    failureReason:
      payment?.status === "failed"
        ? (payment.failureReason ?? confirmOutcome?.failureReason ?? null)
        : null,
    refundDue: confirmOutcome?.refundDue ?? false,
    refundMessage: confirmOutcome?.refundMessage ?? null,
    requestStatus: freshRequest?.status ?? null,
    state,
  };
}
