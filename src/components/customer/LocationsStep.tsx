"use client";

import { useState, type FormEvent } from "react";
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Location01Icon,
  Search01Icon,
} from "@hugeicons/core-free-icons";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { CUSTOMER_CONFIG } from "@/lib/customer/config";
import type { LatLng, PlacePin, PlaceSearchResult } from "@/lib/customer/types";
import { isInsideNairobi } from "@/lib/customer/validation";
import { LazyTripMap } from "./LazyTripMap";
import type { MapField } from "./TripMap";
import styles from "./CustomerFlow.module.css";

type LocationsStepProps = {
  pickup: PlacePin | null;
  dropoff: PlacePin | null;
  activeField: MapField;
  onFieldChange: (field: MapField) => void;
  onPinChange: (field: MapField, point: LatLng, label?: string) => void;
  onBack: () => void;
  onGetQuote: () => void;
  busy: boolean;
  error: string | null;
};

export function LocationsStep({
  pickup,
  dropoff,
  activeField,
  onFieldChange,
  onPinChange,
  onBack,
  onGetQuote,
  busy,
  error,
}: LocationsStepProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);

  function handleUseMyLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoError(
        "This browser does not support location sharing. Tap the map or drag the P pin to set pickup manually.",
      );
      return;
    }

    setGeoLoading(true);
    setGeoError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        onPinChange("pickup", point, "My location");
        onFieldChange("dropoff");
        checkNairobiNotice(point);
        setGeoLoading(false);
      },
      (geoFailure) => {
        if (geoFailure.code === 1) {
          setGeoError(
            "Location permission is denied. Allow location access for this site, or tap the map / drag the P pin to set pickup manually.",
          );
        } else if (geoFailure.code === 2) {
          setGeoError(
            "We could not read your location. Tap the map or drag the P pin to set pickup manually.",
          );
        } else {
          setGeoError(
            "Getting your location timed out. Tap the map or drag the P pin to set pickup manually.",
          );
        }
        setGeoLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 20_000 },
    );
  }

  function checkNairobiNotice(point: LatLng) {
    if (!isInsideNairobi(point)) {
      setGeoError(
        "Your location is outside Nairobi. Move the P pin into Nairobi, or tap the map to choose a pickup inside the city.",
      );
    }
  }

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = query.trim();
    if (term.length < 3) {
      setSearchError("Enter at least 3 letters to search for a place.");
      return;
    }

    setSearching(true);
    setSearchError(null);
    setResults([]);

    try {
      const response = await fetch(
        `/api/places/search?q=${encodeURIComponent(term)}`,
        { credentials: "same-origin" },
      );
      const data = (await response.json()) as {
        results?: PlaceSearchResult[];
        error?: string;
      };
      if (!response.ok) {
        setSearchError(
          data.error ??
            "Place search is unavailable right now. Please try again, or tap the map.",
        );
      } else {
        setResults(data.results ?? []);
        if (!data.results?.length) {
          setSearchError("No matching places found. Try another name or tap the map.");
        }
      }
    } catch {
      setSearchError(
        "Place search is unavailable right now. Please try again, or tap the map.",
      );
    } finally {
      setSearching(false);
    }
  }

  const pickupOutsideNairobi = pickup ? !isInsideNairobi(pickup) : false;

  return (
    <div className={styles.step}>
      <div className={styles.intro}>
        <h2>Pickup &amp; drop-off</h2>
        <p>
          Pickup must be inside Nairobi ({CUSTOMER_CONFIG.NAIROBI_BOUNDS.minLat} to{" "}
          {CUSTOMER_CONFIG.NAIROBI_BOUNDS.maxLat},{" "}
          {CUSTOMER_CONFIG.NAIROBI_BOUNDS.minLng} to{" "}
          {CUSTOMER_CONFIG.NAIROBI_BOUNDS.maxLng}).
        </p>
      </div>

      <div className={styles.segmented} role="group" aria-label="Map pin to set">
        <Button
          type="button"
          variant={activeField === "pickup" ? "primary" : "secondary"}
          onClick={() => onFieldChange("pickup")}
          aria-pressed={activeField === "pickup"}
        >
          Set pickup
        </Button>
        <Button
          type="button"
          variant={activeField === "dropoff" ? "primary" : "secondary"}
          onClick={() => onFieldChange("dropoff")}
          aria-pressed={activeField === "dropoff"}
        >
          Set drop-off
        </Button>
      </div>

      <LazyTripMap
        pickup={pickup}
        dropoff={dropoff}
        route={[]}
        activeField={activeField}
        onMapClick={(point) => onPinChange(activeField, point)}
        onMarkerDrag={onPinChange}
      />

      <div className={styles.actionRow}>
        <Button
          type="button"
          variant="secondary"
          leadingIcon={Location01Icon}
          loading={geoLoading}
          loadingText="Reading your location"
          onClick={handleUseMyLocation}
        >
          Use my location
        </Button>
      </div>

      {geoError ? (
        <p className={styles.notice} role="status">
          {geoError}
        </p>
      ) : null}
      {pickupOutsideNairobi ? (
        <p className={styles.error} role="alert">
          Move the pickup pin inside Nairobi before getting a quote.
        </p>
      ) : null}

      <div className={styles.pinReadout}>
        <p>
          <strong>Pickup:</strong> {pickup ? pickup.label : "Not set yet"}
        </p>
        <p>
          <strong>Drop-off:</strong> {dropoff ? dropoff.label : "Not set yet"}
        </p>
      </div>

      <form className={styles.searchForm} onSubmit={handleSearch}>
        <Input
          label="Search drop-off"
          name="place"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="e.g. Westlands, JKIA, Thika Road"
          hint="Search runs only when you press Search. You can also tap the map."
          error={searchError ?? undefined}
          autoComplete="off"
          maxLength={120}
        />
        <Button
          type="submit"
          variant="secondary"
          leadingIcon={Search01Icon}
          loading={searching}
          loadingText="Searching"
        >
          Search
        </Button>
      </form>

      {results.length ? (
        <ul className={styles.results}>
          {results.map((result) => (
            <li key={result.id}>
              <Button
                type="button"
                variant="ghost"
                fullWidth
                onClick={() => {
                  onPinChange("dropoff", { lat: result.lat, lng: result.lng }, result.label);
                  setResults([]);
                  setSearchError(null);
                  onFieldChange("dropoff");
                }}
              >
                <span className={styles.resultLabel}>{result.label}</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      <div className={styles.stepActions}>
        <Button
          type="button"
          variant="secondary"
          leadingIcon={ArrowLeft01Icon}
          onClick={onBack}
        >
          Back
        </Button>
        <Button
          type="button"
          trailingIcon={ArrowRight01Icon}
          disabled={!pickup || !dropoff || pickupOutsideNairobi}
          loading={busy}
          loadingText="Calculating quote"
          onClick={onGetQuote}
        >
          Get quote
        </Button>
      </div>
    </div>
  );
}
