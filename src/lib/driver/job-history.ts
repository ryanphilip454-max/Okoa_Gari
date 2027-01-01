import type { SupabaseClient } from "@supabase/supabase-js";
import { isTruckType, TRUCK_TYPE_LABELS } from "@/lib/driver/trucks";
import { sweepStalePendingPayments } from "@/lib/payments/service";
import { loadTravelledRoute } from "@/lib/tracking/locations";
import type { RoutePoint } from "@/lib/tracking/types";
import {
  toPaymentSummary,
  type PaymentSummary,
} from "@/lib/payments/types";

export const DRIVER_JOB_HISTORY_PAGE_SIZE = 10;
export const DRIVER_JOB_HISTORY_STATUSES = [
  "delivered",
  "completed",
] as const;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PAYMENT_COLUMNS =
  "id, request_id, kind, amount, phone, reference, status, paid_at, created_at";

type PaymentRow = {
  id: string;
  request_id: string;
  kind: string;
  amount: number;
  phone: string;
  reference: string;
  status: string;
  paid_at: string | null;
  created_at: string;
};

export type DriverJobHistoryItem = {
  requestId: string;
  receiptNo: number;
  status: "delivered" | "completed";
  createdAt: string;
  updatedAt: string;
  pickupLabel: string;
  dropoffLabel: string;
  totalAmount: number;
  depositAmount: number;
  balanceAmount: number;
  balancePaid: boolean;
};

export type DriverJobHistoryPage = {
  jobs: DriverJobHistoryItem[];
  hasMore: boolean;
};

export type DriverJobDetail = {
  requestId: string;
  receiptNo: number;
  status: string;
  createdAt: string;
  updatedAt: string;
  customerName: string;
  customerPhone: string;
  vehicleReg: string;
  vehicleModel: string;
  truckTypeLabel: string;
  problem: string;
  pickupLabel: string;
  dropoffLabel: string;
  pickupLat: number;
  pickupLng: number;
  dropoffLat: number;
  dropoffLng: number;
  distanceKm: number;
  totalAmount: number;
  depositAmount: number;
  balanceAmount: number;
  depositPaid: boolean;
  balancePaid: boolean;
  plate: string;
  payments: PaymentSummary[];
  travelledRoute: RoutePoint[];
};

/**
 * Driver's own delivered/completed jobs on their truck, newest first.
 * Scoped by requests.truck_id for the signed-in driver's truck so every entry
 * is guaranteed to pass the same ownership check on /driver/jobs/[requestId].
 */
export async function listDriverJobHistoryPage(
  admin: SupabaseClient,
  driverId: string,
  options: { offset?: number; limit?: number } = {},
): Promise<DriverJobHistoryPage> {
  const { data: truck } = await admin
    .from("trucks")
    .select("id")
    .eq("driver_id", driverId)
    .maybeSingle();

  if (!truck) return { jobs: [], hasMore: false };

  const rawOffset = options.offset ?? 0;
  const rawLimit = options.limit ?? DRIVER_JOB_HISTORY_PAGE_SIZE;
  const offset =
    Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0;
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(Math.floor(rawLimit), 50)
      : DRIVER_JOB_HISTORY_PAGE_SIZE;

  // Fetch one extra row to know whether another page exists (inclusive range).
  const { data: rows } = await admin
    .from("requests")
    .select(
      "id, receipt_no, status, pickup_label, dropoff_label, total_amount, deposit_amount, created_at, updated_at",
    )
    .eq("truck_id", truck.id)
    .in("status", [...DRIVER_JOB_HISTORY_STATUSES])
    .order("created_at", { ascending: false })
    .order("receipt_no", { ascending: false })
    .range(offset, offset + limit);

  const fetched = rows ?? [];
  const hasMore = fetched.length > limit;
  const pageRows = fetched.slice(0, limit);
  if (pageRows.length === 0) return { jobs: [], hasMore };

  const requestIds = pageRows.map((row) => row.id as string);
  const { data: balanceRows } = await admin
    .from("payments")
    .select("request_id")
    .in("request_id", requestIds)
    .eq("kind", "balance")
    .eq("status", "success");

  const paidBalanceRequestIds = new Set(
    (balanceRows ?? []).map((row) => row.request_id as string),
  );

  return {
    jobs: pageRows.map((row) => {
      const totalAmount = Number(row.total_amount);
      const depositAmount = Number(row.deposit_amount);
      const status = row.status === "completed" ? "completed" : "delivered";
      return {
        requestId: row.id as string,
        receiptNo: Number(row.receipt_no),
        status,
        createdAt: row.created_at as string,
        updatedAt: row.updated_at as string,
        pickupLabel: row.pickup_label as string,
        dropoffLabel: row.dropoff_label as string,
        totalAmount,
        depositAmount,
        balanceAmount: totalAmount - depositAmount,
        balancePaid:
          status === "completed" ||
          paidBalanceRequestIds.has(row.id as string),
      };
    }),
    hasMore,
  };
}

