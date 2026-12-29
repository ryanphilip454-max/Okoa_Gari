/**
 * Single source of truth for location bounds, trip limits and external map services.
 * Nairobi bounds are approximate and intentionally generous around the city.
 */
export const CUSTOMER_CONFIG = {
  NAIROBI_BOUNDS: {
    minLat: -1.45,
    maxLat: -1.16,
    minLng: 36.65,
    maxLng: 37.1,
  },
  MAX_TRIP_KM: 100,
  RECENT_LOCATION_MINUTES: 10,
  OFFER_TTL_MS: 2 * 60 * 1000,
  DEPOSIT_WINDOW_MS: 5 * 60 * 1000,
  DEPOSIT_EXPIRED_REASON:
    "The 5-minute deposit window expired, so the truck was released.",
  DEPOSIT_RATE: 0.3,
  NOMINATIM_MIN_INTERVAL_MS: 1100,
  NOMINATIM_TIMEOUT_MS: 8000,
  OSRM_TIMEOUT_MS: 8000,
  USER_AGENT:
    "OkoaGari/1.0 (+https://github.com/OkoaGari/okoa-gari; final-year project)",
  OSRM_BASE_URL: "https://router.project-osrm.org",
  NOMINATIM_BASE_URL: "https://nominatim.openstreetmap.org",
  MAP_CENTER: [-1.2868, 36.8172] as [number, number],
  MAP_DEFAULT_ZOOM: 12,
  ACTIVE_JOB_STATUSES: [
    "awaiting_deposit",
    "accepted",
    "on_the_way",
    "arrived",
    "towing",
  ] as const,
  OPEN_REQUEST_STATUSES: [
    "searching",
    "awaiting_deposit",
    "accepted",
    "on_the_way",
    "arrived",
    "towing",
    "delivered",
  ] as const,
} as const;
