// ADR-005 model mapping and price table. Source: docs/research/claude-api.md (models overview,
// retrieved 2026-12-14). Prices are USD per million tokens, which equals micro-USD per token.
export const MODEL_IDS = { opus: "claude-opus-5-5", sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" } as const;
export type ModelAlias = keyof typeof MODEL_IDS;

interface Price {
  input: number;
  output: number;
}
// Haiku 5.5 is listed "from 0.10 / 0.50"; the higher end is not documented, so its recorded cost is a lower bound.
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

// Cache writes are priced at 1.25x input (ASSUMPTION: not in the research doc; conservative) and cache reads at
// 10% of input (research doc: 10%, or 5% on Opus/Sonnet 5.5; 10% is used so the budget errs on the safe side).
export function costMicroUsd(model: string, u: Usage): number {
  const p = PRICES_USD_PER_MTOK[model] ?? PRICES_USD_PER_MTOK["claude-opus-5-5"];
  const raw =
    u.input_tokens * p.input +
    u.output_tokens * p.output +
    (u.cache_creation_input_tokens ?? 0) * p.input * 1.25 +
    (u.cache_read_input_tokens ?? 0) * p.input * 0.1;
  return Math.ceil(raw);
}

/** Worst-case cost of one call before it is made (all input uncached, full max_tokens output). */
export function estimateMaxCostMicroUsd(model: string, inputChars: number, maxTokens: number): number {
  const approxInputTokens = Math.ceil(inputChars / 3); // conservative chars→tokens ratio
  return costMicroUsd(model, { input_tokens: approxInputTokens, output_tokens: maxTokens, cache_creation_input_tokens: 0 }) ;
}
