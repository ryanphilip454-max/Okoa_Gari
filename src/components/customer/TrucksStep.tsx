"use client";

import {
  ArrowLeft01Icon,
  Cancel01Icon,
  RefreshIcon,
  TruckDeliveryIcon,
} from "@hugeicons/core-free-icons";
import { Button } from "@/components/Button";
import { kes } from "@/components/jobs/format";
import type { NearbyTruck, OfferSummary } from "@/lib/customer/types";
import styles from "./CustomerFlow.module.css";

type TrucksStepProps = {
  trucks: NearbyTruck[];
  excludedTruckIds: string[];
  loading: boolean;
  error: string | null;
  distanceKm: number;
  total: number;
  deposit: number;
  balance: number;
  inactiveOffer: OfferSummary | null;
  busy: boolean;
  onRefresh: () => void;
  onChoose: (truckId: string) => void;
  onBack?: () => void;
  onCancel?: () => void;
};

export function TrucksStep({
  trucks,
  excludedTruckIds,
  loading,
  error,
  distanceKm,
  total,
  deposit,
  balance,
  inactiveOffer,
  busy,
  onRefresh,
  onChoose,
  onBack,
  onCancel,
}: TrucksStepProps) {
  const available = trucks.filter(
    (truck) => !excludedTruckIds.includes(truck.truckId),
  );

  let previousOfferMessage: string | null = null;
  if (inactiveOffer?.status === "rejected") {
    previousOfferMessage = inactiveOffer.reason
      ? `${inactiveOffer.driverName} (${inactiveOffer.plate}) declined: “${inactiveOffer.reason}”. Choose another truck below.`
      : `${inactiveOffer.driverName} (${inactiveOffer.plate}) declined your request. Choose another truck below.`;
  } else if (inactiveOffer?.status === "expired") {
    previousOfferMessage = inactiveOffer.reason
      ? `${inactiveOffer.reason} Choose another truck below.`
      : "The previous driver did not respond in time, so the offer expired. Choose another truck below.";
  }

  return (
    <div className={styles.step}>
      <div className={styles.intro}>
        <h2>Available trucks</h2>
        <p>Nearest approved drivers first. Choosing a truck sends a 2-minute offer.</p>
      </div>

      {previousOfferMessage ? (
        <p className={styles.notice} role="status">
          {previousOfferMessage}
        </p>
      ) : null}

      <dl className={styles.quoteList}>
        <div className={styles.quoteRow}>
          <dt>Road distance</dt>
          <dd>{distanceKm.toFixed(2)} km</dd>
        </div>
        <div className={styles.quoteRow}>
          <dt>Total</dt>
          <dd>{kes(total)}</dd>
        </div>
        <div className={styles.quoteRow}>
          <dt>30% deposit</dt>
          <dd>{kes(deposit)}</dd>
        </div>
        <div className={styles.quoteRow}>
          <dt>Balance</dt>
          <dd>{kes(balance)}</dd>
        </div>
      </dl>

      <Button
        type="button"
        variant="secondary"
        leadingIcon={RefreshIcon}
        loading={loading}
        loadingText="Refreshing trucks"
        onClick={onRefresh}
      >
        Refresh trucks
      </Button>

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      {!loading && !error && available.length === 0 ? (
        <div className={styles.emptyState}>
          <p>
            <strong>No trucks available right now.</strong>
          </p>
          <p>
            Nearby drivers may be busy or have not shared a location recently.
            Tap Refresh trucks to check again.
          </p>
        </div>
      ) : null}

      {available.length ? (
        <ul className={styles.truckList}>
          {available.map((truck) => (
            <li key={truck.truckId} className={styles.truckItem}>
              <div className={styles.truckInfo}>
                <p className={styles.truckName}>{truck.driverName}</p>
                <p className={styles.truckMeta}>
                  {truck.plate} · {truck.distanceKm.toFixed(1)} km from pickup
                </p>
              </div>
              <Button
                type="button"
                leadingIcon={TruckDeliveryIcon}
                loading={busy}
                loadingText="Sending offer"
                onClick={() => onChoose(truck.truckId)}
              >
                Choose
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className={styles.stepActions}>
        {onBack ? (
          <Button
            type="button"
            variant="secondary"
            leadingIcon={ArrowLeft01Icon}
            onClick={onBack}
          >
            Back
          </Button>
        ) : null}
        {onCancel ? (
          <Button
            type="button"
            variant="danger"
            leadingIcon={Cancel01Icon}
            loading={busy}
            loadingText="Cancelling"
            onClick={onCancel}
          >
            Cancel request
          </Button>
        ) : null}
      </div>
    </div>
  );
}
