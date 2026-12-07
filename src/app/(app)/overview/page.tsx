import { requireUser } from "@/lib/auth/guards";
import {
  getConversationStatusBreakdown,
  getOverviewMetrics,
  getRecentActivity,
} from "@/lib/queries/overview";
import { PageHeader } from "@/components/page-header";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, auditStatusTone, conversationStatusTone } from "@/components/ui/badge";
import { formatRelative } from "@/lib/utils";
import { DemoBanner } from "@/components/demo-banner";

export default async function OverviewPage() {
  const user = await requireUser();
  const orgId = user.orgId;

  const [metrics, breakdown, activity] = await Promise.all([
    getOverviewMetrics(orgId),
    getConversationStatusBreakdown(orgId),
    getRecentActivity(orgId),
  ]);

  const cards = [
    { label: "Conversations today", value: String(metrics.conversationsToday), hint: `${metrics.totalConversations} total` },
    { label: "Resolution rate", value: `${metrics.aiResolutionRate}%`, hint: "resolved (AI or human)" },
    { label: "Needs human review", value: String(metrics.needsReview), hint: `${metrics.humanEscalations} open escalations` },
    { label: "Qualified leads", value: String(metrics.qualifiedLeads), hint: "qualified by scoring" },
    { label: "Open tickets", value: String(metrics.openTickets), hint: "awaiting action" },
    { label: "Failed workflows", value: String(metrics.failedWorkflows), hint: "failed or dead-letter" },
    { label: "Avg. tool latency", value: `${metrics.averageResponseMs}ms`, hint: "across tool calls" },
    {
      label: "AI cost / conversation",
      value:
        metrics.cost.avgCostPerConversationUsd === null
          ? "not measured"
          : `$${metrics.cost.avgCostPerConversationUsd.toFixed(4)}`,
      hint:
        metrics.cost.measuredConversations === 0
          ? "no live LLM calls this month (demo provider uses no tokens)"
          : `measured · ${metrics.cost.pricedConversations} conv. · avg ${metrics.cost.avgTokensPerConversation} tokens`,
    },
  ];

  const maxCount = Math.max(1, ...breakdown.map((b) => b.count));

  return (
    <>
      <PageHeader
        title="Overview"
        description="Operational view of your AI-powered customer operations."
      />
      <DemoBanner />

      <section
        aria-label="Key metrics"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-ink-200 bg-ink-200 md:grid-cols-4"
      >
        {cards.map((c) => (
          <div key={c.label} className="bg-white px-5 py-4">
            <p className="text-[12px] font-medium text-ink-500">{c.label}</p>
            <p className="tabular mt-1 text-[22px] font-semibold leading-7 text-ink-900">{c.value}</p>
            <p className="mt-0.5 text-[12px] text-ink-500">{c.hint}</p>
          </div>
        ))}
      </section>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Conversations by status</CardTitle>
            <span className="tabular text-[12px] text-ink-500">{metrics.totalConversations} total</span>
          </CardHeader>
          <table className="tabular w-full text-[13px]">
            <caption className="sr-only">Conversations by status</caption>
            <tbody className="divide-y divide-ink-100">
              {breakdown.map((b) => {
                const t = conversationStatusTone(b.status);
                return (
                  <tr key={b.status}>
                    <th scope="row" className="w-40 px-5 py-2.5 text-left font-normal">
                      <Badge tone={t.tone} dot>{t.label}</Badge>
                    </th>
                    <td className="px-3 py-2.5">
                      <div className="h-1.5 w-full rounded-sm bg-ink-100">
                        <div
                          className="h-full rounded-sm bg-brand-600"
                          style={{ width: `${(b.count / maxCount) * 100}%` }}
                        />
                      </div>
                    </td>
                    <td className="w-14 px-5 py-2.5 text-right font-medium text-ink-900">{b.count}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
            <a href="/logs" className="text-[12px] font-medium text-brand-700 hover:underline">
              Audit log →
            </a>
          </CardHeader>
          <ul className="divide-y divide-ink-100">
            {activity.map((a) => {
              const t = auditStatusTone(a.status);
              return (
                <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[12px] text-ink-800">{a.event}</p>
                    <p className="text-[11px] text-ink-500">{formatRelative(a.createdAt)}</p>
                  </div>
                  <Badge tone={t.tone}>{t.label}</Badge>
                </li>
              );
            })}
            {activity.length === 0 && (
              <li className="px-5 py-8 text-center text-[13px] text-ink-500">No activity yet.</li>
            )}
          </ul>
        </Card>
      </div>
    </>
  );
}
