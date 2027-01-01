"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Add01Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Logout01Icon,
  PhoneCallIcon,
  ReceiptTextIcon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons";
import {
  calculateQuote,
  cancelOpenRequest,
  chooseAnotherTruck,
  createRequestAndOffer,
  dismissCompletedRequest,
  expireStaleOffer,
  getCustomerState,
} from "@/app/customer/actions";
import { signOut } from "@/app/auth/actions";
import { Badge, type BadgeStatus } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { PageContainer } from "@/components/PageContainer";
import {
  formatClockTime,
  formatCountdown,
  formatRelativeTime,
  kes,
} from "@/components/jobs/format";
import { StatusTimeline } from "@/components/jobs/StatusTimeline";
import {
  CUSTOMER_TRACKING_LOCATION_INTERVAL_MS,
  useLiveLocation,
} from "@/lib/location/useLiveLocation";
import { useCoalescedTrigger } from "@/lib/realtime/useCoalescedTrigger";
import { createClient } from "@/lib/supabase/client";
import type {
  CustomerState,
  LatLng,
  NearbyTruck,
  PlacePin,
  Quote,
} from "@/lib/customer/types";
import { pinLabel } from "@/lib/customer/validation";
import { TRUCK_TYPE_LABELS } from "@/lib/driver/trucks";
import {
  NON_REFUNDABLE_DEPOSIT_NOTE,
  hasPendingPayment,
  type PaymentSummary,
} from "@/lib/payments/types";
import { MpesaPaymentStep } from "@/components/payments/MpesaPaymentStep";
import { DetailsStep, type TowDetails } from "./DetailsStep";
import { LazyTripMap } from "./LazyTripMap";
import { LocationsStep } from "./LocationsStep";
import { QuoteStep } from "./QuoteStep";
import { TrucksStep } from "./TrucksStep";
import type { MapField } from "./TripMap";
import { usePlannedRoutes } from "@/lib/tracking/usePlannedRoutes";
import {
  toTravelRoute,
  useRequestLocations,
} from "@/lib/tracking/useRequestLocations";
import { currentLegForStatus } from "@/lib/tracking/types";
import styles from "./CustomerFlow.module.css";

type FlowStep = "details" | "locations" | "quote" | "trucks";
type View =
  | FlowStep
  | "waiting"
  | "deposit"
  | "active"
  | "delivered"
  | "completed"
  | "cancelled"
  | "other";

type CustomerFlowProps = {
  customerId: string;
  name?: string;
  email?: string;
  initialPhone?: string;
  initialState: CustomerState;
};

const EMPTY_STATE: CustomerState = {
  request: null,
  offers: [],
  activeOffer: null,
  latestInactiveOffer: null,
  assignedTruck: null,
  payments: [],
  refundDue: false,
  refundMessage: null,
};

const INITIAL_DETAILS: TowDetails = {
  vehicleReg: "",
  vehicleModel: "",
  problem: "",
  type: "flatbed",
};

const TRACKED_MAP_STATUSES = [
  "awaiting_deposit",
  "accepted",
  "on_the_way",
  "arrived",
  "towing",
  "delivered",
];

const ACTIVE_HEADINGS: Record<string, string> = {
  accepted: "Deposit paid — driver preparing",
  on_the_way: "Driver is on the way",
  arrived: "Driver has arrived at pickup",
  towing: "Your vehicle is being towed",
};

const ACTIVE_BADGES: Record<string, BadgeStatus> = {
  accepted: "accepted",
  on_the_way: "on-the-way",
  arrived: "arrived",
  towing: "towing",
};

function toNearbyTruck(value: unknown): NearbyTruck | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as {
    truck_id?: unknown;
    plate?: unknown;
    driver_name?: unknown;
    distance_km?: unknown;
  };
  const distanceKm = Number(row.distance_km);
  if (
    typeof row.truck_id !== "string" ||
    typeof row.plate !== "string" ||
    typeof row.driver_name !== "string" ||
    !Number.isFinite(distanceKm)
  ) {
    return null;
  }
  return {
    truckId: row.truck_id,
    plate: row.plate,
    driverName: row.driver_name,
    distanceKm,
  };
}

