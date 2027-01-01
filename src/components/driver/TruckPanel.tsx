"use client";

import { useState } from "react";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { setDriverAvailability } from "@/app/driver/actions";
import { TRUCK_TYPE_LABELS, type TruckSummary } from "@/lib/driver/trucks";
import {
  describeGeoError,
  DRIVER_ACTIVE_LOCATION_INTERVAL_MS,
  DRIVER_IDLE_LOCATION_INTERVAL_MS,
  isPermissionDenied,
  useLiveLocation,
} from "@/lib/location/useLiveLocation";
import { createClient } from "@/lib/supabase/client";
import styles from "./TruckPanel.module.css";

function readPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject({ kind: "unsupported" });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      resolve,
      (error) => reject({ kind: "position", code: error.code }),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 10_000 },
    );
  });
}

export function TruckPanel({
  truck,
  hasActiveJob,
  locationPaused = false,
}: {
  truck: TruckSummary;
  hasActiveJob: boolean;
  locationPaused?: boolean;
}) {
  const [isAvailable, setIsAvailable] = useState(truck.isAvailable);
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const intervalMs = hasActiveJob
    ? DRIVER_ACTIVE_LOCATION_INTERVAL_MS
    : DRIVER_IDLE_LOCATION_INTERVAL_MS;

  const { status: locationStatus, message: locationMessage } = useLiveLocation({
    enabled: isAvailable || hasActiveJob,
    intervalMs,
    paused: locationPaused,
    onPermissionDenied: () => {
      if (hasActiveJob) return;
      void (async () => {
        const result = await setDriverAvailability(false);
        setIsAvailable(false);
        setNotice(null);
        setError(
          result.ok
            ? "Location permission was denied, so you were marked Unavailable. Allow location access in your browser settings, then go available again."
            : result.error,
        );
      })();
    },
  });

  async function handleToggle() {
    if (isBusy) return;

    setIsBusy(true);
    setError(null);
    setNotice(null);

    try {
      if (isAvailable) {
        if (hasActiveJob) {
          setError("You cannot go unavailable while you have an active job.");
          return;
        }
        const result = await setDriverAvailability(false);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setIsAvailable(false);
        return;
      }

      let position: GeolocationPosition;
      try {
        position = await readPosition();
      } catch (caught) {
        setError(
          isPermissionDenied(caught)
            ? "Location permission is denied. Allow location access for this site in your browser settings, then try again."
            : describeGeoError(caught),
        );
        return;
      }

      const supabase = createClient();
      const { error: rpcError } = await supabase.rpc("update_my_location", {
        p_lat: position.coords.latitude,
        p_lng: position.coords.longitude,
      });
      if (rpcError) {
        setError("We could not save your location. Check your connection and try again.");
        return;
      }

      const result = await setDriverAvailability(true);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setIsAvailable(true);
      setNotice(
        "Location shared. It will update about every 30 seconds while this page is open.",
      );
    } finally {
      setIsBusy(false);
    }
  }

  const displayedError = error ?? (locationPaused ? null : locationMessage);
  const displayedNotice = locationPaused
    ? "Demo simulation is on. Real GPS location sharing is paused."
    : hasActiveJob && (isAvailable || locationStatus === "sharing")
      ? "Sharing your location about every 10 seconds during this job. Keep this page open."
      : notice;

  return (
    <>
      <div className={styles.header}>
        <div className={styles.heading}>
          <h2>Your truck</h2>
          <p className={styles.plate}>{truck.plate}</p>
          <p className={styles.meta}>
            {TRUCK_TYPE_LABELS[truck.type]} truck
          </p>
        </div>
        <Badge status={truck.isApproved ? "approved" : "awaiting-approval"} />
      </div>

      {truck.isApproved ? (
        <div className={styles.availability}>
          <h3 className={styles.availabilityTitle}>Availability</h3>
          <p className={styles.availabilityLabel}>
            <strong>{isAvailable ? "Available" : "Unavailable"}</strong>
            {" — "}
            {isAvailable
              ? "Customers nearby can see your truck."
              : "You will not receive requests."}
          </p>
          <Button
            type="button"
            role="switch"
            aria-checked={isAvailable}
            aria-label="Available for requests"
            variant={isAvailable ? "secondary" : "primary"}
            loading={isBusy}
            loadingText={isAvailable ? "Going unavailable" : "Going available"}
            disabled={hasActiveJob && isAvailable}
            onClick={() => void handleToggle()}
          >
            {isAvailable ? "Go unavailable" : "Go available"}
          </Button>
          {hasActiveJob ? (
            <p className={styles.availabilityNote}>
              You cannot go unavailable while you have an active job.
            </p>
          ) : null}
          {displayedNotice ? (
            <p className={styles.notice} role="status">
              {displayedNotice}
            </p>
          ) : null}
        </div>
      ) : (
        <p className={styles.approvalNote}>
          Awaiting approval — the project owner approves new trucks in the
          Supabase dashboard. You can set availability once your truck is
          approved.
        </p>
      )}

      {displayedError ? (
        <p className={styles.error} role="alert">
          {displayedError}
        </p>
      ) : null}
    </>
  );
}
