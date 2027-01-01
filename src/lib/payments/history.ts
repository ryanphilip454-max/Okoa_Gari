import type { SupabaseClient } from "@supabase/supabase-js";
import { isTruckType, TRUCK_TYPE_LABELS } from "@/lib/driver/trucks";
import { loadTravelledRoute } from "@/lib/tracking/locations";
import type { RoutePoint } from "@/lib/tracking/types";
import {
  isPaymentKind,
  isPaymentStatus,
  type PaymentKind,
  type PaymentStatus,
  type PaymentSummary,
  toPaymentSummary,
} from "./types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PAYMENT_COLUMNS =
  "id, request_id, kind, amount, phone, reference, status, paid_at, created_at";

const REQUEST_HISTORY_COLUMNS =
  "id, receipt_no, customer_id, truck_id, status, truck_type, vehicle_reg, vehicle_model, pickup_label, pickup_lat, pickup_lng, dropoff_label, dropoff_lat, dropoff_lng, distance_km, total_amount, deposit_amount, created_at, updated_at";

type RequestHistoryRow = {
  id: string;
  receipt_no: number | string;
  customer_id: string;
  truck_id: string | null;
  status: string;
  truck_type: string;
  vehicle_reg: string;
  vehicle_model: string;
  pickup_label: string;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_label: string;
  dropoff_lat: number;
  dropoff_lng: number;
  distance_km: number;
  total_amount: number;
  deposit_amount: number;
  created_at: string;
  updated_at: string;
};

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

export type PaymentHistoryItem = {
  id: string;
  requestId: string;
  receiptNo: number;
  kind: PaymentKind;
  amount: number;
  phone: string;
  reference: string;
  status: PaymentStatus;
  paidAt: string | null;
  createdAt: string;
  requestStatus: string;
  vehicleReg: string;
  vehicleModel: string;
  plate: string | null;
  customerName: string | null;
  customerPhone: string | null;
};

export type ReceiptData = {
  requestId: string;
  receiptNo: number;
  requestStatus: string;
  createdAt: string;
  updatedAt: string;
  customerName: string;
  customerPhone: string;
  driverName: string;
  driverPhone: string;
  plate: string;
  truckTypeLabel: string;
  vehicleReg: string;
  vehicleModel: string;
  pickupLabel: string;
  pickupLat: number;
  pickupLng: number;
  dropoffLabel: string;
  dropoffLat: number;
  dropoffLng: number;
  distanceKm: number;
  totalAmount: number;
  depositAmount: number;
  balanceAmount: number;
  payments: PaymentSummary[];
  travelledRoute: RoutePoint[];
};

export function formatReceiptNumber(receiptNo: number): string {
  return `OKG-${String(receiptNo).padStart(6, "0")}`;
}

