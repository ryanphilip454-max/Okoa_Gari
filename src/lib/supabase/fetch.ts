const SUPABASE_FETCH_TIMEOUT_MS = 12_000;

/**
 * fetch wrapper for server-side Supabase clients. Without an explicit timeout,
 * a stalled connection to Supabase can hang a Server Action (or proxy request)
 * for minutes (undici's default headers timeout is 300s), tying up browser
 * connections to our origin. Combining with the caller's signal preserves any
 * upstream cancellation.
 */
export function supabaseServerFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const timeoutSignal = AbortSignal.timeout(SUPABASE_FETCH_TIMEOUT_MS);
  const signal = init?.signal
    ? AbortSignal.any([init.signal, timeoutSignal])
    : timeoutSignal;

  return fetch(input, { ...init, signal });
}
