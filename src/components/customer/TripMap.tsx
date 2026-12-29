"use client";

import "leaflet/dist/leaflet.css";
import { useEffect } from "react";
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
import styles from "./TripMap.module.css";

export type MapField = "pickup" | "dropoff";

export type TripMapProps = {
  pickup: LatLng | null;
  dropoff: LatLng | null;
  route: [number, number][];
  activeField: MapField;
  onMapClick: (point: LatLng) => void;
  onMarkerDrag: (field: MapField, point: LatLng) => void;
  readOnly?: boolean;
  truckLocation?: LatLng | null;
  customerLocation?: LatLng | null;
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
  route,
}: {
  pickup: LatLng | null;
  dropoff: LatLng | null;
  route: [number, number][];
}) {
  const map = useMap();
  const pickupLat = pickup?.lat;
  const pickupLng = pickup?.lng;
  const dropoffLat = dropoff?.lat;
  const dropoffLng = dropoff?.lng;

  useEffect(() => {
    const points: [number, number][] = route.length
      ? route
      : [
          pickupLat !== undefined && pickupLng !== undefined
            ? ([pickupLat, pickupLng] as [number, number])
            : null,
          dropoffLat !== undefined && dropoffLng !== undefined
            ? ([dropoffLat, dropoffLng] as [number, number])
            : null,
        ].filter((point): point is [number, number] => point !== null);

    if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points), { padding: [28, 28], maxZoom: 15 });
    } else if (points.length === 1) {
      map.setView(points[0], 14);
    }
  }, [map, pickupLat, pickupLng, dropoffLat, dropoffLng, route]);

  return null;
}

export default function TripMap({
  pickup,
  dropoff,
  route,
  activeField,
  onMapClick,
  onMarkerDrag,
  readOnly = false,
  truckLocation = null,
  customerLocation = null,
}: TripMapProps) {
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
        <MapView pickup={pickup} dropoff={dropoff} route={route} />
        {route.length > 1 ? (
          <Polyline
            positions={route}
            pathOptions={{ color: "#0b1f3a", weight: 5, opacity: 0.9 }}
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
      {!readOnly ? (
        <p className={styles.caption}>
          Tap the map to set {activeField === "pickup" ? "pickup" : "drop-off"},
          or drag the P and D pins to adjust.
        </p>
      ) : null}
    </div>
  );
}
