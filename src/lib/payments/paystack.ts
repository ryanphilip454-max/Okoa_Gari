/**
 * Server-only Paystack HTTP client for Kenya M-Pesa.
 * Test mode only: live secret keys are rejected so test code can never debit
 * a real wallet. Never log keys or full Paystack responses.
 */

const PAYSTACK_BASE_URL = "https://api.paystack.co";
const CHARGE_TIMEOUT_MS = 30000;
const VERIFY_TIMEOUT_MS = 12000;
const MAX_REASON_LENGTH = 240;

export function getPaystackTestSecret(): string | null {
  if (typeof window !== "undefined") {
    throw new Error("Paystack secret key must only be used on the server.");
  }
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (typeof secret !== "string" || !secret.startsWith("sk_test_")) {
    return null;
  }
  return secret;
}

function cleanReason(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // Strip control characters and trim so UI strings stay tidy and safe.
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.slice(0, MAX_REASON_LENGTH);
}

async function paystackFetch(
  path: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<{ http: number; json: Record<string, unknown> | null } | null> {
  const secret = getPaystackTestSecret();
  if (!secret) return null;

  try {
    const response = await fetch(`${PAYSTACK_BASE_URL}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await response.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    return {
      http: response.status,
      json:
        parsed && typeof parsed === "object"
          ? (parsed as Record<string, unknown>)
          : null,
    };
  } catch {
    // Network error or timeout: outcome at Paystack is unknown.
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export type MpesaChargeResult =
  | {
      kind: "success";
      paidAt: string | null;
    }
  | {
      kind: "pending";
      status: string;
      displayText: string | null;
    }
  | {
      /** Paystack recorded a failed transaction for this reference. */
      kind: "failed";
      reason: string;
    }
  | {
      /** Paystack rejected the request before creating any transaction. */
      kind: "rejected";
      message: string;
    }
  | {
      /** Timeout, network failure or server error: charge may still exist. */
      kind: "uncertain";
    };

export async function chargeMpesa(input: {
  email: string;
  amountKes: number;
  reference: string;
  phone: string;
}): Promise<MpesaChargeResult> {
  if (!getPaystackTestSecret()) {
    return { kind: "uncertain" };
  }

  const result = await paystackFetch(
    "/charge",
    {
      method: "POST",
      body: JSON.stringify({
        email: input.email,
        amount: Math.round(input.amountKes * 100),
        currency: "KES",
        reference: input.reference,
        mobile_money: {
          phone: input.phone,
          provider: "mpesa",
        },
      }),
    },
    CHARGE_TIMEOUT_MS,
  );

  if (!result) return { kind: "uncertain" };

  const json = result.json;
  if (!json) {
    return result.http >= 500 ? { kind: "uncertain" } : { kind: "rejected", message: "Paystack rejected the request." };
  }

  const data = isRecord(json.data) ? json.data : null;
  const topMessage = cleanReason(json.message);
  const dataStatus = data && typeof data.status === "string" ? data.status : null;

  // Only treat as success when Paystack's top-level status is true and data
  // explicitly says success. Still verified independently via Verify before use.
  if (json.status === true && dataStatus === "success") {
    return {
      kind: "success",
      paidAt: typeof data?.paid_at === "string" ? data.paid_at : null,
    };
  }

  if (json.status === true && data) {
    const reason = cleanReason(data.message) ?? cleanReason(data.gateway_response);
    if (dataStatus === "failed" || dataStatus === "abandoned") {
      return {
        kind: "failed",
        reason: reason ?? "The M-Pesa payment was declined.",
      };
    }
    return {
      kind: "pending",
      status: dataStatus ?? "pay_offline",
      displayText: cleanReason(data.display_text) ?? topMessage,
    };
  }

  // HTTP 4xx with status: false.
  if (result.http >= 400 && result.http < 500 && result.http !== 429) {
    if (data && dataStatus === "failed") {
      return {
        kind: "failed",
        reason:
          cleanReason(data.message) ??
          cleanReason(data.gateway_response) ??
          "The M-Pesa payment was declined.",
      };
    }
    if (!data) {
      return {
        kind: "rejected",
        message: "We could not start the M-Pesa prompt for that request.",
      };
    }
  }

  return { kind: "uncertain" };
}

export type VerifyTransactionResult =
  | {
      kind: "success";
      reference: string | null;
      amount: number | null;
      currency: string | null;
      paidAt: string | null;
    }
  | {
      kind: "failed";
      reason: string;
    }
  | {
      /** Non-terminal status such as pending, pay_offline or ongoing. */
      kind: "pending";
      status: string | null;
    }
  | {
      kind: "not_found";
    }
  | {
      kind: "unavailable";
    };

const TERMINAL_FAILED_STATUSES = new Set(["failed", "abandoned", "reversed"]);

export async function verifyTransaction(
  reference: string,
): Promise<VerifyTransactionResult> {
  if (!reference.trim()) return { kind: "unavailable" };
  if (!getPaystackTestSecret()) return { kind: "unavailable" };

  const result = await paystackFetch(
    `/transaction/verify/${encodeURIComponent(reference)}`,
    { method: "GET" },
    VERIFY_TIMEOUT_MS,
  );

  if (!result || !result.json) return { kind: "unavailable" };

  const { http, json } = result;
  const data = isRecord(json.data) ? json.data : null;

  if (http === 200 && json.status === true && data) {
    const status = typeof data.status === "string" ? data.status : "";
    if (status === "success") {
      return {
        kind: "success",
        reference: typeof data.reference === "string" ? data.reference : null,
        amount: typeof data.amount === "number" ? data.amount : null,
        currency: typeof data.currency === "string" ? data.currency : null,
        paidAt: typeof data.paid_at === "string" ? data.paid_at : null,
      };
    }
    if (TERMINAL_FAILED_STATUSES.has(status)) {
      return {
        kind: "failed",
        reason:
          cleanReason(data.gateway_response) ??
          cleanReason(data.message) ??
          "The M-Pesa payment did not go through.",
      };
    }
    return { kind: "pending", status: status || null };
  }

  const message = typeof json.message === "string" ? json.message.toLowerCase() : "";
  if (http === 400 && message.includes("reference not found")) {
    return { kind: "not_found" };
  }

  return { kind: "unavailable" };
}
