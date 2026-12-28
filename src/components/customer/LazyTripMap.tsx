"use client";

import dynamic from "next/dynamic";
import type { TripMapProps } from "./TripMap";
import styles from "./CustomerFlow.module.css";

const TripMap = dynamic(() => import("./TripMap"), {
  ssr: false,
  loading: () => (
    <p className={styles.loadingMap} role="status">
      Loading map…
    </p>
  ),
});

export function LazyTripMap(props: TripMapProps) {
  return <TripMap {...props} />;
}
