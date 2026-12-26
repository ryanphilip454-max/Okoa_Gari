export type TruckType = "flatbed" | "hook";

export type TruckSummary = {
  id: string;
  plate: string;
  type: TruckType;
  isApproved: boolean;
  isAvailable: boolean;
};

export const TRUCK_TYPE_LABELS: Record<TruckType, string> = {
  flatbed: "Flatbed",
  hook: "Hook",
};

export function isTruckType(value: unknown): value is TruckType {
  return value === "flatbed" || value === "hook";
}

export type TruckRow = {
  id: string;
  plate: string;
  type: TruckType;
  is_approved: boolean;
  is_available: boolean;
};

export function toTruckSummary(row: TruckRow): TruckSummary {
  return {
    id: row.id,
    plate: row.plate,
    type: row.type,
    isApproved: row.is_approved,
    isAvailable: row.is_available,
  };
}
