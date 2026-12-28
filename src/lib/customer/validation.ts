import { CUSTOMER_CONFIG } from "./config";
import type { LatLng, PlacePin } from "./types";

export function isValidLatLng(value: unknown): value is LatLng {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { lat?: unknown; lng?: unknown };
  return (
    typeof candidate.lat === "number" &&
    Number.isFinite(candidate.lat) &&
    candidate.lat >= -90 &&
    candidate.lat <= 90 &&
    typeof candidate.lng === "number" &&
    Number.isFinite(candidate.lng) &&
    candidate.lng >= -180 &&
    candidate.lng <= 180
  );
}

export function isValidPin(value: unknown): value is PlacePin {
  return (
    isValidLatLng(value) &&
    typeof (value as PlacePin).label === "string" &&
    (value as PlacePin).label.trim().length > 0
  );
}

export function isInsideNairobi(point: LatLng): boolean {
  const { minLat, maxLat, minLng, maxLng } = CUSTOMER_CONFIG.NAIROBI_BOUNDS;
  return (
    point.lat >= minLat &&
    point.lat <= maxLat &&
    point.lng >= minLng &&
    point.lng <= maxLng
  );
}

/** Straight-line km used only for quick pre-validation, never for pricing. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pinLabel(point: LatLng, prefix = "Pinned location"): string {
  return `${prefix} (${point.lat.toFixed(4)}, ${point.lng.toFixed(4)})`;
}

export function cleanText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}
