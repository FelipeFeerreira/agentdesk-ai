import { describe, it, expect } from "vitest";
import { buildLiveReport, byCategory, redactError } from "./live-report";
import type { EvalCaseResult } from "./evaluator";

function result(name: string, category: string, passed: boolean): EvalCaseResult {
  return {
    name, category, input: `input ${name}`,
    expectedIntent: "order_status", actualIntent: passed ? "order_status" : "general_support",
    expectedTool: "get_order_status", actualTool: passed ? "get_order_status" : "search_knowledge_base",
    expectedEscalate: false, actualEscalate: false,
    intentMatch: passed, toolMatch: passed, escalateMatch: true, passed, latencyMs: 900,
  };
}

const base = {
  model: "deepseek-flash",
  baseUrlHost: "api.deepseek.com",
  startedAt: new Date("2026-12-08T12:00:00Z"),
  finishedAt: new Date("2026-12-08T12:03:00Z"),
  gitCommit: "abc1234",
  pricingSource: "https://api-docs.deepseek.com/quick_start/pricing",
};

describe("live evaluation report (no network)", () => {
  it("counts passed, failed and errored per category", () => {
    const rows = byCategory(
      [result("a", "order_status", true), result("b", "order_status", false), result("c", "refund_policy", true)],
      [{ name: "d", category: "refund_policy", input: "x", error: "timeout" }],
    );
    expect(rows).toEqual([
      { category: "order_status", total: 2, passed: 1, failed: 1, errored: 0 },
      { category: "refund_policy", total: 2, passed: 1, failed: 0, errored: 1 },
    ]);
  });

  it("writes model, date, score, failures and measured cost", () => {
    const md = buildLiveReport({
      ...base,
      totalCases: 3,
      results: [result("a", "order_status", true), result("b", "order_status", false)],
      errors: [{ name: "c", category: "pricing_question", input: "x", error: "ECONNRESET" }],
      usage: { calls: 4, promptTokens: 2000, cachedPromptTokens: 500, completionTokens: 120, totalTokens: 2120, costUsd: 0.000612 },
    });
    expect(md).toContain("`deepseek-flash`");
    expect(md).toContain("2026-12-08T12:00:00.000Z");
    expect(md).toContain("**1/3**");
    expect(md).toContain("| Errored (no answer: network/API) | 1 |");
    expect(md).toContain("US$ 0.000612");
    expect(md).toContain("| b | input b |");
    expect(md).toContain("ECONNRESET");
  });

  it("says 'not priced' instead of inventing a cost", () => {
    const md = buildLiveReport({ ...base, model: "x-model", pricingSource: null, totalCases: 1, results: [result("a", "order_status", true)], errors: [], usage: { calls: 2, promptTokens: 10, cachedPromptTokens: 0, completionTokens: 5, totalTokens: 15, costUsd: null } });
    expect(md).toContain("not priced");
  });

  it("redacts anything that looks like a key from error text", () => {
    expect(redactError("401 Incorrect API key provided: sk-abcdefghijklmnop1234")).not.toContain("abcdefghijklmnop");
    expect(redactError("Authorization: Bearer abc.def.ghi")).toContain("[REDACTED]");
  });
});
