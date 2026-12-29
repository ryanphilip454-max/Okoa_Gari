export const kes = (amount: number) => `KES ${amount.toLocaleString("en-KE")}`;

export function formatCountdown(ms: number | null): string {
  if (ms === null) return "…";
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

export function formatClockTime(iso: string | null): string {
  if (!iso) return "not available yet";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "not available yet";
  return date.toLocaleTimeString("en-KE", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function formatRelativeTime(
  iso: string | null,
  nowMs: number | null,
): string {
  if (!iso) return "Waiting for a location update";
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed) || nowMs === null) return "Waiting for a location update";

  const seconds = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (seconds < 5) return "just now";
  if (seconds < 60) return `${seconds} seconds ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} hour${hours === 1 ? "" : "s"} ago`;
}
