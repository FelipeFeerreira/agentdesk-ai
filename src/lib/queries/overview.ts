import { prisma } from "@/lib/db";
import { summarizeCosts } from "@/lib/ai/usage";

export async function getOverviewMetrics(orgId: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

  const [
    conversationsToday,
    totalConversations,
    resolvedConversations,
    humanEscalations,
    qualifiedLeads,
    openTickets,
    failedWorkflows,
    needsReview,
    avgToolDuration,
    usageRows,
  ] = await Promise.all([
    prisma.conversation.count({ where: { orgId, createdAt: { gte: today } } }),
    prisma.conversation.count({ where: { orgId } }),
    prisma.conversation.count({ where: { orgId, status: "RESOLVED" } }),
    prisma.escalation.count({ where: { orgId, status: { in: ["OPEN", "APPROVED"] } } }),
    prisma.lead.count({ where: { orgId, status: "QUALIFIED" } }),
    prisma.ticket.count({ where: { orgId, status: { in: ["OPEN", "IN_PROGRESS", "PENDING"] } } }),
    prisma.workflowRun.count({ where: { orgId, status: { in: ["FAILED", "DEAD"] } } }),
    prisma.conversation.count({ where: { orgId, status: "NEEDS_HUMAN_REVIEW" } }),
    prisma.toolCall.aggregate({
      where: { conversation: { orgId } },
      _avg: { durationMs: true },
    }),
    // Measured usage only: conversations whose provider reported token usage.
    prisma.conversation.findMany({
      where: { orgId, llmCalls: { gt: 0 }, createdAt: { gte: startOfMonth } },
      select: { llmCalls: true, promptTokens: true, completionTokens: true, costUsd: true },
    }),
  ]);

  const aiResolutionRate =
    totalConversations > 0
      ? Math.round((resolvedConversations / totalConversations) * 100)
      : 0;

  // Real cost per conversation this month, from token usage the provider
  // returned and the documented prices in lib/ai/pricing. Null until at least
  // one priced live conversation exists (the offline demo uses no tokens).
  const cost = summarizeCosts(usageRows);

  return {
    conversationsToday,
    totalConversations,
    aiResolutionRate,
    humanEscalations,
    qualifiedLeads,
    openTickets,
    failedWorkflows,
    needsReview,
    averageResponseMs: Math.round(avgToolDuration._avg.durationMs ?? 0),
    cost,
  };
}

export async function getConversationStatusBreakdown(orgId: string) {
  const statuses = [
    "AI_ACTIVE",
    "NEEDS_HUMAN_REVIEW",
    "ESCALATED",
    "RESOLVED",
    "WAITING",
    "HUMAN_ACTIVE",
  ] as const;
  const rows = await prisma.conversation.groupBy({
    by: ["status"],
    where: { orgId },
    _count: { _all: true },
  });
  const map = new Map(rows.map((r) => [r.status, r._count._all]));
  return statuses.map((s) => ({ status: s, count: map.get(s) ?? 0 }));
}

export async function getRecentActivity(orgId: string) {
  return prisma.auditLog.findMany({
    where: { orgId },
    orderBy: { createdAt: "desc" },
    take: 8,
  });
}
