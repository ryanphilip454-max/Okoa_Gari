import type { TruckType } from "@/lib/driver/trucks";
import type { PaymentSummary } from "@/lib/payments/types";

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
  depositDueAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AssignedTruck = {
  truckId: string;
  plate: string;
  driverName: string;
  driverPhone: string;
  lat: number | null;
  lng: number | null;
  locationAt: string | null;
};

export type CustomerState = {
  request: RequestSummary | null;
  offers: OfferSummary[];
  activeOffer: OfferSummary | null;
  latestInactiveOffer: OfferSummary | null;
  assignedTruck: AssignedTruck | null;
  /** Newest-first payments for `request` (all kinds and attempts). */
  payments: PaymentSummary[];
  /** True when a deposit succeeded after the truck was released / request cancelled. */
  refundDue: boolean;
  refundMessage: string | null;
};

export type PlaceSearchResult = {
  id: string;
  label: string;
  lat: number;
  lng: number;
};
