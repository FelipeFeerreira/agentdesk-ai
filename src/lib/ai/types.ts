import type { z } from "zod";
import type { Customer, Organization } from "@prisma/client";

export interface ToolContext {
  orgId: string;
  organization: Organization;
  customer: Customer;
  conversationId: string;
}

export interface ToolResult {
  ok: boolean;
  data?: unknown;
  error?: string;
  /** Whether this tool result should be shown to the customer verbatim. */
  citations?: string[];
}

export type ToolDefinition = {
  name: string;
  description: string;
  sensitive?: boolean;
  schema: z.ZodTypeAny;
  execute(args: unknown, ctx: ToolContext): Promise<ToolResult>;
};

export type Intent =
  | "order_status"
  | "refund_request"
  | "refund_policy"
  | "shipping_question"
  | "pricing_question"
  | "lead_qualification"
  | "human_request"
  | "general_support"
  | "unsupported";

export interface IntentResult {
  intent: Intent;
  confidence: number;
  entities?: Record<string, string>;
}

export type StepDecision =
  | { type: "tool_call"; tool: string; args: Record<string, unknown> }
  | { type: "respond"; content: string }
  /** `reply`: optional customer-facing text; the agent's default is used otherwise. */
  | { type: "escalate"; reason: string; summary: string; reply?: string };

export interface RetrievedSource {
  chunkId: string;
  documentTitle: string;
  content: string;
  score: number;
}

export interface AgentStepInput {
  intent: IntentResult;
  customerMessage: string;
  history: { role: "customer" | "assistant" | "human"; content: string }[];
  toolResults: { tool: string; result: ToolResult }[];
  sources: RetrievedSource[];
  leadState?: Record<string, unknown>;
}

export interface LLMProvider {
  name: string;
  isDemo: boolean;
  /** Model id sent to the provider (live providers only). */
  model?: string;
  /** Accumulated token usage across calls (live providers only). */
  usage?: ProviderUsage;
  classifyIntent(message: string, history: string[]): Promise<IntentResult>;
  planStep(input: AgentStepInput): Promise<StepDecision>;
  generateResponse(input: AgentStepInput): Promise<string>;
}

/**
 * Token usage as reported by the provider's `usage` field, summed over every
 * call this provider instance made. `costUsd` is null when the model has no
 * recorded price (see lib/ai/pricing) — never a guess.
 */
export interface ProviderUsage {
  calls: number;
  promptTokens: number;
  cachedPromptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number | null;
}
