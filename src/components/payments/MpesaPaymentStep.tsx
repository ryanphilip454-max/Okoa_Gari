"use client";

import { useEffect, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  AlertCircleIcon,
  CheckmarkCircle02Icon,
  SmartPhone01Icon,
} from "@hugeicons/core-free-icons";
import {
  getPaymentStatus,
  initiateMpesaPayment,
  type PaymentActionResult,
} from "@/app/payments/actions";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { kes } from "@/components/jobs/format";
import { normalizeKenyanPhone } from "@/lib/auth/phone";
import type { CustomerState } from "@/lib/customer/types";
import {
  type PaymentKind,
  type PaymentSummary,
  latestPaymentForKind,
} from "@/lib/payments/types";
import styles from "./MpesaPaymentStep.module.css";

const POLL_INTERVAL_MS = 4000;

export type MpesaPaymentStepProps = {
  requestId: string;
  kind: PaymentKind;
  /** Display-only amount from server-loaded state; server re-reads DB amount. */
  amount: number;
  defaultPhone: string;
  /** Newest-first payments for this request. */
  payments: PaymentSummary[];
  notice?: string;
  onStateChange: (state: CustomerState) => void;
  onPendingChange?: (pending: boolean) => void;
}

const NOOP_PENDING_CHANGE = () => undefined;

