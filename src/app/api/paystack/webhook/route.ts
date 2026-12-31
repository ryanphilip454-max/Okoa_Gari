import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPaystackTestSecret } from "@/lib/payments/paystack";
import { confirmPaymentByReference } from "@/lib/payments/service";
import { revalidatePath } from "next/cache";

function isValidSignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature || !/^[0-9a-f]{128}$/i.test(signature)) return false;

  const expectedHex = createHmac("sha512", secret)
    .update(rawBody, "utf8")
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "hex");
  const givenBuf = Buffer.from(signature.toLowerCase(), "hex");
  if (expectedBuf.length !== givenBuf.length) return false;

  try {
    return timingSafeEqual(expectedBuf, givenBuf);
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const secret = getPaystackTestSecret();
  if (!secret) {
    return NextResponse.json(
      { received: false },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  // Raw body must be read as text for HMAC verification, before JSON parsing.
  const rawBody = await request.text();
  const signature = request.headers.get("x-paystack-signature");

  if (!isValidSignature(rawBody, signature, secret)) {
    return NextResponse.json(
      { received: false },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { received: false },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (
    payload &&
    typeof payload === "object" &&
    (payload as { event?: unknown }).event === "charge.success"
  ) {
    const data = (payload as { data?: unknown }).data;
    const reference =
      data && typeof data === "object"
        ? (data as { reference?: unknown }).reference
        : null;

    if (typeof reference === "string" && reference.trim()) {
      // Process synchronously (not Next `after`, which is best-effort and not
      // retried, so unsuitable for payments). Confirmation is idempotent, so
      // repeated webhooks for an already-finished payment return immediately.
      try {
        const result = await confirmPaymentByReference(
          createAdminClient(),
          reference.trim(),
        );
        if (result.found) {
          revalidatePath("/customer");
          revalidatePath("/customer/payments");
          revalidatePath(`/customer/receipts/${result.requestId}`);
          revalidatePath("/driver");
          revalidatePath("/driver/payments");
        }
      } catch (error) {
        // Log only an error class name — never secrets, bodies or full responses.
        // Polling also reconciles pending payments independently.
        console.error(
          "[paystack webhook] confirmation error",
          error instanceof Error ? error.name : "UnknownError",
        );
      }
    }
  }

  return NextResponse.json(
    { received: true },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
