"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const GEO_TIMEOUT_MS = 10_000;
const MAX_LOCATION_AGE_MS = 5_000;

export const DRIVER_ACTIVE_LOCATION_INTERVAL_MS = 10_000;
export const DRIVER_IDLE_LOCATION_INTERVAL_MS = 30_000;
export const CUSTOMER_TRACKING_LOCATION_INTERVAL_MS = 10_000;

type WakeLockSentinelLike = {
  release: () => Promise<void>;
};

type NavigatorWithWakeLock = Navigator & {
  wakeLock?: {
    request: (type: "screen") => Promise<WakeLockSentinelLike>;
  };
};

type GeoFailure = { kind: "unsupported" } | { kind: "position"; code: number };

function readPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject({ kind: "unsupported" } satisfies GeoFailure);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      resolve,
      (error) => reject({ kind: "position", code: error.code } satisfies GeoFailure),
      {
        enableHighAccuracy: true,
        timeout: GEO_TIMEOUT_MS,
        maximumAge: MAX_LOCATION_AGE_MS,
      },
    );
  });
}

function getGeoCode(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "number") return code;
  }
  return undefined;
}

export function isPermissionDenied(error: unknown): boolean {
  return getGeoCode(error) === 1;
}

export function describeGeoError(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "kind" in error &&
    (error as { kind?: unknown }).kind === "unsupported"
  ) {
    return "This browser does not support location sharing. Use a browser with geolocation enabled.";
  }

  switch (getGeoCode(error)) {
    case 1:
      return "Location permission is denied. Allow location access for this site in your browser settings, then reload the page.";
    case 2:
      return "We could not read your location. Make sure location services are turned on, then try again.";
    case 3:
      return "Getting your location timed out. Please try again.";
    default:
      return "We could not read your location. Please try again.";
  }
}

export type LiveLocationStatus = "idle" | "sharing" | "blocked" | "error";

/**
 * Shares the browser's location through the restricted update_my_location RPC
 * while enabled, keeps the screen awake where Wake Lock is supported, and
 * re-sends on tab visibility so tracking stays fresh.
 */
export function useLiveLocation({
  enabled,
  intervalMs,
  onPermissionDenied,
  paused = false,
}: {
  enabled: boolean;
  intervalMs: number;
  onPermissionDenied?: () => void;
  /** When true, real GPS reads and update_my_location writes are paused. */
  paused?: boolean;
}) {
  const [status, setStatus] = useState<LiveLocationStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const deniedHandler = useRef(onPermissionDenied);
  const inFlight = useRef(false);

  useEffect(() => {
    deniedHandler.current = onPermissionDenied;
  }, [onPermissionDenied]);

  useEffect(() => {
    if (
      !enabled ||
      paused ||
      typeof navigator === "undefined" ||
      !navigator.geolocation
    ) {
      return;
    }

    let active = true;
    let timer: ReturnType<typeof setInterval> | null = null;
    let wakeLock: WakeLockSentinelLike | null = null;
    const supabase = createClient();

    async function requestWakeLock() {
      const wakeLockApi = (navigator as NavigatorWithWakeLock).wakeLock;
      if (!wakeLockApi?.request || !active || wakeLock) return;

      try {
        if (document.visibilityState === "visible") {
          wakeLock = await wakeLockApi.request("screen");
        }
      } catch {
        // Wake Lock is optional; the page-open guidance covers unsupported cases.
      }
    }

    async function releaseWakeLock() {
      const current = wakeLock;
      wakeLock = null;
      if (current) {
        try {
          await current.release();
        } catch {
          // Ignore release failures.
        }
      }
    }

    async function updateLocation() {
      if (!active || inFlight.current) return;
      inFlight.current = true;

      try {
        const position = await readPosition();
        if (!active) return;

        const { error: rpcError } = await supabase.rpc("update_my_location", {
          p_lat: position.coords.latitude,
          p_lng: position.coords.longitude,
        });
        if (!active) return;

        if (rpcError) {
          setStatus("error");
          setMessage(
            `We could not update your location. We will try again in ${Math.round(intervalMs / 1000)} seconds.`,
          );
        } else {
          setStatus("sharing");
          setMessage(null);
        }
      } catch (caught) {
        if (!active) return;

        if (isPermissionDenied(caught)) {
          active = false;
          if (timer) clearInterval(timer);
          await releaseWakeLock();
          setStatus("blocked");
          setMessage(describeGeoError(caught));
          deniedHandler.current?.();
        } else {
          setStatus("error");
          setMessage(describeGeoError(caught));
        }
      } finally {
        inFlight.current = false;
      }
    }

    void updateLocation();
    timer = setInterval(() => void updateLocation(), intervalMs);
    void requestWakeLock();

    const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        active = false;
        if (timer) clearInterval(timer);
        void releaseWakeLock();
      }
    });

    function onVisibilityChange() {
      if (!active) return;
      if (document.visibilityState === "visible") {
        void requestWakeLock();
        void updateLocation();
      } else {
        void releaseWakeLock();
      }
    }

    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      active = false;
      if (timer) clearInterval(timer);
      authSub.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      void releaseWakeLock();
    };
  }, [enabled, intervalMs, paused]);

  // Use window (not navigator) for the environment check: Node 24 defines a
  // global navigator object without geolocation, which would make SSR render
  // the unsupported message that browsers do not render during hydration.
  const unsupported =
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    !navigator.geolocation;

  return {
    status: (enabled && !paused ? status : "idle") as LiveLocationStatus,
    message: !enabled || paused
      ? unsupported
        ? "This browser does not support location sharing."
        : null
      : message,
  };
}

