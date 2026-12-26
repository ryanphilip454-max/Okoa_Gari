const STANDARD_PLATE = /^K[A-Z]{2}[0-9]{3}[A-Z]$/;
const TOW_TRUCK_PLATE = /^KT[0-9]{4}$/;

export type PlateResult =
  | { ok: true; plate: string }
  | { ok: false; error: string };

/** Uppercase and remove spacing/hyphens so " kda-123 a " becomes "KDA123A". */
export function normalizePlate(input: string): string {
  return input.toUpperCase().replace(/[\s-]+/g, "");
}

/**
 * Validate Kenyan registration plates and return the canonical spaced form.
 * Accepts the standard LLL NNNL series (e.g. KDA 123A, KEA 001A) and the
 * green tow-truck series KT NNNN (Traffic Act (Registration Plates) Rules).
 */
export function validateKenyanPlate(input: string): PlateResult {
  const compact = normalizePlate(input.trim());

  if (!compact) {
    return { ok: false, error: "Enter the truck's number plate." };
  }

  if (STANDARD_PLATE.test(compact)) {
    return { ok: true, plate: `${compact.slice(0, 3)} ${compact.slice(3)}` };
  }

  if (TOW_TRUCK_PLATE.test(compact)) {
    return { ok: true, plate: `${compact.slice(0, 2)} ${compact.slice(2)}` };
  }

  return {
    ok: false,
    error:
      "Enter a valid Kenyan number plate, for example KDA 123A or KT 1234.",
  };
}
