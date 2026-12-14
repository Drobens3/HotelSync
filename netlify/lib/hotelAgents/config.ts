// Server-only configuration for the hotel operations agent runtime (Team B). Values come from Netlify
// environment variables. ANTHROPIC_API_URL exists ONLY so tests can point the code at a local MOCK server;
// production leaves it unset.
function readEnv(name: string): string | undefined {
  const fromNetlify = (globalThis as { Netlify?: { env?: { get(k: string): string | undefined } } }).Netlify?.env?.get(name);
  const value = fromNetlify ?? process.env[name];
  return value && value.trim() !== "" ? value.trim() : undefined;
}

export interface AnthropicConfig {
  apiKey: string;
  baseUrl: string;
}
export function getAnthropicConfig(): AnthropicConfig | null {
  const apiKey = readEnv("ANTHROPIC_API_KEY");
  if (!apiKey) return null;
  return { apiKey, baseUrl: readEnv("ANTHROPIC_API_URL") ?? "https://api.anthropic.com" };
}

export const DEFAULT_HOTEL_BUDGET_CENTS = 200; // ADR-013 proposal: $2/day
/** Daily budget for hotel agents in whole cents (AI_DAILY_BUDGET_CENTS_HOTEL_AGENTS). Invalid values fall back to the default. */
export function getHotelBudgetCents(): number {
  const raw = readEnv("AI_DAILY_BUDGET_CENTS_HOTEL_AGENTS");
  if (raw === undefined) return DEFAULT_HOTEL_BUDGET_CENTS;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 10_000_000 ? n : DEFAULT_HOTEL_BUDGET_CENTS;
}
/** 1 cent = 10,000 USD micros. */
export const centsToMicros = (cents: number) => cents * 10_000;
