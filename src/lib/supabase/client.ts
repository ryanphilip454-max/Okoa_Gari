import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseEnv } from "./env";

export function createClient() {
  const { url, publishableKey } = getSupabaseEnv();
  const client = createBrowserClient(url, publishableKey);

  // Realtime websocket channels do not read the cookie-managed session token
  // automatically, so push the session JWT and keep it fresh on token changes.
  void client.auth.getSession().then(({ data }) => {
    void client.realtime.setAuth(data.session?.access_token ?? null);
  });

  client.auth.onAuthStateChange((event, session) => {
    if (session?.access_token) {
      void client.realtime.setAuth(session.access_token);
    } else if (event === "SIGNED_OUT") {
      void client.realtime.setAuth(null);
    }
  });

  return client;
}
