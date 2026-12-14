import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Only the public project URL and the publishable key may reach the browser.
// No secret / service-role key is ever used here.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const isConfigured = Boolean(url && key);

// When not configured, main.tsx renders a configuration error screen and nothing touches this
// client, so the cast below is never dereferenced.
export const supabase: SupabaseClient = isConfigured
  ? createClient(url as string, key as string, {
      auth: {
        flowType: "pkce",
        persistSession: true,
        autoRefreshToken: true,
        // /auth/callback exchanges the ?code= itself so errors can be shown and
        // React StrictMode cannot trigger a double exchange.
        detectSessionInUrl: false,
      },
    })
  : (null as unknown as SupabaseClient);
