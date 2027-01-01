"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
import { buildSimulationPoints } from "@/lib/tracking/route";
import { currentLegForStatus } from "@/lib/tracking/types";
import { usePlannedRoutes } from "@/lib/tracking/usePlannedRoutes";
import {
  toTravelRoute,
  useRequestLocations,
} from "@/lib/tracking/useRequestLocations";
import styles from "./DriverJobPanel.module.css";

type DriverJobPanelProps = {
  driverId: string;
  truckId: string;
  state: DriverJobState;
  onStateChange: (state: DriverJobState) => void;
  simulationEnabled?: boolean;
  simulating?: boolean;
  onSimulatingChange?: (value: boolean) => void;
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

const TRACKED_MAP_STATUSES = [
  "awaiting_deposit",
  "accepted",
  "on_the_way",
  "arrived",
  "towing",
  "delivered",
];

const SIMULATION_SWITCH_STATUSES = [
  "accepted",
  "on_the_way",
  "arrived",
  "towing",
];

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

type RoutePoint = [number, number];

function TripSummary({
  offer,
  customerLocation = null,
  plannedToPickup = [],
  plannedToDropoff = [],
  travelled = [],
  currentLeg = "none",
  showLegend = false,
  truckLocation = null,
}: {
  offer: DriverOfferRequest | DriverJob;
  customerLocation?: DriverJob["customerLocation"];
  plannedToPickup?: RoutePoint[];
  plannedToDropoff?: RoutePoint[];
  travelled?: RoutePoint[];
  currentLeg?: "to_pickup" | "to_dropoff" | "none";
  showLegend?: boolean;
  truckLocation?: { lat: number; lng: number } | null;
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
        plannedToPickup={plannedToPickup}
        plannedToDropoff={plannedToDropoff}
        travelled={travelled}
        currentLeg={currentLeg}
        activeField="pickup"
        onMapClick={() => undefined}
        onMarkerDrag={() => undefined}
        readOnly
        showLegend={showLegend}
        truckLocation={truckLocation}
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
  simulationEnabled = false,
  simulating = false,
  onSimulatingChange,
}: DriverJobPanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [truckPoint, setTruckPoint] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [finishedLegKey, setFinishedLegKey] = useState("");
  const simCursorRef = useRef<{ key: string; index: number }>({
    key: "",
    index: 0,
  });
  const alertedOfferRef = useRef<string | null>(null);
  const syncedExpiryRef = useRef<string | null>(null);

  const offer = state.offer;
  const job = state.job;
  const offerId = offer?.id ?? null;
  const jobId = job?.id ?? null;

  const requestStatus = job?.status ?? offer?.request.status ?? "";
  const requestId = job?.id ?? offer?.requestId ?? null;
  const pickup = job?.pickup ?? offer?.request.pickup ?? null;
  const dropoff = job?.dropoff ?? offer?.request.dropoff ?? null;
  const currentLeg = currentLegForStatus(requestStatus);
  const trackedRequestId =
    requestId && TRACKED_MAP_STATUSES.includes(requestStatus)
      ? requestId
      : null;

  const planned = usePlannedRoutes({
    requestId: requestId && requestStatus !== "cancelled" ? requestId : null,
    pickup,
    dropoff,
    truck: truckPoint,
  });
  const { points: locationPoints } = useRequestLocations(trackedRequestId);
  const travelled = useMemo(
    () => toTravelRoute(locationPoints),
    [locationPoints],
  );

  const simRoute = useMemo(() => {
    if (currentLeg === "to_pickup") return planned.truckToPickup;
    if (currentLeg === "to_dropoff") return planned.pickupToDropoff;
    return [];
  }, [currentLeg, planned.truckToPickup, planned.pickupToDropoff]);
  const simPoints = useMemo(() => buildSimulationPoints(simRoute), [simRoute]);
  const simLegKey = jobId && currentLeg !== "none" ? `${jobId}:${currentLeg}` : "";
  const legFinished = simLegKey !== "" && finishedLegKey === simLegKey;
  const routeLoading = simLegKey !== "" && simPoints.length < 2;
  const movementLegAvailable =
    simLegKey !== "" && simPoints.length > 1 && !legFinished;

  // Demo simulation: advances the truck along the current planned leg via
  // update_my_location every 2 seconds. Never changes job status. Stops at the
  // end of the leg, on non-movement legs, and when the job ends.
  useEffect(() => {
    if (!simulationEnabled || !simulating) return;

    if (!simLegKey) {
      const stopTimer = setTimeout(() => onSimulatingChange?.(false), 0);
      return () => clearTimeout(stopTimer);
    }

    // Route for this leg is still loading; start once it arrives.
    if (simPoints.length < 2) return;

    let cancelled = false;
    let inFlight = false;
    const supabase = createClient();

    if (simCursorRef.current.key !== simLegKey) {
      simCursorRef.current = { key: simLegKey, index: 0 };
    }

    async function pushPoint(index: number): Promise<void> {
      if (cancelled || inFlight) return;
      const point = simPoints[Math.min(index, simPoints.length - 1)];
      if (!point) return;
      inFlight = true;
      try {
        const { error } = await supabase.rpc("update_my_location", {
          p_lat: point[0],
          p_lng: point[1],
        });
        if (!cancelled && !error) {
          setTruckPoint({ lat: point[0], lng: point[1] });
        }
      } finally {
        inFlight = false;
      }
    }

    if (simCursorRef.current.index >= simPoints.length - 1) {
      void pushPoint(simPoints.length - 1).then(() => {
        if (!cancelled) {
          setFinishedLegKey(simLegKey);
          onSimulatingChange?.(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    void pushPoint(simCursorRef.current.index);

    const timer = setInterval(() => {
      if (cancelled || inFlight) return;
      const nextIndex = simCursorRef.current.index + 1;
      simCursorRef.current = { key: simLegKey, index: nextIndex };
      const isLast = nextIndex >= simPoints.length - 1;
      if (isLast) clearInterval(timer);
      void pushPoint(nextIndex).then(() => {
        if (isLast && !cancelled) {
          setFinishedLegKey(simLegKey);
          onSimulatingChange?.(false);
        }
      });
    }, 2000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [simulationEnabled, simulating, simLegKey, simPoints, onSimulatingChange]);

  // Ensure pausing resumes real GPS if this panel unmounts mid-simulation.
  useEffect(() => {
    if (!simulating) return;
    return () => {
      onSimulatingChange?.(false);
    };
  }, [simulating, onSimulatingChange]);

  // Load the truck's stored location for the map and route anchor.
  useEffect(() => {
    if (!truckId) return;
    let cancelled = false;
    async function loadTruck() {
      const supabase = createClient();
      const { data } = await supabase
        .from("trucks")
        .select("lat, lng")
        .eq("id", truckId)
        .maybeSingle();
      if (
        !cancelled &&
        data &&
        typeof data.lat === "number" &&
        typeof data.lng === "number"
      ) {
        setTruckPoint({ lat: data.lat, lng: data.lng });
      }
    }
    void loadTruck();
    return () => {
      cancelled = true;
    };
  }, [truckId]);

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

    channel.on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "trucks" },
      (payload) => {
        const row = payload.new as {
          id?: unknown;
          lat?: unknown;
          lng?: unknown;
        };
        if (
          row.id === truckId &&
          typeof row.lat === "number" &&
          typeof row.lng === "number"
        ) {
          setTruckPoint({ lat: row.lat, lng: row.lng });
        }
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

        <TripSummary
          offer={offer.request}
          plannedToPickup={planned.truckToPickup}
          plannedToDropoff={planned.pickupToDropoff}
          travelled={travelled}
          currentLeg={currentLeg}
          showLegend
          truckLocation={truckPoint}
        />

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

      <TripSummary
        offer={job}
        customerLocation={job.customerLocation}
        plannedToPickup={planned.truckToPickup}
        plannedToDropoff={planned.pickupToDropoff}
        travelled={travelled}
        currentLeg={currentLeg}
        showLegend
        truckLocation={truckPoint}
      />

      {showTracking ? (
        <div className={styles.liveNote}>
          <p className={styles.hint}>
            {simulating
              ? "Demo simulation is running and real GPS sharing is paused. Keep this page open."
              : "Keep this page open to share your location about every 10 seconds during the job. Live tracking works only while the app is open."}
          </p>
        </div>
      ) : null}

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      {simulationEnabled &&
      SIMULATION_SWITCH_STATUSES.includes(job.status) ? (
        <div className={styles.simulationBox}>
          <Button
            type="button"
            role="switch"
            aria-checked={simulating}
            variant={simulating ? "secondary" : "primary"}
            fullWidth
            disabled={!simulating && !movementLegAvailable}
            onClick={() => onSimulatingChange?.(!simulating)}
          >
            Simulate trip
          </Button>
          <p className={styles.simulationStatus} role="status">
            {simulating && movementLegAvailable
              ? `Simulation is on: moving along the ${
                  currentLeg === "to_dropoff"
                    ? "pickup to drop-off"
                    : "truck to pickup"
                } leg every 2 seconds.`
              : simulating
                ? routeLoading
                  ? "Simulation is on and waiting for the planned route…"
                  : "Stopping simulation for this stop…"
                : legFinished
                  ? "Leg finished. Simulation stopped automatically and job status did not change."
                  : routeLoading
                    ? "Loading the planned leg before simulation can start…"
                    : !simLegKey
                      ? "Simulation is off while parked at pickup. Tap Start towing, then turn Simulate trip on for the drop-off leg."
                      : "Simulation is off."}
          </p>
          <p className={styles.hint}>
            Demo only: moves along the current planned leg and stops at the end
            of the leg or when the job ends. Real GPS updates pause while
            simulation is on, and job status never changes automatically.
          </p>
        </div>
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
