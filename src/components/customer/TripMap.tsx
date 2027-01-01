"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import L from "leaflet";
import {
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { CUSTOMER_CONFIG } from "@/lib/customer/config";
import type { LatLng } from "@/lib/customer/types";
import type { CurrentLeg, RoutePoint } from "@/lib/tracking/types";
import styles from "./TripMap.module.css";

export type MapField = "pickup" | "dropoff";

export type TripMapProps = {
  pickup: LatLng | null;
  dropoff: LatLng | null;
  /** Single planned route used by quote/location picking views. */
  route?: RoutePoint[];
  /** Planned truck to pickup road leg. */
  plannedToPickup?: RoutePoint[];
  /** Planned pickup to drop-off road leg. */
  plannedToDropoff?: RoutePoint[];
  /** Actual recorded truck path from request_locations. */
  travelled?: RoutePoint[];
  /** Which planned leg is highlighted as current. */
  currentLeg?: CurrentLeg;
  activeField: MapField;
  onMapClick: (point: LatLng) => void;
  onMarkerDrag: (field: MapField, point: LatLng) => void;
  readOnly?: boolean;
  truckLocation?: LatLng | null;
  customerLocation?: LatLng | null;
  showLegend?: boolean;
};

const pickupIcon = L.divIcon({
  className: styles.markerWrapper,
  html: `<span class="${styles.marker} ${styles.pickupMarker}">P</span>`,
  iconSize: [30, 38],
  iconAnchor: [15, 38],
});

const dropoffIcon = L.divIcon({
  className: styles.markerWrapper,
  html: `<span class="${styles.marker} ${styles.dropoffMarker}">D</span>`,
  iconSize: [30, 38],
  iconAnchor: [15, 38],
});

const truckIcon = L.divIcon({
  className: styles.markerWrapper,
  html: `<span class="${styles.marker} ${styles.truckMarker}">T</span>`,
  iconSize: [30, 38],
  iconAnchor: [15, 38],
});

const customerIcon = L.divIcon({
  className: styles.markerWrapper,
  html: `<span class="${styles.marker} ${styles.customerMarker}">C</span>`,
  iconSize: [30, 38],
  iconAnchor: [15, 38],
});

function MapClickHandler({
  onMapClick,
}: {
  onMapClick: (point: LatLng) => void;
}) {
  useMapEvents({
    click(event) {
      onMapClick({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });
  return null;
}

function MapView({
  pickup,
  dropoff,
  fitRoutes,
}: {
  pickup: LatLng | null;
  dropoff: LatLng | null;
  fitRoutes: RoutePoint[][];
}) {
  const map = useMap();
  const pickupLat = pickup?.lat;
  const pickupLng = pickup?.lng;
  const dropoffLat = dropoff?.lat;
  const dropoffLng = dropoff?.lng;
  const fitRoutesRef = useRef(fitRoutes);

  useEffect(() => {
    fitRoutesRef.current = fitRoutes;
  }, [fitRoutes]);

  // Fit bounds only when endpoints change or a planned route first appears,
  // never on every live GPS point appended to the travelled path.
  const fitKey = `${pickupLat ?? ""},${pickupLng ?? ""}|${dropoffLat ?? ""},${dropoffLng ?? ""}|${fitRoutes
    .map((r) => (r.length > 1 ? "1" : "0"))
    .join("")}`;

  useEffect(() => {
    const points: RoutePoint[] = [];
    for (const route of fitRoutesRef.current) {
      if (route.length > 1) points.push(...route);
    }
    if (points.length === 0) {
      if (pickupLat !== undefined && pickupLng !== undefined) {
        points.push([pickupLat, pickupLng]);
      }
      if (dropoffLat !== undefined && dropoffLng !== undefined) {
        points.push([dropoffLat, dropoffLng]);
      }
    }

    if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points), { padding: [28, 28], maxZoom: 15 });
    } else if (points.length === 1) {
      map.setView(points[0], 14);
    }
  }, [map, fitKey, pickupLat, pickupLng, dropoffLat, dropoffLng]);

  return null;
}

const EMPTY_ROUTE: RoutePoint[] = [];

export default function TripMap({
  pickup,
  dropoff,
  route = EMPTY_ROUTE,
  plannedToPickup = EMPTY_ROUTE,
  plannedToDropoff = EMPTY_ROUTE,
  travelled = EMPTY_ROUTE,
  currentLeg = "none",
  activeField,
  onMapClick,
  onMarkerDrag,
  readOnly = false,
  truckLocation = null,
  customerLocation = null,
  showLegend = false,
}: TripMapProps) {
  const hasPlannedSegments =
    plannedToPickup.length > 1 || plannedToDropoff.length > 1;
  const showSingleRoute = !hasPlannedSegments && route.length > 1;
  const toPickupActive = currentLeg === "to_pickup";
  const toDropoffActive = currentLeg === "to_dropoff";

  return (
    <div className={styles.wrapper}>
      <MapContainer
        center={CUSTOMER_CONFIG.MAP_CENTER as [number, number]}
        zoom={CUSTOMER_CONFIG.MAP_DEFAULT_ZOOM}
        scrollWheelZoom={false}
        className={styles.map}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        {!readOnly ? <MapClickHandler onMapClick={onMapClick} /> : null}
        <MapView
          pickup={pickup}
          dropoff={dropoff}
          fitRoutes={[route, plannedToPickup, plannedToDropoff, travelled]}
        />

        {showSingleRoute ? (
          <Polyline
            positions={route}
            pathOptions={{ color: "#0b1f3a", weight: 5, opacity: 0.9 }}
          />
        ) : null}

        {plannedToPickup.length > 1 ? (
          <Polyline
            positions={plannedToPickup}
            pathOptions={
              toPickupActive
                ? { color: "#0b1f3a", weight: 6, opacity: 0.95 }
                : {
                    color: "#0b1f3a",
                    weight: 4,
                    opacity: 0.45,
                    dashArray: "8 8",
                  }
            }
          />
        ) : null}

        {plannedToDropoff.length > 1 ? (
          <Polyline
            positions={plannedToDropoff}
            pathOptions={
              toDropoffActive
                ? { color: "#0b1f3a", weight: 6, opacity: 0.95 }
                : {
                    color: "#0b1f3a",
                    weight: 4,
                    opacity: 0.45,
                    dashArray: "8 8",
                  }
            }
          />
        ) : null}

        {travelled.length > 1 ? (
          <Polyline
            positions={travelled}
            pathOptions={{
              color: "#ff6b1a",
              weight: 5,
              opacity: 1,
              dashArray: "2 10",
              lineCap: "round",
            }}
          />
        ) : null}

        {pickup ? (
          <Marker
            position={[pickup.lat, pickup.lng]}
            icon={pickupIcon}
            opacity={readOnly || activeField === "pickup" ? 1 : 0.75}
            draggable={!readOnly}
            eventHandlers={
              readOnly
                ? {}
                : {
                    dragend(event) {
                      const { lat, lng } = (event.target as L.Marker).getLatLng();
                      onMarkerDrag("pickup", { lat, lng });
                    },
                  }
            }
          />
        ) : null}
        {dropoff ? (
          <Marker
            position={[dropoff.lat, dropoff.lng]}
            icon={dropoffIcon}
            opacity={readOnly || activeField === "dropoff" ? 1 : 0.75}
            draggable={!readOnly}
            eventHandlers={
              readOnly
                ? {}
                : {
                    dragend(event) {
                      const { lat, lng } = (event.target as L.Marker).getLatLng();
                      onMarkerDrag("dropoff", { lat, lng });
                    },
                  }
            }
          />
        ) : null}
        {truckLocation ? (
          <Marker
            position={[truckLocation.lat, truckLocation.lng]}
            icon={truckIcon}
            title="Tow truck location"
          />
        ) : null}
        {customerLocation ? (
          <Marker
            position={[customerLocation.lat, customerLocation.lng]}
            icon={customerIcon}
            title="Customer location"
          />
        ) : null}
      </MapContainer>

      {showLegend ? (
        <div className={styles.legend} aria-label="Map legend">
          {currentLeg !== "none" ? (
            <span className={styles.legendItem}>
              <span
                className={`${styles.legendLine} ${styles.legendCurrent}`}
                aria-hidden="true"
              />
              <span>Current leg</span>
            </span>
          ) : null}
          <span className={styles.legendItem}>
            <span
              className={`${styles.legendLine} ${styles.legendPlanned}`}
              aria-hidden="true"
            />
            <span>Planned route</span>
          </span>
          <span className={styles.legendItem}>
            <span
              className={`${styles.legendLine} ${styles.legendTravelled}`}
              aria-hidden="true"
            />
            <span>Actual path</span>
          </span>
        </div>
      ) : null}

      {!readOnly ? (
        <p className={styles.caption}>
          Tap the map to set {activeField === "pickup" ? "pickup" : "drop-off"},
          or drag the P and D pins to adjust.
        </p>
      ) : null}
    </div>
  );
}