export function CustomerFlow({
  customerId,
  name,
  email,
  initialPhone,
  initialState,
}: CustomerFlowProps) {
  const [state, setState] = useState<CustomerState>(initialState);
  const [step, setStep] = useState<FlowStep>("details");
  const [dismissedRequestId, setDismissedRequestId] = useState<string | null>(
    null,
  );
  const [depositPaymentPending, setDepositPaymentPending] = useState(false);
  const [details, setDetails] = useState<TowDetails>(INITIAL_DETAILS);
  const [pickup, setPickup] = useState<PlacePin | null>(null);
  const [dropoff, setDropoff] = useState<PlacePin | null>(null);
  const [activeField, setActiveField] = useState<MapField>("pickup");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [nearby, setNearby] = useState<NearbyTruck[]>([]);
  const [trucksLoading, setTrucksLoading] = useState(false);
  const [trucksError, setTrucksError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justCancelled, setJustCancelled] = useState(false);
  const [startingAnother, setStartingAnother] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const expiredSyncRef = useRef<string | null>(null);

  const originLat = state.request?.pickup.lat ?? pickup?.lat;
  const originLng = state.request?.pickup.lng ?? pickup?.lng;
  const truckType = state.request?.truckType ?? details.type;

  const mergePayments = useCallback(
    (previous: PaymentSummary[], incoming: PaymentSummary[]) => {
      // Never drop a known pending payment to an empty list from a failed read:
      // keeping it mounted keeps status polling alive.
      if (
        incoming.length === 0 &&
        previous.some((item) => item.status === "pending")
      ) {
        return previous;
      }
      return incoming.map((item) => {
        if (item.failureReason) return item;
        const prevReason = previous.find((p) => p.id === item.id)?.failureReason;
        return prevReason ? { ...item, failureReason: prevReason } : item;
      });
    },
    [],
  );

  const applyServerState = useCallback(
    (next: CustomerState) => {
      setState((prev) => {
        // An active/open request never legitimately becomes `null` in
        // loadCustomerState (cancelled/released requests are still returned with
        // their new status), so `request: null` here means a failed read.
        if (prev.request && !next.request) return prev;
        return {
          ...next,
          payments: mergePayments(prev.payments, next.payments),
        };
      });
    },
    [mergePayments],
  );

  // Single-flight + short trailing debounce: a burst of Realtime events must
  // never stack overlapping server-action POSTs that exhaust browser sockets.
  const refetch = useCoalescedTrigger(async () => {
    const result = await getCustomerState();
    if (result.ok) applyServerState(result.state);
  });

  const handlePaymentStateChange = useCallback(
    (next: CustomerState) => {
      applyServerState(next);
    },
    [applyServerState],
  );

  // Realtime delivery on requests, offers, assigned truck location and
  // payments, with a refetch on reconnect and tab visibility. No column
  // filters: these tables use primary-key replica identity, so Realtime
  // rejects non-PK filters. RLS scopes events to this customer.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel(`customer-flow-${customerId}`);

    for (const table of ["requests", "job_offers", "payments", "trucks"]) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        () => {
          void refetch();
        },
      );
    }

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
  }, [customerId, refetch]);

  const activeOffer = state.activeOffer;
  const activeOfferId = activeOffer?.id;
  const depositDueAt = state.request?.depositDueAt ?? null;
  const isAwaitingDeposit = state.request?.status === "awaiting_deposit";
  const countdownKey = activeOfferId
    ? `offer:${activeOfferId}`
    : isAwaitingDeposit && depositDueAt
      ? `deposit:${state.request?.id}:${depositDueAt}`
      : null;
  const countdownEndMs = activeOffer
    ? Date.parse(activeOffer.expiresAt)
    : depositDueAt
      ? Date.parse(depositDueAt)
      : 0;
  const isActiveTrackingView = [
    "accepted",
    "on_the_way",
    "arrived",
    "towing",
  ].includes(state.request?.status ?? "");

  useEffect(() => {
    if (!countdownKey && !isActiveTrackingView) return;
    const initial = setTimeout(() => setNowMs(Date.now()), 0);
    const timer = setInterval(() => setNowMs(Date.now()), 250);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [countdownKey, isActiveTrackingView]);

  const remainingMs =
    countdownKey && nowMs !== null
      ? Math.max(0, countdownEndMs - nowMs)
      : null;

  // Treat expired offers and deposit windows as expired even before cron runs.
  useEffect(() => {
    if (!countdownKey || remainingMs === null || remainingMs > 0) return;
    if (expiredSyncRef.current === countdownKey) return;
    expiredSyncRef.current = countdownKey;
    void (async () => {
      const result = await expireStaleOffer();
      if (result.ok) applyServerState(result.state);
    })();
  }, [countdownKey, remainingMs, applyServerState]);

  const loadNearby = useCallback(async () => {
    if (originLat === undefined || originLng === undefined) return;

    setTrucksLoading(true);
    setTrucksError(null);

    try {
      const supabase = createClient();
      const { data, error: rpcError } = await supabase.rpc("nearby_trucks", {
        p_lat: originLat,
        p_lng: originLng,
        p_type: truckType,
      });

      if (rpcError || !Array.isArray(data)) {
        setTrucksError(
          "We could not load nearby trucks right now. Please try again.",
        );
        setNearby([]);
      } else {
        const list = data
          .map(toNearbyTruck)
          .filter((item): item is NearbyTruck => item !== null)
          .sort((a, b) => a.distanceKm - b.distanceKm);
        setNearby(list);
      }
    } catch {
      setTrucksError(
        "We could not load nearby trucks right now. Please try again.",
      );
      setNearby([]);
    } finally {
      setTrucksLoading(false);
    }
  }, [originLat, originLng, truckType]);

  const dismissedCurrent =
    state.request !== null && dismissedRequestId === state.request.id;
  const isCreatingFresh = dismissedCurrent || !state.request;

  const view: View = (() => {
    if (justCancelled) return "cancelled";
    if (isCreatingFresh || !state.request) return step;
    switch (state.request.status) {
      case "cancelled":
        return "cancelled";
      case "searching":
        return activeOffer ? "waiting" : "trucks";
      case "awaiting_deposit":
        return "deposit";
      case "accepted":
      case "on_the_way":
      case "arrived":
      case "towing":
        return "active";
      case "delivered":
        return "delivered";
      case "completed":
        return "completed";
      default:
        return "other";
    }
  })();

  // Share the customer's location only during accepted / on_the_way jobs.
  const shouldShareLocation =
    state.request?.status === "accepted" ||
    state.request?.status === "on_the_way";
  const { message: locationMessage } = useLiveLocation({
    enabled: shouldShareLocation,
    intervalMs: CUSTOMER_TRACKING_LOCATION_INTERVAL_MS,
  });

  useEffect(() => {
    if (view !== "trucks") return;
    const timer = setTimeout(() => {
      void loadNearby();
    }, 0);
    return () => clearTimeout(timer);
  }, [view, loadNearby]);

  function handlePinChange(field: MapField, point: LatLng, label?: string) {
    const nextPin: PlacePin = {
      lat: point.lat,
      lng: point.lng,
      label:
        label ??
        pinLabel(
          point,
          field === "pickup" ? "Pinned pickup" : "Pinned drop-off",
        ),
    };
    if (field === "pickup") {
      setPickup(nextPin);
    } else {
      setDropoff(nextPin);
    }
    setQuote(null);
  }

  async function handleGetQuote() {
    if (!pickup || !dropoff) return;
    setBusy(true);
    setError(null);

    const result = await calculateQuote({
      pickup,
      dropoff,
      type: details.type,
    });

    if (result.ok) {
      setQuote(result.quote);
      setStep("quote");
    } else {
      setError(result.error);
    }
    setBusy(false);
  }

  async function handleChoose(truckId: string) {
    setBusy(true);
    setError(null);
    setTrucksError(null);

    const result =
      state.request && state.request.status === "searching" && !isCreatingFresh
        ? await chooseAnotherTruck({ truckId })
        : await createRequestAndOffer({
          ...details,
          type: details.type,
          pickup,
          dropoff,
          truckId,
        });

    if (result.ok) {
      setState(result.state);
    } else {
      setError(result.error);
    }
    setBusy(false);
  }

  async function handleCancel() {
    setBusy(true);
    setError(null);

    const result = await cancelOpenRequest();
    if (result.ok) {
      setState(result.state);
      setJustCancelled(true);
    } else {
      setError(result.error);
    }
    setBusy(false);
  }

  function resetLocalFlow(dismissedId: string | null) {
    if (dismissedId) setDismissedRequestId(dismissedId);
    setJustCancelled(false);
    setState({ ...EMPTY_STATE });
    setStep("details");
    setDetails(INITIAL_DETAILS);
    setPickup(null);
    setDropoff(null);
    setActiveField("pickup");
    setQuote(null);
    setNearby([]);
    setTrucksError(null);
    setError(null);
    setDepositPaymentPending(false);
  }

  function handleStartNew() {
    resetLocalFlow(state.request?.id ?? null);
  }

  async function handleRequestAnotherTow() {
    if (
      !state.request ||
      state.request.status !== "completed" ||
      startingAnother
    ) {
      return;
    }

    const completedRequestId = state.request.id;
    setStartingAnother(true);
    setError(null);

    try {
      const result = await dismissCompletedRequest({
        requestId: completedRequestId,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      // Server dismissed the job in an HTTP-only cookie so page loads and every
      // refetch omit it; dismissLocal + reset puts /customer on Step 1 now.
      resetLocalFlow(completedRequestId);
    } catch {
      setError("We could not start a new tow right now. Please try again.");
    } finally {
      setStartingAnother(false);
    }
  }

  const accountLabel = name && email ? `${name} (${email})` : (email ?? name);
  const stepNumber =
    view === "details"
      ? 1
      : view === "locations"
        ? 2
        : view === "quote"
          ? 3
          : view === "trucks"
            ? 4
            : null;

  const request = state.request;
  const requestStatus = request?.status ?? "";
  const showRouteMap =
    request !== null &&
    !isCreatingFresh &&
    TRACKED_MAP_STATUSES.includes(requestStatus);
  const trackedRequestId = showRouteMap && request ? request.id : null;
  const truckPoint =
    state.assignedTruck?.lat != null && state.assignedTruck?.lng != null
      ? { lat: state.assignedTruck.lat, lng: state.assignedTruck.lng }
      : null;
  const planned = usePlannedRoutes({
    requestId: trackedRequestId,
    pickup: showRouteMap ? (request?.pickup ?? null) : null,
    dropoff: showRouteMap ? (request?.dropoff ?? null) : null,
    truck: truckPoint,
  });
  const { points: locationPoints } = useRequestLocations(trackedRequestId);
  const travelled = toTravelRoute(locationPoints);
  const currentLeg = currentLegForStatus(requestStatus);
  const acceptedOffer = state.offers.find(
    (offer) => offer.status === "accepted",
  );

  return (
    <main className={styles.page}>
      <PageContainer>
        <div className={styles.content}>
          <header className={styles.header}>
            <div className={styles.headerText}>
              <p className={styles.eyebrow}>Customer</p>
              <h1>{name ? `Hello, ${name}` : "Customer dashboard"}</h1>
              <p className={styles.lead}>
                Request a tow, see your quote and choose a nearby driver.
              </p>
            </div>
            <form action={signOut}>
              <Button
                type="submit"
                variant="secondary"
                leadingIcon={Logout01Icon}
              >
                Sign out
              </Button>
            </form>
          </header>

          {stepNumber ? (
            <p className={styles.stepCounter}>Step {stepNumber} of 4</p>
          ) : null}

          <Card className={styles.card}>
            {view === "details" ? (
              <DetailsStep
                details={details}
                onChange={setDetails}
                onContinue={() => setStep("locations")}
              />
            ) : null}

            {view === "locations" ? (
              <LocationsStep
                pickup={pickup}
                dropoff={dropoff}
                activeField={activeField}
                onFieldChange={setActiveField}
                onPinChange={handlePinChange}
                onBack={() => setStep("details")}
                onGetQuote={() => void handleGetQuote()}
                busy={busy}
                error={error}
              />
            ) : null}

            {view === "quote" && quote && pickup && dropoff ? (
              <QuoteStep
                quote={quote}
                pickup={pickup}
                dropoff={dropoff}
                truckType={details.type}
                onBack={() => setStep("locations")}
                onContinue={() => setStep("trucks")}
              />
            ) : null}

            {view === "trucks" && state.request ? (
              <TrucksStep
                trucks={nearby}
                excludedTruckIds={state.offers.map((offer) => offer.truckId)}
                loading={trucksLoading}
                error={trucksError ?? error}
                distanceKm={state.request.distanceKm}
                total={state.request.totalAmount}
                deposit={state.request.depositAmount}
                balance={state.request.totalAmount - state.request.depositAmount}
                inactiveOffer={state.latestInactiveOffer}
                busy={busy}
                onRefresh={() => void loadNearby()}
                onChoose={(truckId) => void handleChoose(truckId)}
                onCancel={() => void handleCancel()}
              />
            ) : null}

            {view === "trucks" && !state.request ? (
              <TrucksStep
                trucks={nearby}
                excludedTruckIds={[]}
                loading={trucksLoading}
                error={trucksError ?? error}
                distanceKm={quote?.distanceKm ?? 0}
                total={quote?.total ?? 0}
                deposit={quote?.deposit ?? 0}
                balance={quote?.balance ?? 0}
                inactiveOffer={null}
                busy={busy}
                onRefresh={() => void loadNearby()}
                onChoose={(truckId) => void handleChoose(truckId)}
                onBack={() => setStep("quote")}
              />
            ) : null}

            {view === "waiting" && state.request && activeOffer ? (
              <div className={styles.step}>
                <div className={styles.intro}>
                  <h2>Waiting for the driver</h2>
                  <p>
                    We sent your request to {activeOffer.driverName} (
                    {activeOffer.plate}). They have 2 minutes to respond.
                  </p>
                </div>

                <Badge status="searching" />

                <div className={styles.countdown} role="timer" aria-live="off">
                  <HugeiconsIcon
                    icon={Clock01Icon}
                    size={20}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span>{formatCountdown(remainingMs)}</span>
                  <span className={styles.countdownLabel}>remaining</span>
                </div>

                <dl className={styles.quoteList}>
                  <div className={styles.quoteRow}>
                    <dt>Vehicle</dt>
                    <dd>
                      {state.request.vehicleReg} · {state.request.vehicleModel}
                    </dd>
                  </div>
                  <div className={styles.quoteRow}>
                    <dt>Truck type</dt>
                    <dd>{TRUCK_TYPE_LABELS[state.request.truckType]}</dd>
                  </div>
                  <div className={styles.quoteRow}>
                    <dt>Road distance</dt>
                    <dd>{state.request.distanceKm.toFixed(2)} km</dd>
                  </div>
                  <div className={styles.quoteRow}>
                    <dt>Total</dt>
                    <dd>{kes(state.request.totalAmount)}</dd>
                  </div>
                  <div className={styles.quoteRow}>
                    <dt>30% deposit</dt>
                    <dd>{kes(state.request.depositAmount)}</dd>
                  </div>
                </dl>

                <p className={styles.pinReadout}>
                  <strong>Pickup:</strong> {state.request.pickup.label}
                  <br />
                  <strong>Drop-off:</strong> {state.request.dropoff.label}
                </p>

                {error ? (
                  <p className={styles.error} role="alert">
                    {error}
                  </p>
                ) : null}

                <Button
                  type="button"
                  variant="danger"
                  fullWidth
                  leadingIcon={Cancel01Icon}
                  loading={busy}
                  loadingText="Cancelling"
                  onClick={() => void handleCancel()}
                >
                  Cancel request
                </Button>
              </div>
            ) : null}

            {view === "deposit" && state.request ? (
              <div className={styles.step}>
                <div className={styles.intro}>
                  <h2>Driver accepted — pay the deposit</h2>
                  <p>
                    {state.assignedTruck
                      ? `${state.assignedTruck.driverName} (${state.assignedTruck.plate}) accepted your request.`
                      : acceptedOffer
                        ? `${acceptedOffer.driverName} (${acceptedOffer.plate}) accepted your request.`
                        : "A driver accepted your request."}
                  </p>
                </div>
                <Badge status="awaiting-deposit" />

                <div className={styles.countdown} role="timer" aria-live="off">
                  <HugeiconsIcon
                    icon={Clock01Icon}
                    size={20}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span>{formatCountdown(remainingMs)}</span>
                  <span className={styles.countdownLabel}>
                    {depositPaymentPending ||
                    hasPendingPayment(
                      state.payments,
                      "deposit",
                      state.request.id,
                    )
                      ? "payment in progress"
                      : "to pay deposit"}
                  </span>
                </div>

                {state.assignedTruck ? (
                  <div className={styles.driverContact}>
                    <p className={styles.contactLabel}>Your driver</p>
                    <p className={styles.contactName}>
                      {state.assignedTruck.driverName} · {state.assignedTruck.plate}
                    </p>
                    <a
                      href={`tel:${state.assignedTruck.driverPhone}`}
                      className={styles.callLink}
                    >
                      <HugeiconsIcon
                        icon={PhoneCallIcon}
                        size={18}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      <span>{state.assignedTruck.driverPhone}</span>
                    </a>
                    <p className={styles.hint}>Tap the number to call</p>
                  </div>
                ) : null}

                <MpesaPaymentStep
                  requestId={state.request.id}
                  kind="deposit"
                  amount={state.request.depositAmount}
                  defaultPhone={initialPhone || "+254"}
                  payments={state.payments}
                  notice={NON_REFUNDABLE_DEPOSIT_NOTE}
                  onStateChange={handlePaymentStateChange}
                  onPendingChange={setDepositPaymentPending}
                />

                <dl className={styles.quoteList}>
                  <div className={styles.quoteRow}>
                    <dt>Road distance</dt>
                    <dd>{state.request.distanceKm.toFixed(2)} km</dd>
                  </div>
                  <div className={styles.quoteRow}>
                    <dt>Total</dt>
                    <dd>{kes(state.request.totalAmount)}</dd>
                  </div>
                  <div className={styles.quoteRow}>
                    <dt>30% deposit</dt>
                    <dd>{kes(state.request.depositAmount)}</dd>
                  </div>
                  <div className={styles.quoteRow}>
                    <dt>Balance after deposit</dt>
                    <dd>
                      {kes(state.request.totalAmount - state.request.depositAmount)}
                    </dd>
                  </div>
                </dl>

                <LazyTripMap
                  pickup={state.request.pickup}
                  dropoff={state.request.dropoff}
                  plannedToPickup={planned.truckToPickup}
                  plannedToDropoff={planned.pickupToDropoff}
                  travelled={travelled}
                  currentLeg={currentLeg}
                  activeField="pickup"
                  onMapClick={() => undefined}
                  onMarkerDrag={() => undefined}
                  readOnly
                  showLegend
                  truckLocation={truckPoint}
                />

                {error ? (
                  <p className={styles.error} role="alert">
                    {error}
                  </p>
                ) : null}

                <Button
                  type="button"
                  variant="danger"
                  fullWidth
                  leadingIcon={Cancel01Icon}
                  loading={busy}
                  loadingText="Cancelling"
                  disabled={
                    depositPaymentPending ||
                    hasPendingPayment(
                      state.payments,
                      "deposit",
                      state.request.id,
                    )
                  }
                  onClick={() => void handleCancel()}
                >
                  Cancel request
                </Button>
                {depositPaymentPending ||
                hasPendingPayment(
                  state.payments,
                  "deposit",
                  state.request.id,
                ) ? (
                  <p className={styles.hintNote} role="note">
                    Your truck is held while this payment is in progress. Cancel
                    is unavailable until M-Pesa confirms or declines it.
                  </p>
                ) : (
                  <p className={styles.hint}>
                    If the deposit is not paid within 5 minutes, the truck is
                    released so you can choose another one. A pending payment
                    keeps the truck held.
                  </p>
                )}
              </div>
            ) : null}

            {view === "active" && state.request ? (
              <div className={styles.step}>
                <div className={styles.intro}>
                  <h2>{ACTIVE_HEADINGS[state.request.status] ?? "Your tow"}</h2>
                  <p>
                    {state.assignedTruck
                      ? `${state.assignedTruck.driverName} in ${state.assignedTruck.plate} is handling your tow.`
                      : "Your assigned driver is handling your tow."}
                  </p>
                </div>
                <Badge status={ACTIVE_BADGES[state.request.status] ?? "accepted"} />

                {state.assignedTruck ? (
                  <div className={styles.driverContact}>
                    <p className={styles.contactLabel}>Your driver</p>
                    <p className={styles.contactName}>
                      {state.assignedTruck.driverName} · {state.assignedTruck.plate}
                    </p>
                    <a
                      href={`tel:${state.assignedTruck.driverPhone}`}
                      className={styles.callLink}
                    >
                      <HugeiconsIcon
                        icon={PhoneCallIcon}
                        size={18}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      <span>{state.assignedTruck.driverPhone}</span>
                    </a>
                    <p className={styles.hint}>Tap the number to call</p>
                  </div>
                ) : null}

                <StatusTimeline currentStatus={state.request.status} />

                <div className={styles.trackingMeta}>
                  <p>
                    <strong>Truck location last updated:</strong>{" "}
                    {formatClockTime(state.assignedTruck?.locationAt ?? null)} (
                    {formatRelativeTime(
                      state.assignedTruck?.locationAt ?? null,
                      nowMs,
                    )}
                    )
                  </p>
                  {locationMessage ? (
                    <p className={styles.error} role="alert">
                      {locationMessage}
                    </p>
                  ) : null}
                  <p className={styles.hint}>
                    Keep this page open. Live location updates only while the app
                    is open.
                  </p>
                </div>

                <LazyTripMap
                  pickup={state.request.pickup}
                  dropoff={state.request.dropoff}
                  plannedToPickup={planned.truckToPickup}
                  plannedToDropoff={planned.pickupToDropoff}
                  travelled={travelled}
                  currentLeg={currentLeg}
                  activeField="pickup"
                  onMapClick={() => undefined}
                  onMarkerDrag={() => undefined}
                  readOnly
                  showLegend
                  truckLocation={truckPoint}
                />

                <dl className={styles.quoteList}>
                  <div className={styles.quoteRow}>
                    <dt>Road distance</dt>
                    <dd>{state.request.distanceKm.toFixed(2)} km</dd>
                  </div>
                  <div className={styles.quoteRow}>
                    <dt>Total</dt>
                    <dd>{kes(state.request.totalAmount)}</dd>
                  </div>
                  <div className={styles.quoteRow}>
                    <dt>30% deposit</dt>
                    <dd>{kes(state.request.depositAmount)}</dd>
                  </div>
                </dl>
              </div>
            ) : null}

            {view === "delivered" && state.request ? (
              <div className={styles.step}>
                <div className={styles.intro}>
                  <h2>Your vehicle has been delivered</h2>
                  <p>
                    {state.assignedTruck
                      ? `${state.assignedTruck.driverName} (${state.assignedTruck.plate}) marked the job delivered.`
                      : "Your tow driver marked the job delivered."}
                  </p>
                </div>
                <Badge status="delivered" />
                <StatusTimeline currentStatus="delivered" />
                <dl className={styles.quoteList}>
                  <div className={styles.quoteRow}>
                    <dt>Total</dt>
                    <dd>{kes(state.request.totalAmount)}</dd>
                  </div>
                  <div className={styles.quoteRow}>
                    <dt>30% deposit</dt>
                    <dd>{kes(state.request.depositAmount)}</dd>
                  </div>
                  <div className={styles.quoteRow}>
                    <dt>Balance due</dt>
                    <dd>
                      {kes(state.request.totalAmount - state.request.depositAmount)}
                    </dd>
                  </div>
                </dl>
                <LazyTripMap
                  pickup={state.request.pickup}
                  dropoff={state.request.dropoff}
                  plannedToPickup={planned.truckToPickup}
                  plannedToDropoff={planned.pickupToDropoff}
                  travelled={travelled}
                  currentLeg={currentLeg}
                  activeField="pickup"
                  onMapClick={() => undefined}
                  onMarkerDrag={() => undefined}
                  readOnly
                  showLegend
                  truckLocation={truckPoint}
                />
                <MpesaPaymentStep
                  requestId={state.request.id}
                  kind="balance"
                  amount={state.request.totalAmount - state.request.depositAmount}
                  defaultPhone={initialPhone || "+254"}
                  payments={state.payments}
                  onStateChange={handlePaymentStateChange}
                />
              </div>
            ) : null}

            {view === "cancelled" ? (
              <div className={styles.step}>
                <div className={styles.intro}>
                  <h2>
                    {state.refundDue ? "Request closed" : "Request cancelled"}
                  </h2>
                  <p>
                    {state.refundDue
                      ? "This request is closed and will not be assigned to a driver."
                      : "Your request and any pending driver offer were cancelled."}
                  </p>
                </div>
                <Badge status="cancelled" />
                {state.refundDue && state.refundMessage ? (
                  <div className={styles.refundBox} role="alert">
                    <h3>Manual refund due</h3>
                    <p>{state.refundMessage}</p>
                  </div>
                ) : null}
                {state.payments.length > 0 ? (
                  <Link
                    href="/customer/payments"
                    className={styles.secondaryLink}
                  >
                    View payment history
                  </Link>
                ) : null}
                <Button
                  type="button"
                  fullWidth
                  leadingIcon={CheckmarkCircle02Icon}
                  onClick={handleStartNew}
                >
                  Request a new tow
                </Button>
              </div>
            ) : null}

            {view === "completed" && state.request ? (
              <div className={styles.step}>
                <div className={styles.intro}>
                  <h2>Tow completed — paid in full</h2>
                  <p>
                    Thank you! Your deposit and balance have been paid. Download
                    or print your receipt anytime.
                  </p>
                </div>
                <Badge status="completed" />
                <dl className={styles.quoteList}>
                  <div className={styles.quoteRow}>
                    <dt>Vehicle</dt>
                    <dd>
                      {state.request.vehicleReg} · {state.request.vehicleModel}
                    </dd>
                  </div>
                  <div className={styles.quoteRow}>
                    <dt>Total paid</dt>
                    <dd>{kes(state.request.totalAmount)}</dd>
                  </div>
                  <div className={styles.quoteRow}>
                    <dt>Deposit paid</dt>
                    <dd>{kes(state.request.depositAmount)}</dd>
                  </div>
                  <div className={styles.quoteRow}>
                    <dt>Balance paid</dt>
                    <dd>
                      {kes(state.request.totalAmount - state.request.depositAmount)}
                    </dd>
                  </div>
                </dl>
                <div className={styles.linkStack}>
                  <div className={styles.receiptActionRow}>
                    <Link
                      href={`/customer/receipts/${state.request.id}`}
                      className={styles.primaryLink}
                    >
                      <HugeiconsIcon
                        icon={ReceiptTextIcon}
                        size={18}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      View &amp; print receipt
                    </Link>
                    <Button
                      type="button"
                      variant="secondary"
                      leadingIcon={Add01Icon}
                      loading={startingAnother}
                      loadingText="Starting new request"
                      onClick={() => void handleRequestAnotherTow()}
                    >
                      Request another tow
                    </Button>
                  </div>
                  <Link
                    href="/customer/payments"
                    className={styles.secondaryLink}
                  >
                    <HugeiconsIcon
                      icon={Wallet01Icon}
                      size={18}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    Payment history
                  </Link>
                </div>
                {error ? (
                  <p className={styles.error} role="alert">
                    {error}
                  </p>
                ) : null}
              </div>
            ) : null}

            {view === "other" && state.request ? (
              <div className={styles.step}>
                <div className={styles.intro}>
                  <h2>Your tow is in progress</h2>
                  <p>Status: {state.request.status.replaceAll("_", " ")}.</p>
                </div>
              </div>
            ) : null}
          </Card>

          {accountLabel ? (
            <p className={styles.account}>
              Signed in as <strong>{accountLabel}</strong>
            </p>
          ) : null}
        </div>
      </PageContainer>
    </main>
  );
}
