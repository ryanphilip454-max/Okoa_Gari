import type { TruckType } from "@/lib/driver/trucks";

export type LatLng = { lat: number; lng: number };

export type PlacePin = LatLng & { label: string };

export type Quote = {
  distanceKm: number;
  total: number;
  deposit: number;
  balance: number;
  route: [number, number][];
};

export type NearbyTruck = {
  truckId: string;
  plate: string;
  driverName: string;
  distanceKm: number;
};

export type RequestStatus =
  | "searching"
  | "awaiting_deposit"
  | "accepted"
  | "on_the_way"
  | "arrived"
  | "towing"
  | "delivered"
  | "completed"
  | "cancelled";

export type OfferStatus = "pending" | "accepted" | "rejected" | "expired";

export type OfferSummary = {
  id: string;
  truckId: string;
  status: OfferStatus;
  reason: string | null;
  expiresAt: string;
  createdAt: string;
  driverName: string;
  plate: string;
};

export type RequestSummary = {
  id: string;
  status: RequestStatus;
  truckType: TruckType;
  vehicleReg: string;
  vehicleModel: string;
  problem: string;
  pickup: PlacePin;
  dropoff: PlacePin;
  distanceKm: number;
  totalAmount: number;
  depositAmount: number;
  createdAt: string;
};

export type CustomerState = {
  request: RequestSummary | null;
  offers: OfferSummary[];
  activeOffer: OfferSummary | null;
  latestInactiveOffer: OfferSummary | null;
};

export type PlaceSearchResult = {
  id: string;
  label: string;
  lat: number;
  lng: number;
};
