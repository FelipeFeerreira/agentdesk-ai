import { describe, it, expect, vi, afterEach } from "vitest";
import { costUsd, isDeepSeekPeak, MODEL_PRICES } from "./pricing";
import { mergeCost, summarizeCosts } from "./usage";
import { OpenAIProvider } from "./providers/openai";

// Fixed instants (UTC). 2026-12-07 is a Monday.
const MON_PEAK = new Date("2026-12-07T07:30:00Z");
const MON_OFF = new Date("2026-12-07T12:00:00Z");
const SAT_MORNING = new Date("2026-12-05T07:30:00Z");

describe("pricing", () => {
  it("every price records when and where it was checked", () => {
    for (const [model, p] of Object.entries(MODEL_PRICES)) {
      expect(p.checkedOn, model).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(p.source, model).toMatch(/^https:\/\//);
    }
  });

  it("prices gpt-4o-mini input, cached input and output separately", () => {
    // 1M uncached in ($0.15) + 1M cached ($0.075) + 1M out ($0.60)
    const c = costUsd("gpt-4o-mini", { promptTokens: 2_000_000, cachedPromptTokens: 1_000_000, completionTokens: 1_000_000 });
    expect(c).toBeCloseTo(0.825, 8);
  });

  it("prices a typical deepseek-flash support turn at peak and half off-peak", () => {
    const usage = { promptTokens: 1200, cachedPromptTokens: 800, completionTokens: 90 };
    // peak: 400 * 0.30 + 800 * 0.006 + 90 * 1.20 = 120 + 4.8 + 108 = 232.8 per 1M
    expect(costUsd("deepseek-flash", usage, MON_PEAK)).toBeCloseTo(0.0002328, 10);
    expect(costUsd("deepseek-flash", usage, MON_OFF)).toBeCloseTo(0.0001164, 10);
  });

  it("deepseek peak window is weekdays 01-04 and 06-10 UTC only", () => {
    expect(isDeepSeekPeak(MON_PEAK)).toBe(true);
    expect(isDeepSeekPeak(MON_OFF)).toBe(false);
    expect(isDeepSeekPeak(SAT_MORNING)).toBe(false);
    expect(isDeepSeekPeak(new Date("2026-12-07T04:00:00Z"))).toBe(false);
    expect(isDeepSeekPeak(new Date("2026-12-07T01:00:00Z"))).toBe(true);
  });

  it("an unknown model is not priced (null), never borrowed from another model", () => {
    expect(costUsd("some-unlisted-model", { promptTokens: 1000, completionTokens: 1000 })).toBeNull();
  });

  it("an unpriced call makes the conversation total unknown", () => {
    expect(mergeCost(0.001, 0.002)).toBeCloseTo(0.003, 10);
    expect(mergeCost(null, 0.002)).toBeNull();
    expect(mergeCost(0.001, null)).toBeNull();
  });

  it("averages cost only over measured, priced conversations", () => {
    const s = summarizeCosts([
      { llmCalls: 3, promptTokens: 1000, completionTokens: 100, costUsd: 0.0004 },
      { llmCalls: 2, promptTokens: 600, completionTokens: 100, costUsd: 0.0002 },
      { llmCalls: 1, promptTokens: 500, completionTokens: 50, costUsd: null },
      { llmCalls: 0, promptTokens: 0, completionTokens: 0, costUsd: 0 },
    ]);
    expect(s.measuredConversations).toBe(3);
    expect(s.pricedConversations).toBe(2);
    expect(s.avgCostPerConversationUsd).toBeCloseTo(0.0003, 10);
    expect(s.avgTokensPerConversation).toBe(783);
    expect(summarizeCosts([]).avgCostPerConversationUsd).toBeNull();
  });
});

describe("OpenAIProvider usage tracking (no network)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.OPENAI_MODEL;
  });

  it("sums the usage field of each response, including DeepSeek cache hits", async () => {
    process.env.OPENAI_MODEL = "deepseek-flash";
    vi.useFakeTimers();
    vi.setSystemTime(MON_OFF);
    const p = new OpenAIProvider();
    const track = (p as unknown as { trackUsage(u: unknown): void }).trackUsage.bind(p);
    track({ prompt_tokens: 1000, completion_tokens: 50, total_tokens: 1050, prompt_cache_hit_tokens: 600 });
    track({ prompt_tokens: 200, completion_tokens: 40, total_tokens: 240, prompt_tokens_details: { cached_tokens: 200 } });
    vi.useRealTimers();

    expect(p.usage).toMatchObject({ calls: 2, promptTokens: 1200, cachedPromptTokens: 800, completionTokens: 90, totalTokens: 1290 });
    expect(p.usage!.costUsd).toBeCloseTo(0.0001164, 10);
  });
});
