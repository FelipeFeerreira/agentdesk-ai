import { prisma } from "@/lib/db";
import type { LLMProvider } from "./types";
import { roundUsd } from "./pricing";

/**
 * Add the token usage one provider instance collected while handling a
 * message to its conversation. Called once per customer message; a no-op for
 * the offline demo provider (it reports no usage).
 */
export async function recordConversationUsage(
  conversationId: string,
  provider: LLMProvider | undefined,
): Promise<void> {
  const u = provider?.usage;
  if (!provider || !u || u.calls === 0) return;
  try {
    await prisma.$transaction(async (tx) => {
      const current = await tx.conversation.findUnique({
        where: { id: conversationId },
        select: { costUsd: true },
      });
      if (!current) return;
      await tx.conversation.update({
        where: { id: conversationId },
        data: {
          llmModel: provider.model ?? provider.name,
          llmCalls: { increment: u.calls },
          promptTokens: { increment: u.promptTokens },
          completionTokens: { increment: u.completionTokens },
          // Unknown stays unknown: an unpriced call makes the total null.
          costUsd: mergeCost(current.costUsd, u.costUsd),
        },
      });
    });
  } catch (e) {
    // Usage accounting must never break the customer reply.
    console.error("[usage] failed to record conversation usage:", e);
  }
}

export function mergeCost(existing: number | null, added: number | null): number | null {
  if (existing === null || added === null) return null;
  return roundUsd(existing + added);
}

export interface CostSummary {
  /** Conversations with at least one measured LLM call. */
  measuredConversations: number;
  /** Of those, how many have a known price. */
  pricedConversations: number;
  totalCostUsd: number;
  /** null when nothing priced has been measured yet. */
  avgCostPerConversationUsd: number | null;
  avgTokensPerConversation: number | null;
}

/** Pure aggregation, unit-tested; the query lives in lib/queries/overview. */
export function summarizeCosts(
  rows: { llmCalls: number; promptTokens: number; completionTokens: number; costUsd: number | null }[],
): CostSummary {
  const measured = rows.filter((r) => r.llmCalls > 0);
  const priced = measured.filter((r) => r.costUsd !== null);
  const totalCostUsd = roundUsd(priced.reduce((s, r) => s + (r.costUsd ?? 0), 0));
  const tokens = measured.reduce((s, r) => s + r.promptTokens + r.completionTokens, 0);
  return {
    measuredConversations: measured.length,
    pricedConversations: priced.length,
    totalCostUsd,
    avgCostPerConversationUsd: priced.length > 0 ? roundUsd(totalCostUsd / priced.length) : null,
    avgTokensPerConversation: measured.length > 0 ? Math.round(tokens / measured.length) : null,
  };
}
