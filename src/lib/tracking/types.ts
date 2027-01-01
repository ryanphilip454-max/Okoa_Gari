/** Leaflet coordinate pair: [lat, lng]. */
export type RoutePoint = [number, number];

export type CurrentLeg = "to_pickup" | "to_dropoff" | "none";

export function currentLegForStatus(status: string | undefined): CurrentLeg {
  if (status === "accepted" || status === "on_the_way") return "to_pickup";
  if (status === "towing") return "to_dropoff";
  return "none";
}
