/**
 * Normalizes a Kenyan mobile number to +254 E.164 format.
 * Accepts +2547XXXXXXXX, 2547XXXXXXXX, 07XXXXXXXX, or 7XXXXXXXX
 * (and the 01XXXXXXXX equivalents).
 */
export function normalizeKenyanPhone(value: string): string | null {
  const compact = value.trim().replace(/[\s\-()]/g, "");

  if (/^\+254[71]\d{8}$/.test(compact)) {
    return compact;
  }

  if (/^254[71]\d{8}$/.test(compact)) {
    return `+${compact}`;
  }

  if (/^0[71]\d{8}$/.test(compact)) {
    return `+254${compact.slice(1)}`;
  }

  if (/^[71]\d{8}$/.test(compact)) {
    return `+254${compact}`;
  }

  return null;
}
