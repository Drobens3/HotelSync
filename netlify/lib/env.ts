// Server-side configuration. Reads ONLY the Supabase URL and PUBLISHABLE key (ADR-011:
// no Supabase secret/service-role key exists in this application's runtime).
// Values are set in the Netlify UI; variables in netlify.toml do not reach Functions.
import { HttpError } from "./http.ts";

function readEnv(name: string): string | undefined {
  const fromNetlify = (globalThis as { Netlify?: { env?: { get(k: string): string | undefined } } }).Netlify?.env?.get(name);
  const value = fromNetlify ?? process.env[name];
  return value && value.trim() !== "" ? value.trim() : undefined;
}

export interface SupabaseEnv {
  url: string;
  publishableKey: string;
}

export function getSupabaseEnv(): SupabaseEnv {
  const url = readEnv("SUPABASE_URL");
  const publishableKey = readEnv("SUPABASE_PUBLISHABLE_KEY");
  if (!url || !publishableKey) {
    // Do not reveal which variable is missing to callers; the log names it.
    console.error(
      `config_error: missing ${[!url && "SUPABASE_URL", !publishableKey && "SUPABASE_PUBLISHABLE_KEY"].filter(Boolean).join(", ")}`,
    );
    throw new HttpError(500, "config_error", "Server configuration error");
  }
  return { url, publishableKey };
}

/**
 * Optional Open-Meteo commercial API key. Absent => the free endpoint (non-commercial use only).
 * Server-side only; never VITE_-prefixed, never logged, never returned to a client.
 */
export function getOpenMeteoApiKey(): string | undefined {
  return readEnv("OPEN_METEO_API_KEY");
}
