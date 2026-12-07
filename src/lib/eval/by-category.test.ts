import { describe, it, expect } from "vitest";
import { metricsByCategory, type EvalCaseResult } from "./evaluator";

function result(name: string, category: string, over: Partial<EvalCaseResult> = {}): EvalCaseResult {
  return {
    name,
    category,
    input: name,
    expectedIntent: "x",
    actualIntent: "x",
    expectedTool: null,
    actualTool: null,
    expectedEscalate: false,
    actualEscalate: false,
    intentMatch: true,
    toolMatch: true,
    escalateMatch: true,
    passed: true,
    latencyMs: 1,
    ...over,
  };
}

describe("metricsByCategory", () => {
  it("splits intent, tool and RAG per category, with null where a measure does not apply", () => {
    const results = [
      result("o1", "order_status", { expectedTool: "get_order_status", actualTool: "get_order_status" }),
      result("o2", "order_status", { expectedTool: "get_order_status", actualTool: null, toolMatch: false, passed: false }),
      result("r1", "rag", { expectedTool: "search_knowledge_base", actualTool: "search_knowledge_base" }),
      result("r2", "rag", { expectedTool: "search_knowledge_base", actualTool: "search_knowledge_base", intentMatch: false, passed: false }),
      result("u1", "unsupported"),
    ];
    const rag = {
      total: 2,
      success: 1,
      cases: [
        { name: "r1", category: "rag", success: true },
        { name: "r2", category: "rag", success: false },
      ],
    };

    const by = metricsByCategory(results, rag);
    expect(by.map((c) => c.category)).toEqual(["order_status", "rag", "unsupported"]);
    expect(by[0]).toEqual({ category: "order_status", cases: 2, passed: 1, intentAccuracy: 1, toolAccuracy: 0.5, ragSuccessRate: null });
    expect(by[1]).toEqual({ category: "rag", cases: 2, passed: 1, intentAccuracy: 0.5, toolAccuracy: 1, ragSuccessRate: 0.5 });
    expect(by[2]).toEqual({ category: "unsupported", cases: 1, passed: 1, intentAccuracy: 1, toolAccuracy: null, ragSuccessRate: null });
  });

  it("without per-case RAG results, RAG per category is null (never guessed)", () => {
    const by = metricsByCategory([result("r1", "rag", { expectedTool: "search_knowledge_base" })], { total: 1, success: 1 });
    expect(by[0].ragSuccessRate).toBeNull();
  });
});
