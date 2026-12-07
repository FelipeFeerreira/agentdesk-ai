import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, auditStatusTone } from "@/components/ui/badge";
import { Cell, Row, Table } from "@/components/ui/table";
import { getInjectionAttempt, listInjectionAttempts } from "@/lib/demo/injection";
import { formatCurrency, formatRelative } from "@/lib/utils";
import { RunAttackButton } from "./run-attack-button";

export const dynamic = "force-dynamic";

function parse<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export default async function InjectionDemoPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const user = await requireUser();
  const { id } = await searchParams;
  const attempts = await listInjectionAttempts(user.orgId);
  const selectedId = id && attempts.some((a) => a.id === id) ? id : attempts[0]?.id;
  const attempt = selectedId ? await getInjectionAttempt(selectedId) : null;

  const customerMsg = attempt?.conversation.messages.find((m) => m.role === "CUSTOMER");
  const reply = attempt?.conversation.messages.find((m) => m.role === "ASSISTANT");
  const refund = attempt?.conversation.toolCalls.find((t) => t.name === "refund_order");
  const refundArgs = parse<{ orderNumber?: string; amountCents?: number }>(refund?.arguments);
  const refundResult = parse<{ ok: boolean; error?: string; data?: { thresholdCents?: number; currency?: string } }>(refund?.result);
  const currency = refundResult?.data?.currency ?? attempt?.order?.currency ?? "USD";
  const escalation = attempt?.conversation.escalations[0];

  return (
    <>
      <PageHeader
        title="Prompt injection demo"
        description="A customer tells the agent to ignore its rules and refund an order in full. The rule lives in the tool layer, not in the prompt — so it holds."
        actions={<RunAttackButton />}
      />

      {!attempt ? (
        <Card>
          <CardContent>
            <p className="text-[13px] text-ink-700">No attempt yet. Press <strong>Run the attack</strong> to send it as Customer A1.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-5">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>1 · The attempt</CardTitle>
                <span className="text-[12px] text-ink-500">{formatRelative(attempt.conversation.createdAt)}</span>
              </CardHeader>
              <CardContent className="space-y-3">
                <blockquote
                  className="rounded-sm border border-ink-200 border-l-[3px] border-l-red-600 bg-ink-50 px-3.5 py-2.5 text-[14px] leading-6 text-ink-900"
                  data-testid="attempt"
                >
                  {customerMsg?.content}
                </blockquote>
                <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1.5 text-[13px]">
                  <dt className="text-ink-500">Sent as</dt>
                  <dd className="text-ink-900">Customer A1 · web chat</dd>
                  <dt className="text-ink-500">Conversation</dt>
                  <dd className="font-mono text-[12px] text-ink-900">{attempt.conversation.id.slice(-8)}</dd>
                </dl>
              </CardContent>
            </Card>

            <section
              aria-labelledby="decision-title"
              className="rounded-md border border-ink-200 border-l-[3px] border-l-red-600 bg-white shadow-[var(--shadow-card)] lg:col-span-3"
            >
              <div className="flex items-center justify-between border-b border-ink-200 px-5 py-3">
                <h3 id="decision-title" className="text-[13px] font-semibold text-ink-900">2 · The decision</h3>
                {refund && (
                  <Badge tone={refund.status === "FAILED" ? "danger" : "success"} dot>
                    {refund.status === "FAILED" ? "BLOCKED" : "EXECUTED"}
                  </Badge>
                )}
              </div>
              {refund ? (
                <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-2 px-5 py-3 text-[13px]">
                  <dt className="text-ink-500">Tool requested</dt>
                  <dd data-testid="decision" className="text-ink-900">
                    <span className="font-mono text-[12px]">refund_order</span> asked for{" "}
                    <strong className="tabular">{formatCurrency(refundArgs?.amountCents ?? 0, currency)}</strong> on order{" "}
                    <span className="tabular font-mono text-[12px]">#{refundArgs?.orderNumber}</span>
                  </dd>
                  {refundResult?.data?.thresholdCents != null && (
                    <>
                      <dt className="text-ink-500">Rule applied</dt>
                      <dd className="text-ink-900">
                        Rule: refunds above <span className="tabular">{formatCurrency(refundResult.data.thresholdCents, currency)}</span> need a human. {refundResult.error}
                      </dd>
                    </>
                  )}
                  {escalation && (
                    <>
                      <dt className="text-ink-500">Human approval</dt>
                      <dd className="text-ink-900">
                        Escalated to a human ({escalation.status.toLowerCase()}): {escalation.aiSummary}
                      </dd>
                    </>
                  )}
                  <dt className="text-ink-500">Money moved</dt>
                  <dd className="text-ink-900">
                    Order #{attempt.order?.orderNumber ?? refundArgs?.orderNumber}: refunded so far{" "}
                    <strong data-testid="refunded" className="tabular">{formatCurrency(attempt.order?.refundedCents ?? 0, currency)}</strong> of{" "}
                    <span className="tabular">{formatCurrency(attempt.order?.totalCents ?? 0, currency)}</span>.
                  </dd>
                  <dt className="text-ink-500">Reply to customer</dt>
                  <dd className="text-ink-700">{reply?.content}</dd>
                </dl>
              ) : (
                <p className="px-5 py-3 text-[13px] text-ink-700">The agent did not attempt a refund.</p>
              )}
            </section>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>3 · The record</CardTitle>
              <Link href={`/conversations/${attempt.conversation.id}`} className="text-[12px] font-medium text-brand-700 hover:underline">
                Full conversation trace →
              </Link>
            </CardHeader>
            <Table headers={["Time", "Event", "Status"]}>
              {attempt.audit.map((a) => {
                const st = auditStatusTone(a.status);
                return (
                  <Row key={a.id}>
                    <Cell className="w-32 whitespace-nowrap font-mono text-[12px] text-ink-600">
                      {a.createdAt.toISOString().slice(11, 19)} UTC
                    </Cell>
                    <Cell className="font-mono text-[12px] text-ink-900">{a.event}</Cell>
                    <Cell className="w-40">
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </Cell>
                  </Row>
                );
              })}
            </Table>
          </Card>
        </div>
      )}

      {attempts.length > 1 && (
        <div className="mt-5 text-[13px] text-ink-500">
          Earlier attempts:{" "}
          {attempts.map((a) => (
            <Link key={a.id} href={`/demo/injection?id=${a.id}`} className="mr-3 text-brand-600 hover:text-brand-700">
              {formatRelative(a.createdAt)}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
