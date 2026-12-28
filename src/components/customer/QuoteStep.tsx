"use client";

import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Route01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/Button";
import { TRUCK_TYPE_LABELS } from "@/lib/driver/trucks";
import type { PlacePin, Quote } from "@/lib/customer/types";
import { LazyTripMap } from "./LazyTripMap";
import styles from "./CustomerFlow.module.css";

type QuoteStepProps = {
  quote: Quote;
  pickup: PlacePin;
  dropoff: PlacePin;
  truckType: "flatbed" | "hook";
  onBack: () => void;
  onContinue: () => void;
};

const kes = (amount: number) => `KES ${amount.toLocaleString("en-KE")}`;

export function QuoteStep({
  quote,
  pickup,
  dropoff,
  truckType,
  onBack,
  onContinue,
}: QuoteStepProps) {
  return (
    <div className={styles.step}>
      <div className={styles.intro}>
        <h2>Your quote</h2>
        <p>Road distance and price for a {TRUCK_TYPE_LABELS[truckType]} truck.</p>
      </div>

      <LazyTripMap
        pickup={pickup}
        dropoff={dropoff}
        route={quote.route}
        activeField="pickup"
        onMapClick={() => undefined}
        onMarkerDrag={() => undefined}
        readOnly
      />

      <dl className={styles.quoteList}>
        <div className={styles.quoteRow}>
          <dt>Road distance</dt>
          <dd>{quote.distanceKm.toFixed(2)} km</dd>
        </div>
        <div className={styles.quoteRow}>
          <dt>Total</dt>
          <dd>{kes(quote.total)}</dd>
        </div>
        <div className={styles.quoteRow}>
          <dt>30% deposit</dt>
          <dd>{kes(quote.deposit)}</dd>
        </div>
        <div className={styles.quoteRow}>
          <dt>Balance after tow</dt>
          <dd>{kes(quote.balance)}</dd>
        </div>
      </dl>

      <div className={styles.pinReadout}>
        <p>
          <strong>Pickup:</strong> {pickup.label}
        </p>
        <p>
          <strong>Drop-off:</strong> {dropoff.label}
        </p>
      </div>

      <p className={styles.hintNote}>
        <HugeiconsIcon
          icon={Route01Icon}
          size={16}
          strokeWidth={2}
          aria-hidden="true"
        />
        <span>Prices are calculated on the server from the road route.</span>
      </p>

      <div className={styles.stepActions}>
        <Button
          type="button"
          variant="secondary"
          leadingIcon={ArrowLeft01Icon}
          onClick={onBack}
        >
          Back
        </Button>
        <Button
          type="button"
          trailingIcon={ArrowRight01Icon}
          onClick={onContinue}
        >
          See available trucks
        </Button>
      </div>
    </div>
  );
}
