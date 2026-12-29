"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Logout01Icon,
  PhoneCallIcon,
} from "@hugeicons/core-free-icons";
import {
  calculateQuote,
  cancelOpenRequest,
  chooseAnotherTruck,
  createRequestAndOffer,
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
import { DetailsStep, type TowDetails } from "./DetailsStep";
import { LazyTripMap } from "./LazyTripMap";
import { LocationsStep } from "./LocationsStep";
import { QuoteStep } from "./QuoteStep";
import { TrucksStep } from "./TrucksStep";
import type { MapField } from "./TripMap";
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
  initialState: CustomerState;
};

const EMPTY_STATE: CustomerState = {
  request: null,
  offers: [],
  activeOffer: null,
  latestInactiveOffer: null,
  assignedTruck: null,
};

const INITIAL_DETAILS: TowDetails = {
  vehicleReg: "",
  vehicleModel: "",
  problem: "",
  type: "flatbed",
};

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
  initialState,
}: CustomerFlowProps) {
  const [state, setState] = useState<CustomerState>(initialState);
  const [step, setStep] = useState<FlowStep>("details");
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
  const [nowMs, setNowMs] = useState<number | null>(null);
  const expiredSyncRef = useRef<string | null>(null);

  const originLat = state.request?.pickup.lat ?? pickup?.lat;
  const originLng = state.request?.pickup.lng ?? pickup?.lng;
  const truckType = state.request?.truckType ?? details.type;

  const refetch = useCallback(async () => {
    const result = await getCustomerState();
    if (result.ok) setState(result.state);
  }, []);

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
      if (result.ok) setState(result.state);
    })();
  }, [countdownKey, remainingMs]);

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

  const view: View = (() => {
    if (justCancelled) return "cancelled";
    if (!state.request) return step;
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

    const result = state.request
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

  function handleStartNew() {
    setJustCancelled(false);
    setState(EMPTY_STATE);
    setStep("details");
    setDetails(INITIAL_DETAILS);
    setPickup(null);
    setDropoff(null);
    setActiveField("pickup");
    setQuote(null);
    setNearby([]);
    setTrucksError(null);
    setError(null);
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
                  <span className={styles.countdownLabel}>to pay deposit</span>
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

                <p className={styles.notice} role="status">
                  Paystack M-Pesa deposit payment will appear here in the next
                  phase. Pay the {kes(state.request.depositAmount)} deposit
                  within 5 minutes or the truck is released and you can choose
                  another one.
                </p>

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
                  route={[]}
                  activeField="pickup"
                  onMapClick={() => undefined}
                  onMarkerDrag={() => undefined}
                  readOnly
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
                  onClick={() => void handleCancel()}
                >
                  Cancel request
                </Button>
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
                  route={[]}
                  activeField="pickup"
                  onMapClick={() => undefined}
                  onMarkerDrag={() => undefined}
                  readOnly
                  truckLocation={
                    state.assignedTruck?.lat !== null &&
                    state.assignedTruck?.lng !== null &&
                    state.assignedTruck?.lat !== undefined &&
                    state.assignedTruck?.lng !== undefined
                      ? { lat: state.assignedTruck.lat, lng: state.assignedTruck.lng }
                      : null
                  }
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
                <p className={styles.notice} role="status">
                  Balance due:{" "}
                  {kes(state.request.totalAmount - state.request.depositAmount)}.
                  Paystack balance payment and your receipt arrive in the next
                  phase.
                </p>
              </div>
            ) : null}

            {view === "cancelled" ? (
              <div className={styles.step}>
                <div className={styles.intro}>
                  <h2>Request cancelled</h2>
                  <p>Your request and any pending driver offer were cancelled.</p>
                </div>
                <Badge status="cancelled" />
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
                  <h2>Tow completed</h2>
                  <p>
                    Payment and receipt for this job will appear here in the next
                    phase.
                  </p>
                </div>
                <Badge status="completed" />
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
