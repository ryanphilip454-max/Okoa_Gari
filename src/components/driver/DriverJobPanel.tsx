"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  BellRingIcon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  PhoneCallIcon,
  TruckDeliveryIcon,
} from "@hugeicons/core-free-icons";
import {
  acceptOffer,
  advanceJobStatus,
  getDriverState,
  rejectOffer,
} from "@/app/driver/actions";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { LazyTripMap } from "@/components/customer/LazyTripMap";
import { kes, formatCountdown } from "@/components/jobs/format";
import { StatusTimeline } from "@/components/jobs/StatusTimeline";
import { createClient } from "@/lib/supabase/client";
import type {
  DriverJob,
  DriverJobState,
  DriverOfferRequest,
} from "@/lib/driver/jobs";
import { TRUCK_TYPE_LABELS } from "@/lib/driver/trucks";
import { useCoalescedTrigger } from "@/lib/realtime/useCoalescedTrigger";
import styles from "./DriverJobPanel.module.css";

type DriverJobPanelProps = {
  driverId: string;
  truckId: string;
  state: DriverJobState;
  onStateChange: (state: DriverJobState) => void;
};

const NEXT_STEP: Partial<
  Record<DriverJob["status"], { status: string; label: string }>
> = {
  accepted: { status: "on_the_way", label: "Start: On the way" },
  on_the_way: { status: "arrived", label: "Mark arrived at pickup" },
  arrived: { status: "towing", label: "Start towing" },
  towing: { status: "delivered", label: "Mark delivered" },
};

const BADGE_FOR_STATUS = {
  awaiting_deposit: "awaiting-deposit",
  accepted: "accepted",
  on_the_way: "on-the-way",
  arrived: "arrived",
  towing: "towing",
  delivered: "delivered",
} as const;

/** Plays a short alert tone and vibrates where the browser allows it. */
function playNewOfferAlert() {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate([200, 100, 200]);
    }
  } catch {
    // Vibration is optional.
  }

  try {
    const AudioContextClass =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioContextClass) return;

    const context = new AudioContextClass();
    if (context.state === "suspended") {
      void context.resume();
    }

    const start = context.currentTime;
    [
      { frequency: 880, offset: 0, duration: 0.14 },
      { frequency: 660, offset: 0.18, duration: 0.2 },
    ].forEach(({ frequency, offset, duration }) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start + offset);
      gain.gain.exponentialRampToValueAtTime(0.16, start + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start + offset);
      oscillator.stop(start + offset + duration + 0.02);
    });
    window.setTimeout(() => void context.close(), 700);
  } catch {
    // Autoplay policies may block sound until the user interacts with the page.
  }
}

function TripSummary({
  offer,
  customerLocation = null,
}: {
  offer: DriverOfferRequest | DriverJob;
  customerLocation?: DriverJob["customerLocation"];
}) {
  return (
    <>
      <dl className={styles.details}>
        <div className={styles.detailRow}>
          <dt>Vehicle</dt>
          <dd>
            {offer.vehicleReg} · {offer.vehicleModel}
          </dd>
        </div>
        <div className={styles.detailRow}>
          <dt>Problem</dt>
          <dd>{offer.problem}</dd>
        </div>
        <div className={styles.detailRow}>
          <dt>Truck type</dt>
          <dd>{TRUCK_TYPE_LABELS[offer.truckType]}</dd>
        </div>
        <div className={styles.detailRow}>
          <dt>Pickup</dt>
          <dd>{offer.pickup.label}</dd>
        </div>
        <div className={styles.detailRow}>
          <dt>Drop-off</dt>
          <dd>{offer.dropoff.label}</dd>
        </div>
        <div className={styles.detailRow}>
          <dt>Road distance</dt>
          <dd>{offer.distanceKm.toFixed(2)} km</dd>
        </div>
        <div className={styles.detailRow}>
          <dt>Total</dt>
          <dd>{kes(offer.totalAmount)}</dd>
        </div>
        <div className={styles.detailRow}>
          <dt>30% deposit</dt>
          <dd>{kes(offer.depositAmount)}</dd>
        </div>
      </dl>

      <LazyTripMap
        pickup={offer.pickup}
        dropoff={offer.dropoff}
        route={[]}
        activeField="pickup"
        onMapClick={() => undefined}
        onMarkerDrag={() => undefined}
        readOnly
        customerLocation={customerLocation}
      />
    </>
  );
}

