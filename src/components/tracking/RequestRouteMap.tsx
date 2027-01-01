"use client";

import { useEffect, useState } from "react";
import { LazyTripMap } from "@/components/customer/LazyTripMap";
import { getDisplayRoute } from "@/lib/tracking/route";
import type { RoutePoint } from "@/lib/tracking/types";
import type { LatLng } from "@/lib/customer/types";
import styles from "./RequestRouteMap.module.css";

/**
 * Read-only screen map for detail and receipt pages showing the planned
 * pickup-to-drop-off road route and the completed path actually travelled.
 */
export function RequestRouteMap({
  pickup,
  dropoff,
  travelled,
}: {
  pickup: LatLng;
  dropoff: LatLng;
  travelled: RoutePoint[];
}) {
  const [planned, setPlanned] = useState<RoutePoint[]>([]);
  const pickupLat = pickup.lat;
  const pickupLng = pickup.lng;
  const dropoffLat = dropoff.lat;
  const dropoffLng = dropoff.lng;

  useEffect(() => {
    let cancelled = false;
    async function plan() {
      const res = await getDisplayRoute(
        { lat: pickupLat, lng: pickupLng },
        { lat: dropoffLat, lng: dropoffLng },
      );
      if (!cancelled) setPlanned(res.route);
    }
    void plan();
    return () => {
      cancelled = true;
    };
  }, [pickupLat, pickupLng, dropoffLat, dropoffLng]);

  return (
    <div className={styles.stack}>
      <LazyTripMap
        pickup={{ lat: pickupLat, lng: pickupLng }}
        dropoff={{ lat: dropoffLat, lng: dropoffLng }}
        plannedToDropoff={planned}
        travelled={travelled}
        currentLeg="none"
        activeField="pickup"
        onMapClick={() => undefined}
        onMarkerDrag={() => undefined}
        readOnly
        showLegend
      />
      {travelled.length === 0 ? (
        <p className={styles.note}>
          No truck location points were recorded for this trip yet.
        </p>
      ) : null}
    </div>
  );
}