export function MpesaPaymentStep({
  requestId,
  kind,
  amount,
  defaultPhone,
  payments,
  notice,
  onStateChange,
  onPendingChange = NOOP_PENDING_CHANGE,
}: MpesaPaymentStepProps) {
  const latest = latestPaymentForKind(payments, kind, requestId);
  const isServerPending = latest?.status === "pending";
  const [phone, setPhone] = useState(defaultPhone || "+254");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pollNote, setPollNote] = useState<string | null>(null);

  const onStateChangeRef = useRef(onStateChange);
  useEffect(() => {
    onStateChangeRef.current = onStateChange;
  }, [onStateChange]);
  const lastReasonFetchRef = useRef<string | null>(null);

  function applyActionResult(result: PaymentActionResult) {
    if (!result.state) return;
    const enrichedPayments = result.state.payments.map((item) => {
      const matchesFocused =
        (result.payment && item.id === result.payment.id) ||
        (!result.payment && latest && item.id === latest.id);
      if (!matchesFocused) return item;
      const reason =
        result.payment?.failureReason ??
        result.failureReason ??
        item.failureReason;
      return reason ? { ...item, failureReason: reason } : item;
    });
    onStateChangeRef.current({
      ...result.state,
      payments: enrichedPayments,
    });
  }

  // Report pending state to parent so Cancel is disabled while paying.
  const pendingUi = busy || isServerPending;
  useEffect(() => {
    onPendingChange(pendingUi);
  }, [pendingUi, onPendingChange]);

  useEffect(() => {
    return () => {
      onPendingChange(false);
    };
  }, [onPendingChange]);

  // Poll Paystack (via server action Verify) every 4s while payment is pending.
  useEffect(() => {
    if (!isServerPending) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;

    async function tick() {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const result = await getPaymentStatus({ requestId, kind });
        if (cancelled) return;
        if (result.ok) {
          setPollNote(null);
          applyActionResult(result);
        } else {
          setPollNote(result.error ?? "Checking payment status…");
        }
      } catch {
        if (!cancelled) {
          setPollNote(
            "Reconnecting to check your payment status. Keep this page open.",
          );
        }
      } finally {
        inFlight = false;
        if (!cancelled) {
          timer = setTimeout(() => void tick(), POLL_INTERVAL_MS);
        }
      }
    }

    timer = setTimeout(() => void tick(), 1500);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isServerPending, latest?.id, requestId, kind]);

  // On a fresh load of an already-failed payment, fetch its failure reason once.
  useEffect(() => {
    if (
      latest?.status !== "failed" ||
      latest.failureReason ||
      lastReasonFetchRef.current === latest.id
    ) {
      return;
    }
    lastReasonFetchRef.current = latest.id;
    let cancelled = false;

    void (async () => {
      try {
        const result = await getPaymentStatus({
          requestId,
          kind,
          reference: latest.reference,
        });
        if (!cancelled && result.ok) applyActionResult(result);
      } catch {
        // Generic failure copy already shown.
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest?.id, latest?.status, latest?.failureReason, requestId, kind]);

  async function handlePay() {
    if (busy || isServerPending) return;

    const normalized = normalizeKenyanPhone(phone);
    if (!normalized) {
      setActionError(
        "Enter a valid Kenyan M-Pesa number, for example +254712345678.",
      );
      return;
    }

    setPhone(normalized);
    setBusy(true);
    setActionError(null);

    try {
      const result = await initiateMpesaPayment({
        requestId,
        kind,
        phone: normalized,
      });

      if (result.payment?.status === "failed") {
        // The failed payment card shows the failure reason; enrich and push state.
        applyActionResult({
          ...result,
          payment: {
            ...result.payment,
            failureReason:
              result.payment.failureReason ?? result.failureReason ?? result.error ?? null,
          },
        });
        setActionError(null);
      } else {
        applyActionResult(result);
        if (!result.ok && result.error) {
          setActionError(result.error);
        } else if (result.payment?.status === "pending" && !result.state) {
          // Safety net: refresh status so pending row appears and polling starts.
          const statusResult = await getPaymentStatus({ requestId, kind });
          if (statusResult.ok) applyActionResult(statusResult);
        }
      }
    } catch {
      setActionError(
        "We could not reach the server. If you already received an M-Pesa prompt, do not pay again — we are checking the payment status.",
      );
      // Check whether a payment actually reached our server before returning.
      try {
        const statusResult = await getPaymentStatus({ requestId, kind });
        if (statusResult.ok) applyActionResult(statusResult);
      } catch {
        // Next visibility/realtime refresh will reconcile state.
      }
    } finally {
      setBusy(false);
    }
  }

  const title =
    kind === "deposit" ? "Pay deposit with M-Pesa" : "Pay balance with M-Pesa";
  const amountLabel = kind === "deposit" ? "Deposit amount" : "Balance amount";
  const retry = latest?.status === "failed";

  return (
    <div className={styles.box}>
      <div className={styles.headerRow}>
        <div className={styles.titleGroup}>
          <p className={styles.boxEyebrow}>{title}</p>
          <p className={styles.amountLabel}>{amountLabel}</p>
        </div>
        <p className={styles.amount}>{kes(amount)}</p>
      </div>

      {notice ? (
        <p className={styles.notice} role="note">
          {notice}
        </p>
      ) : null}

      {isServerPending && latest ? (
        <div className={styles.pendingBox} role="status" aria-live="polite">
          <div className={styles.statusHeader}>
            <HugeiconsIcon
              icon={SmartPhone01Icon}
              size={22}
              strokeWidth={2}
              aria-hidden="true"
              className={styles.orangeIcon}
            />
            <h3>Check your phone and enter your PIN</h3>
          </div>
          <p className={styles.bodyText}>
            An M-Pesa prompt for <strong>{kes(latest.amount)}</strong> was sent to{" "}
            <strong>{latest.phone}</strong>. Enter your M-Pesa PIN on your phone
            to approve it.
          </p>
          <dl className={styles.metaList}>
            <div className={styles.metaRow}>
              <dt>Payment reference</dt>
              <dd className={styles.reference}>{latest.reference}</dd>
            </div>
            <div className={styles.metaRow}>
              <dt>Live status</dt>
              <dd>Waiting for M-Pesa confirmation…</dd>
            </div>
          </dl>
          {pollNote ? (
            <p className={styles.hint} role="status">
              {pollNote}
            </p>
          ) : null}
          <p className={styles.hint}>
            Stay on this page. We check with Paystack automatically every few
            seconds. Do not start another payment while this one is pending.
          </p>
        </div>
      ) : (
        <>
          {latest?.status === "failed" ? (
            <div className={styles.failedBox} role="alert">
              <div className={styles.statusHeader}>
                <HugeiconsIcon
                  icon={AlertCircleIcon}
                  size={20}
                  strokeWidth={2}
                  aria-hidden="true"
                  className={styles.dangerIcon}
                />
                <h3>Payment failed</h3>
              </div>
              <p className={styles.bodyText}>
                {latest.failureReason ??
                  "The M-Pesa payment did not go through. You can try again below."}
              </p>
              {latest.reference ? (
                <p className={styles.hint}>
                  Last attempt reference:{" "}
                  <span className={styles.reference}>{latest.reference}</span>
                </p>
              ) : null}
            </div>
          ) : null}

          {latest?.status === "success" ? (
            <div className={styles.successBox} role="status">
              <div className={styles.statusHeader}>
                <HugeiconsIcon
                  icon={CheckmarkCircle02Icon}
                  size={20}
                  strokeWidth={2}
                  aria-hidden="true"
                  className={styles.successIcon}
                />
                <h3>Payment confirmed</h3>
              </div>
              <p className={styles.bodyText}>
                {kes(latest.amount)} paid via M-Pesa. Reference:{" "}
                <span className={styles.reference}>{latest.reference}</span>
              </p>
            </div>
          ) : null}

          <div className={styles.formStack}>
            <Input
              label="M-Pesa phone number"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+254712345678"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              hint="Prefilled from your account in +254 format. The STK prompt goes to this number."
              disabled={busy}
              required
            />

            {actionError ? (
              <p className={styles.error} role="alert">
                {actionError}
              </p>
            ) : null}

            <Button
              type="button"
              fullWidth
              leadingIcon={SmartPhone01Icon}
              loading={busy}
              loadingText="Sending M-Pesa prompt"
              onClick={() => void handlePay()}
            >
              {retry
                ? `Retry M-Pesa payment (${kes(amount)})`
                : kind === "deposit"
                  ? `Pay deposit (${kes(amount)})`
                  : `Pay balance (${kes(amount)})`}
            </Button>
            <p className={styles.hint}>
              You stay inside Okoa Gari. Only enter your M-Pesa PIN on your
              phone&apos;s own prompt, never on this page.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
