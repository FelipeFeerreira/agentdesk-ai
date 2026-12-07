/**
 * LLM token prices used to turn MEASURED token usage (the `usage` block every
 * chat-completions response returns) into US$. No extra request is ever made
 * to the provider to measure cost.
 *
 * Prices are USD per 1M tokens. Keep the date and source with every entry and
 * re-check them before quoting a number: providers change prices.
 *
 * A model that is not listed has NO price: its cost is reported as `null`
 * ("not priced") instead of borrowing another model's rate.
 */

export interface ModelPrice {
  /** Input tokens that missed the provider's prompt cache. */
  inputPerM: number;
  /** Input tokens served from the provider's prompt cache. */
  cachedInputPerM: number;
  outputPerM: number;
  /** Optional time-of-day multiplier (e.g. DeepSeek off-peak = 0.5). */
  multiplierAt?: (at: Date) => number;
  checkedOn: string;
  source: string;
}

/**
 * DeepSeek peak hours (UTC): 01:00–04:00 and 06:00–10:00, Monday–Friday.
 * Every other hour is off-peak at half price. Chinese public holidays are also
 * off-peak but are NOT modelled here, so cost on those days is overstated
 * (never understated).
 */
export function isDeepSeekPeak(at: Date): boolean {
  const day = at.getUTCDay(); // 0 = Sunday
  if (day === 0 || day === 6) return false;
  const h = at.getUTCHours();
  return (h >= 1 && h < 4) || (h >= 6 && h < 10);
}

const deepseekOffPeak = (at: Date) => (isDeepSeekPeak(at) ? 1 : 0.5);

export const MODEL_PRICES: Record<string, ModelPrice> = {
  // DeepSeek-V4.1-Flash. Peak prices below; off-peak is half.
  // Legacy alias "deepseek-v4-flash" is served and billed as deepseek-flash.
  "deepseek-flash": {
    inputPerM: 0.3,
    cachedInputPerM: 0.006,
    outputPerM: 1.2,
    multiplierAt: deepseekOffPeak,
    checkedOn: "2026-12-07",
    source: "https://api-docs.deepseek.com/quick_start/pricing",
  },
  "deepseek-v4-flash": {
    inputPerM: 0.3,
    cachedInputPerM: 0.006,
    outputPerM: 1.2,
    multiplierAt: deepseekOffPeak,
    checkedOn: "2026-12-07",
    source: "https://api-docs.deepseek.com/quick_start/pricing",
  },
  // OpenAI standard tier.
  "gpt-4o-mini": {
    inputPerM: 0.15,
    cachedInputPerM: 0.075,
    outputPerM: 0.6,
    checkedOn: "2026-12-07",
    source: "https://developers.openai.com/api/docs/pricing",
  },
};

export interface TokenUsage {
  promptTokens: number;
  /** Subset of promptTokens served from the prompt cache. */
  cachedPromptTokens?: number;
  completionTokens: number;
}

/** US$ for one call, or null when the model has no recorded price. */
export function costUsd(model: string, usage: TokenUsage, at: Date = new Date()): number | null {
  const price = MODEL_PRICES[model];
  if (!price) return null;
  const cached = Math.min(usage.cachedPromptTokens ?? 0, usage.promptTokens);
  const uncached = usage.promptTokens - cached;
  const raw =
    (uncached * price.inputPerM + cached * price.cachedInputPerM + usage.completionTokens * price.outputPerM) /
    1_000_000;
  const multiplier = price.multiplierAt ? price.multiplierAt(at) : 1;
  return roundUsd(raw * multiplier);
}

export function roundUsd(n: number): number {
  return Math.round(n * 1e8) / 1e8;
}