export function DriverJobPanel({
  driverId,
  truckId,
  state,
  onStateChange,
}: DriverJobPanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [nowMs, setNowMs] = useState<number | null>(null);
  const alertedOfferRef = useRef<string | null>(null);
  const syncedExpiryRef = useRef<string | null>(null);

  const offer = state.offer;
  const job = state.job;
  const offerId = offer?.id ?? null;

  // Single-flight + short trailing debounce so Realtime bursts never stack
  // overlapping server-action POSTs and starve job-action requests of sockets.
  const refetch = useCoalescedTrigger(async () => {
    const result = await getDriverState();
    if (result.ok) onStateChange(result.state);
  });

  // Realtime delivery with refetch on reconnect and tab visibility.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel(`driver-jobs-${driverId}`);

    // No column filters: these tables use primary-key replica identity, so
    // Realtime rejects filters on non-PK columns. RLS scopes events to this
    // driver, and refetch loads only their truck's offer and job.
    channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "job_offers" },
      () => {
        void refetch();
      },
    );

    channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "requests" },
      () => {
        void refetch();
      },
    );

    channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "payments" },
      () => {
        void refetch();
      },
    );

    channel.subscribe((status) => {
      if (
        status === "SUBSCRIBED" ||
        status === "CHANNEL_ERROR" ||
        status === "TIMED_OUT"
      ) {
        void refetch();
      }
    });

    function onVisibilityChange() {
      if (document.visibilityState === "visible") void refetch();
    }

    function onOnline() {
      void refetch();
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("online", onOnline);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("online", onOnline);
      void supabase.removeChannel(channel);
    };
  }, [driverId, truckId, refetch]);

  // Countdown ticking for offers and the deposit window.
  const countdownEnd = offer
    ? Date.parse(offer.expiresAt)
    : job?.status === "awaiting_deposit" && job.depositDueAt
      ? Date.parse(job.depositDueAt)
      : null;
  const countdownKey = offer
    ? `offer:${offer.id}`
    : job?.status === "awaiting_deposit" && job.depositDueAt
      ? `deposit:${job.id}:${job.depositDueAt}`
      : null;

  useEffect(() => {
    if (!countdownKey) return;
    const initial = setTimeout(() => setNowMs(Date.now()), 0);
    const timer = setInterval(() => setNowMs(Date.now()), 250);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [countdownKey]);

  const remainingMs =
    countdownEnd !== null && nowMs !== null
      ? Math.max(0, countdownEnd - nowMs)
      : null;

  // Treat expired offers and deposit windows as expired even before cron runs.
  useEffect(() => {
    if (!countdownKey || remainingMs === null || remainingMs > 0) return;
    if (syncedExpiryRef.current === countdownKey) return;
    syncedExpiryRef.current = countdownKey;
    void refetch();
  }, [countdownKey, remainingMs, refetch]);

  // Alert on a newly arrived offer (sound + vibration where allowed).
  useEffect(() => {
    if (!offerId) {
      alertedOfferRef.current = null;
      return;
    }
    if (alertedOfferRef.current === offerId) return;
    alertedOfferRef.current = offerId;
    playNewOfferAlert();
  }, [offerId]);

  function applyResult(result: Awaited<ReturnType<typeof acceptOffer>>) {
    if (result.ok) {
      onStateChange(result.state);
      setError(null);
      setRejecting(false);
      setReason("");
      return true;
    }
    setError(result.error);
    if (result.state) onStateChange(result.state);
    return false;
  }

  async function handleAccept() {
    if (!offer || busy) return;
    setBusy(true);
    setError(null);
    try {
      applyResult(await acceptOffer(offer.id));
    } finally {
      setBusy(false);
    }
  }

  async function handleReject() {
    if (!offer || busy) return;
    if (reason.trim().length < 3) {
      setError("Give a short reason for rejecting this request.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      applyResult(await rejectOffer(offer.id, reason));
    } finally {
      setBusy(false);
    }
  }

  async function handleAdvance(status: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      applyResult(await advanceJobStatus(status));
    } finally {
      setBusy(false);
    }
  }

  if (offer) {
    return (
      <section className={styles.panel} aria-label="New tow offer">
        <div className={styles.header}>
          <div className={styles.intro}>
            <p className={styles.eyebrow}>
              <HugeiconsIcon
                icon={BellRingIcon}
                size={16}
                strokeWidth={2}
                aria-hidden="true"
              />
              New tow request
            </p>
            <h2>Respond within 2 minutes</h2>
          </div>
          <Badge status="searching" />
        </div>

        <div className={styles.countdown} role="timer" aria-live="off">
          <HugeiconsIcon icon={Clock01Icon} size={20} strokeWidth={2} aria-hidden="true" />
          <span>{formatCountdown(remainingMs)}</span>
          <span className={styles.countdownLabel}>remaining</span>
        </div>

        <TripSummary offer={offer.request} />

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}

        {rejecting ? (
          <div className={styles.rejectBox}>
            <label htmlFor="reject-reason" className={styles.rejectLabel}>
              Reason for rejecting <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="reject-reason"
              className={styles.rejectTextarea}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={500}
              rows={3}
              placeholder="For example: Already on another job or too far away"
              required
            />
            <div className={styles.actionStack}>
              <Button
                type="button"
                variant="danger"
                fullWidth
                loading={busy}
                loadingText="Sending rejection"
                onClick={() => void handleReject()}
              >
                Confirm rejection
              </Button>
              <Button
                type="button"
                variant="secondary"
                fullWidth
                disabled={busy}
                onClick={() => {
                  setRejecting(false);
                  setError(null);
                }}
              >
                Back to offer
              </Button>
            </div>
          </div>
        ) : (
          <div className={styles.actionStack}>
            <Button
              type="button"
              fullWidth
              leadingIcon={CheckmarkCircle02Icon}
              loading={busy}
              loadingText="Accepting"
              onClick={() => void handleAccept()}
            >
              Accept job
            </Button>
            <Button
              type="button"
              variant="danger"
              fullWidth
              leadingIcon={Cancel01Icon}
              disabled={busy}
              onClick={() => {
                setRejecting(true);
                setError(null);
              }}
            >
              Reject offer
            </Button>
          </div>
        )}
      </section>
    );
  }

  if (!job) return null;

  const badgeStatus =
    BADGE_FOR_STATUS[job.status as keyof typeof BADGE_FOR_STATUS] ?? "accepted";
  const nextStep = NEXT_STEP[job.status];
  const showCustomer =
    job.customer !== null && job.status !== "awaiting_deposit";
  const showTracking =
    job.status !== "awaiting_deposit" && job.status !== "delivered";

  return (
    <section className={styles.panel} aria-label="Active job">
      <div className={styles.header}>
        <div className={styles.intro}>
          <p className={styles.eyebrow}>Assigned job</p>
          <h2>
            {job.status === "awaiting_deposit"
              ? "Waiting for deposit"
              : job.status === "delivered"
                ? "Job delivered"
                : job.status.replaceAll("_", " ")}
          </h2>
        </div>
        <Badge status={badgeStatus} />
      </div>

      {job.status === "awaiting_deposit" ? (
        <>
          <div className={styles.countdown} role="timer" aria-live="off">
            <HugeiconsIcon icon={Clock01Icon} size={20} strokeWidth={2} aria-hidden="true" />
            <span>{formatCountdown(remainingMs)}</span>
            <span className={styles.countdownLabel}>for deposit</span>
          </div>
          <p className={styles.notice} role="status">
            The customer has 5 minutes to pay the {kes(job.depositAmount)} deposit
            via M-Pesa in their app. Do not start the trip yet — the trip begins
            once the deposit is confirmed. See{" "}
            <Link href="/driver/payments" className={styles.inlineLink}>
              Payments
            </Link>{" "}
            for status.
          </p>
        </>
      ) : null}

      {showCustomer && job.customer ? (
        <div className={styles.contact}>
          <p className={styles.contactLabel}>Customer</p>
          <p className={styles.contactName}>{job.customer.fullName}</p>
          <a href={`tel:${job.customer.phone}`} className={styles.callLink}>
            <HugeiconsIcon
              icon={PhoneCallIcon}
              size={18}
              strokeWidth={2}
              aria-hidden="true"
            />
            <span>{job.customer.phone}</span>
          </a>
          <p className={styles.contactHint}>Tap the number to call</p>
        </div>
      ) : null}

      {job.status !== "awaiting_deposit" ? (
        <StatusTimeline currentStatus={job.status} />
      ) : null}

      <TripSummary offer={job} customerLocation={job.customerLocation} />

      {showTracking ? (
        <div className={styles.liveNote}>
          <p className={styles.hint}>
            Keep this page open to share your location about every 10 seconds
            during the job. Live tracking works only while the app is open.
          </p>
        </div>
      ) : null}

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      {nextStep ? (
        <Button
          type="button"
          fullWidth
          leadingIcon={TruckDeliveryIcon}
          loading={busy}
          loadingText="Updating status"
          onClick={() => void handleAdvance(nextStep.status)}
        >
          {nextStep.label}
        </Button>
      ) : job.status === "delivered" ? (
        <>
          <p className={styles.notice} role="status">
            Balance due from customer:{" "}
            {kes(job.totalAmount - job.depositAmount)}. The customer pays the
            balance via M-Pesa in their app.
          </p>
          <Link href="/driver/payments" className={styles.paymentsLink}>
            View job payments
          </Link>
        </>
      ) : null}
    </section>
  );
}