export async function listCustomerPayments(
  admin: SupabaseClient,
  customerId: string,
): Promise<PaymentHistoryItem[]> {
  const { data: requestRows } = await admin
    .from("requests")
    .select("id, receipt_no, truck_id, status, vehicle_reg, vehicle_model, created_at")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .limit(200);

  if (!requestRows?.length) return [];

  const requestMap = new Map(
    requestRows.map((row) => [
      row.id as string,
      row as {
        id: string;
        receipt_no: number | string;
        truck_id: string | null;
        status: string;
        vehicle_reg: string;
        vehicle_model: string;
      },
    ]),
  );

  const { data: paymentRows } = await admin
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .in("request_id", Array.from(requestMap.keys()))
    .order("created_at", { ascending: false })
    .limit(500);

  if (!paymentRows?.length) return [];

  const truckIds = Array.from(
    new Set(
      requestRows
        .map((row) => row.truck_id as string | null)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const plateMap = new Map<string, string>();
  if (truckIds.length) {
    const { data: trucks } = await admin
      .from("trucks")
      .select("id, plate")
      .in("id", truckIds);
    for (const truck of trucks ?? []) {
      plateMap.set(truck.id as string, truck.plate as string);
    }
  }

  return (paymentRows as PaymentRow[]).flatMap((payment) => {
    const request = requestMap.get(payment.request_id);
    if (!request) return [];
    const summary = toPaymentSummary(payment);
    return [
      {
        id: summary.id,
        requestId: request.id,
        receiptNo: Number(request.receipt_no),
        kind: summary.kind,
        amount: summary.amount,
        phone: summary.phone,
        reference: summary.reference,
        status: summary.status,
        paidAt: summary.paidAt,
        createdAt: summary.createdAt,
        requestStatus: request.status,
        vehicleReg: request.vehicle_reg,
        vehicleModel: request.vehicle_model,
        plate: request.truck_id
          ? (plateMap.get(request.truck_id) ?? null)
          : null,
        customerName: null,
        customerPhone: null,
      },
    ];
  });
}

export async function listDriverJobPayments(
  admin: SupabaseClient,
  driverId: string,
): Promise<{
  hasTruck: boolean;
  plate: string | null;
  items: PaymentHistoryItem[];
}> {
  const { data: truck } = await admin
    .from("trucks")
    .select("id, plate")
    .eq("driver_id", driverId)
    .maybeSingle();

  if (!truck) return { hasTruck: false, plate: null, items: [] };

  // Include jobs currently pointing at this truck AND jobs where this truck's
  // offer was accepted (covers cancelled/released jobs that still have payments).
  const [{ data: assignedRows }, { data: acceptedOffers }] = await Promise.all([
    admin
      .from("requests")
      .select("id")
      .eq("truck_id", truck.id)
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("job_offers")
      .select("request_id")
      .eq("truck_id", truck.id)
      .eq("status", "accepted")
      .limit(300),
  ]);

  const jobIds = Array.from(
    new Set([
      ...(assignedRows ?? []).map((row) => row.id as string),
      ...(acceptedOffers ?? []).map((row) => row.request_id as string),
    ]),
  );

  if (!jobIds.length) {
    return { hasTruck: true, plate: truck.plate as string, items: [] };
  }

  const { data: requestRows } = await admin
    .from("requests")
    .select(
      "id, receipt_no, customer_id, status, vehicle_reg, vehicle_model, created_at, updated_at",
    )
    .in("id", jobIds)
    .order("created_at", { ascending: false })
    .limit(200);

  if (!requestRows?.length) {
    return { hasTruck: true, plate: truck.plate as string, items: [] };
  }

  const requestMap = new Map(
    requestRows.map((row) => [
      row.id as string,
      row as {
        id: string;
        receipt_no: number | string;
        customer_id: string;
        status: string;
        vehicle_reg: string;
        vehicle_model: string;
      },
    ]),
  );

  const { data: paymentRows } = await admin
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .in("request_id", Array.from(requestMap.keys()))
    .order("created_at", { ascending: false })
    .limit(500);

  if (!paymentRows?.length) {
    return { hasTruck: true, plate: truck.plate as string, items: [] };
  }

  const customerIds = Array.from(
    new Set(
      Array.from(requestMap.values()).map((row) => row.customer_id),
    ),
  );
  const { data: profiles } = customerIds.length
    ? await admin
        .from("profiles")
        .select("id, full_name, phone")
        .in("id", customerIds)
    : { data: [] };

  const customerMap = new Map(
    (profiles ?? []).map((profile) => [
      profile.id as string,
      {
        fullName: (profile.full_name as string | null) ?? "Customer",
        phone: (profile.phone as string | null) ?? "",
      },
    ]),
  );

  const receiptMap = new Map(
    Array.from(requestMap.values()).map((row) => [
      row.id,
      Number(row.receipt_no),
    ]),
  );

  const items: PaymentHistoryItem[] = (paymentRows as PaymentRow[]).flatMap(
    (payment) => {
      const request = requestMap.get(payment.request_id);
      if (!request) return [];
      const summary = toPaymentSummary(payment);
      const customer = customerMap.get(request.customer_id);
      return [
        {
          id: summary.id,
          requestId: request.id,
          receiptNo: receiptMap.get(request.id) ?? 0,
          kind: summary.kind,
          amount: summary.amount,
          phone: summary.phone,
          reference: summary.reference,
          status: summary.status,
          paidAt: summary.paidAt,
          createdAt: summary.createdAt,
          requestStatus: request.status,
          vehicleReg: request.vehicle_reg,
          vehicleModel: request.vehicle_model,
          plate: truck.plate as string,
          customerName: customer?.fullName ?? "Customer",
          customerPhone: customer?.phone ?? "",
        },
      ];
    },
  );

  return { hasTruck: true, plate: truck.plate as string, items };
}

/**
 * Server-side receipt loader with explicit ownership check. Returns `null` for
 * missing requests, invalid IDs or another customer's request (caller renders
 * notFound() so existence is never leaked).
 */
export async function getCustomerReceipt(
  admin: SupabaseClient,
  customerId: string,
  requestId: string,
): Promise<ReceiptData | null> {
  if (!UUID_REGEX.test(requestId)) return null;

  const { data: requestRow } = await admin
    .from("requests")
    .select(REQUEST_HISTORY_COLUMNS)
    .eq("id", requestId)
    .maybeSingle();

  if (!requestRow) return null;
  const request = requestRow as RequestHistoryRow;
  if (request.customer_id !== customerId) return null;

  const { data: customerProfile } = await admin
    .from("profiles")
    .select("full_name, phone")
    .eq("id", request.customer_id)
    .maybeSingle();

  let plate = "Not assigned";
  let driverName = "Not assigned";
  let driverPhone = "";
  let driverId: string | null = null;

  if (request.truck_id) {
    const { data: truck } = await admin
      .from("trucks")
      .select("plate, driver_id")
      .eq("id", request.truck_id)
      .maybeSingle();
    if (truck) {
      plate = (truck.plate as string) || plate;
      driverId = (truck.driver_id as string | null) ?? null;
    }
  }

  // Fall back to the accepted offer's truck if truck_id was cleared (e.g. a
  // cancelled request that still shows a historical receipt record).
  if (plate === "Not assigned") {
    const { data: offer } = await admin
      .from("job_offers")
      .select("truck_id")
      .eq("request_id", request.id)
      .eq("status", "accepted")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (offer?.truck_id) {
      const { data: truck } = await admin
        .from("trucks")
        .select("plate, driver_id")
        .eq("id", offer.truck_id as string)
        .maybeSingle();
      if (truck) {
        plate = (truck.plate as string) || plate;
        driverId = (truck.driver_id as string | null) ?? null;
      }
    }
  }

  if (driverId) {
    const { data: driverProfile } = await admin
      .from("profiles")
      .select("full_name, phone")
      .eq("id", driverId)
      .maybeSingle();
    driverName =
      (driverProfile?.full_name as string | null) ?? "Tow driver";
    driverPhone = (driverProfile?.phone as string | null) ?? "";
  }

  const { data: paymentRows } = await admin
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .eq("request_id", request.id)
    .order("created_at", { ascending: true });

  const payments: PaymentSummary[] = (
    (paymentRows as PaymentRow[] | null) ?? []
  ).map((row) => {
    const summary = toPaymentSummary(row);
    return {
      ...summary,
      kind: isPaymentKind(row.kind) ? row.kind : "deposit",
      status: isPaymentStatus(row.status) ? row.status : "pending",
    };
  });

  const travelledRoute = await loadTravelledRoute(admin, request.id);

  return {
    requestId: request.id,
    receiptNo: Number(request.receipt_no),
    requestStatus: request.status,
    createdAt: request.created_at,
    updatedAt: request.updated_at,
    customerName:
      (customerProfile?.full_name as string | null) ?? "Customer",
    customerPhone: (customerProfile?.phone as string | null) ?? "",
    driverName,
    driverPhone,
    plate,
    truckTypeLabel: isTruckType(request.truck_type)
      ? TRUCK_TYPE_LABELS[request.truck_type]
      : request.truck_type,
    vehicleReg: request.vehicle_reg,
    vehicleModel: request.vehicle_model,
    pickupLabel: request.pickup_label,
    pickupLat: Number(request.pickup_lat),
    pickupLng: Number(request.pickup_lng),
    dropoffLabel: request.dropoff_label,
    dropoffLat: Number(request.dropoff_lat),
    dropoffLng: Number(request.dropoff_lng),
    distanceKm: Number(request.distance_km),
    totalAmount: request.total_amount,
    depositAmount: request.deposit_amount,
    balanceAmount: request.total_amount - request.deposit_amount,
    payments,
    travelledRoute,
  };
}

export async function getDriverTruckId(
  admin: SupabaseClient,
  driverId: string,
): Promise<string | null> {
  const { data } = await admin
    .from("trucks")
    .select("id")
    .eq("driver_id", driverId)
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}
