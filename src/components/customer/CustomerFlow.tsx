"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Logout01Icon,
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
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { PageContainer } from "@/components/PageContainer";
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
import { LocationsStep } from "./LocationsStep";
import { QuoteStep } from "./QuoteStep";
import { TrucksStep } from "./TrucksStep";
import type { MapField } from "./TripMap";
import styles from "./CustomerFlow.module.css";

type FlowStep = "details" | "locations" | "quote" | "trucks";
type View = FlowStep | "waiting" | "accepted" | "cancelled" | "other";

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
};

const INITIAL_DETAILS: TowDetails = {
  vehicleReg: "",
  vehicleModel: "",
  problem: "",
  type: "flatbed",
};

const kes = (amount: number) => `KES ${amount.toLocaleString("en-KE")}`;

function formatCountdown(ms: number | null): string {
  if (ms === null) return "…";
  const seconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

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

  const requestId = state.request?.id;
  const originLat = state.request?.pickup.lat ?? pickup?.lat;
  const originLng = state.request?.pickup.lng ?? pickup?.lng;
  const truckType = state.request?.truckType ?? details.type;

  const refetch = useCallback(async () => {
    const result = await getCustomerState();
    if (result.ok) setState(result.state);
  }, []);

  // Realtime updates on requests and job_offers, with a refetch on reconnect.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel(`customer-flow-${customerId}`);

    channel.on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "requests",
        filter: `customer_id=eq.${customerId}`,
      },
      () => {
        void refetch();
      },
    );

    if (requestId) {
      channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "job_offers",
          filter: `request_id=eq.${requestId}`,
        },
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

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [customerId, requestId, refetch]);

  const activeOffer = state.activeOffer;
  const activeOfferId = activeOffer?.id;
  const expiresAtMs = activeOffer ? Date.parse(activeOffer.expiresAt) : 0;

  useEffect(() => {
    if (!activeOfferId) return;
    const timer = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(timer);
  }, [activeOfferId]);

  const remainingMs =
    activeOfferId && nowMs !== null
      ? Math.max(0, expiresAtMs - nowMs)
      : null;

  useEffect(() => {
    if (!activeOfferId || remainingMs === null || remainingMs > 0) return;
    if (expiredSyncRef.current === activeOfferId) return;
    expiredSyncRef.current = activeOfferId;
    void (async () => {
      const result = await expireStaleOffer();
      if (result.ok) setState(result.state);
    })();
  }, [activeOfferId, remainingMs]);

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
    if (state.request.status === "cancelled") return "cancelled";
    if (state.request.status === "searching") {
      return activeOffer ? "waiting" : "trucks";
    }
    if (
      state.request.status === "accepted" ||
      state.request.status === "awaiting_deposit"
    ) {
      return "accepted";
    }
    return "other";
  })();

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

            {view === "accepted" && state.request ? (
              <div className={styles.step}>
                <div className={styles.intro}>
                  <h2>Accepted, payment comes next</h2>
                  <p>
                    {acceptedOffer
                      ? `${acceptedOffer.driverName} (${acceptedOffer.plate}) accepted your request.`
                      : "A driver accepted your request."}
                  </p>
                </div>
                <Badge status="accepted" />
                <p className={styles.notice} role="status">
                  Payment steps will appear here in the next phase.
                </p>
                <dl className={styles.quoteList}>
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

            {view === "other" && state.request ? (
              <div className={styles.step}>
                <div className={styles.intro}>
                  <h2>Your tow is in progress</h2>
                  <p>
                    Status: {state.request.status.replaceAll("_", " ")}. Driver
                    tools and tracking arrive in the next phase.
                  </p>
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
