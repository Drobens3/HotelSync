// Server-only configuration for the hotel operations agent runtime (Team B). Values come from Netlify
// environment variables. ANTHROPIC_API_URL exists ONLY so tests can point the code at a local MOCK server;
// production leaves it unset.
import { aiDisabledReason, apiBaseUrl, readEnv } from "../aiGate.ts";

export interface AnthropicConfig {
  apiKey: string;
  baseUrl: string;
}
/** Null unless live AI is switched on (AI_LIVE_ENABLED=true), a key is set and usage signing is configured. */
export function getAnthropicConfig(): AnthropicConfig | null {
  const apiKey = readEnv("ANTHROPIC_API_KEY");
  if (!apiKey || aiDisabledReason() !== null) return null;
  return { apiKey, baseUrl: apiBaseUrl("ANTHROPIC_API_URL", "https://api.anthropic.com") };
}

export const DEFAULT_HOTEL_BUDGET_CENTS = 25; // owner decision 2026-12-14: $0.25/day (ADR-013)
/** Daily budget for hotel agents in whole cents (AI_DAILY_BUDGET_CENTS_HOTEL_AGENTS). Invalid values fall back to the default. */
export function getHotelBudgetCents(): number {
  const raw = readEnv("AI_DAILY_BUDGET_CENTS_HOTEL_AGENTS");
  if (raw === undefined) return DEFAULT_HOTEL_BUDGET_CENTS;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 10_000_000 ? n : DEFAULT_HOTEL_BUDGET_CENTS;
}
/** 1 cent = 10,000 USD micros. */
export const centsToMicros = (cents: number) => cents * 10_000;

export const DEFAULT_PLATFORM_HOTEL_BUDGET_CENTS = 25; // owner decision 2026-12-14: total for ALL hotels together
/** Platform-wide daily cap for hotel agents across every organization (AI_PLATFORM_DAILY_BUDGET_CENTS_HOTEL_AGENTS). */
export function getPlatformHotelBudgetCents(): number {
  const raw = readEnv("AI_PLATFORM_DAILY_BUDGET_CENTS_HOTEL_AGENTS");
  if (raw === undefined) return DEFAULT_PLATFORM_HOTEL_BUDGET_CENTS;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 10_000_000 ? n : DEFAULT_PLATFORM_HOTEL_BUDGET_CENTS;
}
