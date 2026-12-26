"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { setDriverAvailability } from "@/app/driver/actions";
import { TRUCK_TYPE_LABELS, type TruckSummary } from "@/lib/driver/trucks";
import { createClient } from "@/lib/supabase/client";
import styles from "./TruckPanel.module.css";

const LOCATION_INTERVAL_MS = 30_000;

type GeoFailure =
  | { kind: "unsupported" }
  | { kind: "position"; code: number };

function readPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject({ kind: "unsupported" } satisfies GeoFailure);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      resolve,
      (error) => reject({ kind: "position", code: error.code } satisfies GeoFailure),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 20_000 },
    );
  });
}

function getGeoCode(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "number") return code;
  }
  return undefined;
}

function isPermissionDenied(error: unknown): boolean {
  return getGeoCode(error) === 1;
}

function describeGeoError(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "kind" in error &&
    (error as { kind?: unknown }).kind === "unsupported"
  ) {
    return "This browser does not support location sharing. Use a browser with geolocation enabled.";
  }

  switch (getGeoCode(error)) {
    case 1:
      return "Location permission is denied. Allow location access for this site in your browser settings, then try again.";
    case 2:
      return "We could not read your location. Make sure location services are turned on, then try again.";
    case 3:
      return "Getting your location timed out. Please try again.";
    default:
      return "We could not read your location. Please try again.";
  }
}

async function sendLocation(
  position: GeolocationPosition,
  supabase: ReturnType<typeof createClient>,
) {
  return supabase.rpc("update_my_location", {
    p_lat: position.coords.latitude,
    p_lng: position.coords.longitude,
  });
}

export function TruckPanel({ truck }: { truck: TruckSummary }) {
  const [isAvailable, setIsAvailable] = useState(truck.isAvailable);
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const supabaseRef = useRef<ReturnType<typeof createClient> | null>(null);
  const skipInitialSend = useRef(false);

  function getSupabase() {
    if (!supabaseRef.current) {
      supabaseRef.current = createClient();
    }
    return supabaseRef.current;
  }

  useEffect(() => {
    if (!isAvailable) return;

    let active = true;
    const supabase = getSupabase();
    const timer = setInterval(() => {
      void updateLocation();
    }, LOCATION_INTERVAL_MS);
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        active = false;
        clearInterval(timer);
      }
    });

    async function updateLocation() {
      if (!active) return;

      try {
        const position = await readPosition();
        if (!active) return;

        const { error: rpcError } = await sendLocation(position, supabase);
        if (!active) return;

        if (rpcError) {
          setError("We could not update your location. We will try again in 30 seconds.");
        } else {
          setError(null);
        }
      } catch (caught) {
        if (!active) return;

        if (isPermissionDenied(caught)) {
          active = false;
          clearInterval(timer);

          const result = await setDriverAvailability(false);
          if (!active) return;
          setIsAvailable(false);
          setNotice(null);
          setError(
            result.ok
              ? "Location permission was denied, so you were marked Unavailable. Allow location access in your browser settings, then go available again."
              : result.error,
          );
        } else {
          setError(describeGeoError(caught));
        }
      }
    }

    if (skipInitialSend.current) {
      skipInitialSend.current = false;
    } else {
      void updateLocation();
    }

    return () => {
      active = false;
      clearInterval(timer);
      subscription.unsubscribe();
    };
  }, [isAvailable]);

  async function handleToggle() {
    if (isBusy) return;

    setIsBusy(true);
    setError(null);
    setNotice(null);

    try {
      if (isAvailable) {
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
        setError(describeGeoError(caught));
        return;
      }

      const { error: rpcError } = await sendLocation(position, getSupabase());
      if (rpcError) {
        setError("We could not save your location. Check your connection and try again.");
        return;
      }

      const result = await setDriverAvailability(true);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      skipInitialSend.current = true;
      setIsAvailable(true);
      setNotice(
        "Location shared. It will update about every 30 seconds while this page is open.",
      );
    } finally {
      setIsBusy(false);
    }
  }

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
            onClick={() => void handleToggle()}
          >
            {isAvailable ? "Go unavailable" : "Go available"}
          </Button>
          {notice ? (
            <p className={styles.notice} role="status">
              {notice}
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

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
