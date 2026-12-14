// Price table, USD per million tokens (= micro-USD per token). Source: docs/research/claude-api.md (models overview).
// Haiku 5.5 is listed "from 0.10 / 0.50", so its recorded cost is a lower bound. Unknown models are priced as Opus (safe side).
interface Price { input: number; output: number }
export const PRICES_USD_PER_MTOK: Record<string, Price> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};
export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
}
// Cache writes 1.25x input (ASSUMPTION, not in the research doc; conservative); cache reads 10% of input (doc: 10%, 5% on Sonnet/Opus 5.5).
export function costMicroUsd(model: string, u: Usage): number {
  const p = PRICES_USD_PER_MTOK[model] ?? PRICES_USD_PER_MTOK["claude-opus-5-5"];
  const raw =
    u.input_tokens * p.input +
    u.output_tokens * p.output +
    (u.cache_creation_input_tokens ?? 0) * p.input * 1.25 +
    (u.cache_read_input_tokens ?? 0) * p.input * 0.1;
  return Math.ceil(raw);
}
