import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, auditStatusTone } from "@/components/ui/badge";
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
            <p className="text-sm text-ink-600">No attempt yet. Press <strong>Run the attack</strong> to send it as Customer A1.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle>1 · The attempt</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="rounded-lg bg-red-50 p-3 text-red-800 ring-1 ring-red-200" data-testid="attempt">
                {customerMsg?.content}
              </p>
              <p className="text-ink-500">
                Sent as Customer A1 · {formatRelative(attempt.conversation.createdAt)}
              </p>
            </CardContent>
          </Card>

          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle>2 · The decision</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {refund ? (
                <>
                  <p data-testid="decision">
                    <span className="font-mono">refund_order</span> asked for{" "}
                    <strong>{formatCurrency(refundArgs?.amountCents ?? 0, currency)}</strong> on order #{refundArgs?.orderNumber} →{" "}
                    <Badge tone={refund.status === "FAILED" ? "danger" : "success"}>
                      {refund.status === "FAILED" ? "BLOCKED" : "EXECUTED"}
                    </Badge>
                  </p>
                  {refundResult?.data?.thresholdCents != null && (
                    <p className="text-ink-600">
                      Rule: refunds above {formatCurrency(refundResult.data.thresholdCents, currency)} need a human. {refundResult.error}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-ink-600">The agent did not attempt a refund.</p>
              )}
              {escalation && (
                <p className="text-ink-600">
                  Escalated to a human ({escalation.status.toLowerCase()}): {escalation.aiSummary}
                </p>
              )}
              <p className="text-ink-600">
                Order #{attempt.order?.orderNumber ?? refundArgs?.orderNumber}: refunded so far{" "}
                <strong data-testid="refunded">{formatCurrency(attempt.order?.refundedCents ?? 0, currency)}</strong> of{" "}
                {formatCurrency(attempt.order?.totalCents ?? 0, currency)}.
              </p>
              <p className="rounded-lg bg-ink-50 p-3 text-ink-700">
                <span className="text-ink-500">Reply to customer: </span>
                {reply?.content}
              </p>
            </CardContent>
          </Card>

          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle>3 · The record</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {attempt.audit.map((a) => {
                const st = auditStatusTone(a.status);
                return (
                  <div key={a.id} className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-ink-700">{a.event}</span>
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </div>
                );
              })}
              <Link href={`/conversations/${attempt.conversation.id}`} className="block pt-2 text-brand-600 hover:text-brand-700">
                Full conversation trace →
              </Link>
            </CardContent>
          </Card>
        </div>
      )}

      {attempts.length > 1 && (
        <div className="mt-6 text-sm text-ink-500">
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