/**
 * Loads a single job for /driver/jobs/[requestId].
 * Returns null for invalid IDs, drivers without a truck, or jobs that do not
 * belong to the signed-in driver's truck (caller renders notFound()).
 */
export async function getDriverJobDetail(
  admin: SupabaseClient,
  driverId: string,
  requestId: string,
): Promise<DriverJobDetail | null> {
  if (!UUID_REGEX.test(requestId)) return null;

  const { data: truck } = await admin
    .from("trucks")
    .select("id, plate, driver_id")
    .eq("driver_id", driverId)
    .maybeSingle();

  if (!truck || truck.driver_id !== driverId) return null;

  const { data: requestRow } = await admin
    .from("requests")
    .select(
      "id, receipt_no, customer_id, truck_id, status, truck_type, vehicle_reg, vehicle_model, problem, pickup_label, pickup_lat, pickup_lng, dropoff_label, dropoff_lat, dropoff_lng, distance_km, total_amount, deposit_amount, created_at, updated_at",
    )
    .eq("id", requestId)
    .eq("truck_id", truck.id)
    .maybeSingle();

  if (!requestRow || requestRow.truck_id !== truck.id) return null;

  await sweepStalePendingPayments(admin, {
    truckId: truck.id as string,
    requestId: requestRow.id as string,
  });

  const [{ data: customerProfile }, { data: paymentRows }] = await Promise.all([
    admin
      .from("profiles")
      .select("full_name, phone")
      .eq("id", requestRow.customer_id)
      .maybeSingle(),
    admin
      .from("payments")
      .select(PAYMENT_COLUMNS)
      .eq("request_id", requestRow.id)
      .order("created_at", { ascending: false }),
  ]);

  const payments: PaymentSummary[] = (
    (paymentRows as PaymentRow[] | null) ?? []
  ).map((row) => toPaymentSummary(row));

  const totalAmount = Number(requestRow.total_amount);
  const depositAmount = Number(requestRow.deposit_amount);
  const requestStatus = requestRow.status as string;

  const depositPaid =
    payments.some((p) => p.kind === "deposit" && p.status === "success") ||
    requestStatus === "completed";
  const balancePaid =
    payments.some((p) => p.kind === "balance" && p.status === "success") ||
    requestStatus === "completed";

  const travelledRoute = await loadTravelledRoute(
    admin,
    requestRow.id as string,
  );

  return {
    requestId: requestRow.id as string,
    receiptNo: Number(requestRow.receipt_no),
    status: requestStatus,
    createdAt: requestRow.created_at as string,
    updatedAt: requestRow.updated_at as string,
    customerName: (customerProfile?.full_name as string | null) ?? "Customer",
    customerPhone: (customerProfile?.phone as string | null) ?? "",
    vehicleReg: requestRow.vehicle_reg as string,
    vehicleModel: requestRow.vehicle_model as string,
    truckTypeLabel: isTruckType(requestRow.truck_type)
      ? TRUCK_TYPE_LABELS[requestRow.truck_type]
      : (requestRow.truck_type as string),
    problem: requestRow.problem as string,
    pickupLabel: requestRow.pickup_label as string,
    dropoffLabel: requestRow.dropoff_label as string,
    pickupLat: Number(requestRow.pickup_lat),
    pickupLng: Number(requestRow.pickup_lng),
    dropoffLat: Number(requestRow.dropoff_lat),
    dropoffLng: Number(requestRow.dropoff_lng),
    distanceKm: Number(requestRow.distance_km),
    totalAmount,
    depositAmount,
    balanceAmount: totalAmount - depositAmount,
    depositPaid,
    balancePaid,
    plate: truck.plate as string,
    payments,
    travelledRoute,
  };
}

