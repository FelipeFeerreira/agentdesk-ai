import { DemoProvider } from "./demo";
import { OpenAIProvider } from "./openai";
import type { LLMProvider } from "../types";
import { isDemoMode } from "@/lib/security/mode";

let cachedDemo: LLMProvider | null = null;

/**
 * Returns the active LLM provider.
 *
 *  - demo mode        → deterministic DemoProvider (no network, stateless, shared);
 *  - connected mode   → a NEW OpenAIProvider per call when OPENAI_API_KEY is set.
 *    A fresh instance per customer message means the token usage it collects
 *    belongs to exactly that message, even under concurrent requests;
 *  - connected mode without a key → explicit error (never a silent demo fallback).
 */
export function getLLMProvider(): LLMProvider {
  if (isDemoMode()) {
    cachedDemo ??= new DemoProvider();
    return cachedDemo;
  }
  if (process.env.OPENAI_API_KEY) {
    return new OpenAIProvider();
  }
  throw new Error(
    "Connected mode (DEMO_MODE=false) requires OPENAI_API_KEY. Set it, or run with DEMO_MODE=true.",
  );
}

export function getLLMProviderForTest(provider?: LLMProvider): LLMProvider {
  return provider ?? new DemoProvider();
}

export { DemoProvider } from "./demo";
export { OpenAIProvider } from "./openai";
export type { LLMProvider } from "../types";
