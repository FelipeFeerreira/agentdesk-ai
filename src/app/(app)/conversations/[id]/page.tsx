import { notFound } from "next/navigation";
import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { getConversationDetail } from "@/lib/queries/conversations";
import { Badge, channelTone, conversationStatusTone } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatRelative } from "@/lib/utils";
import { ConversationActions } from "./conversation-actions";
import { DecisionButtons } from "./decision-buttons";

export default async function ConversationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const conversation = await getConversationDetail(user.orgId, id);
  if (!conversation) notFound();

  const st = conversationStatusTone(conversation.status);
  const ch = channelTone(conversation.channel);
  const escalation = conversation.escalations[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ink-200 pb-4">
        <div>
          <nav aria-label="Breadcrumb" className="text-[12px] text-ink-500">
            <Link href="/conversations" className="hover:text-ink-900 hover:underline">
              ← Conversations
            </Link>
            <span className="mx-1.5 text-ink-300">/</span>
            <span className="font-mono">{conversation.id.slice(-8)}</span>
          </nav>
          <h1 className="mt-1 text-[20px] font-semibold leading-7 text-ink-900">
            {conversation.customer.name}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-ink-600">
            <Badge tone={ch.tone}>{ch.label}</Badge>
            <Badge tone={st.tone} dot>
              {st.label}
            </Badge>
            {conversation.intent && (
              <span className="capitalize">Intent: {conversation.intent.replace(/_/g, " ")}</span>
            )}
            {conversation.aiConfidence != null && (
              <span>· {Math.round(conversation.aiConfidence * 100)}% confidence</span>
            )}
          </div>
        </div>
        <ConversationActions
          conversationId={conversation.id}
          status={conversation.status}
          customerEmail={conversation.customer.email ?? ""}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Conversation</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {conversation.messages.map((m) => (
                <MessageBubble key={m.id} message={m} />
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          {escalation && (
            <EscalationPanel
              escalation={escalation}
              currency={currencyFromTrace(conversation.toolCalls)}
            />
          )}

          {conversation.toolCalls.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Tool calls</CardTitle>
                <span className="text-[12px] text-ink-500">
                  {conversation.toolCalls.length} in order of execution
                </span>
              </CardHeader>
              <ol className="divide-y divide-ink-100">
                {conversation.toolCalls.map((t, i) => {
                  const outcome = toolOutcome(t.status, t.result);
                  return (
                    <li key={t.id} className="px-5 py-2.5">
                      <div className="flex items-center gap-3">
                        <span className="tabular w-5 font-mono text-[11px] text-ink-500">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-mono text-[12px] font-medium text-ink-900">
                          {t.name}
                        </span>
                        {t.durationMs != null && (
                          <span className="tabular font-mono text-[11px] text-ink-500">{t.durationMs} ms</span>
                        )}
                        <Badge tone={outcome.tone}>{outcome.label}</Badge>
                      </div>
                      {t.error && <p className="mt-1 pl-8 text-[12px] text-ink-600">{t.error}</p>}
                      <details className="mt-1 pl-8 text-[12px] text-ink-600">
                        <summary className="cursor-pointer select-none hover:text-ink-900">Arguments & result</summary>
                        <pre className="mt-1.5 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-sm border border-ink-200 bg-ink-50 p-2 font-mono text-[11px] leading-4 text-ink-800 thin-scroll">
                          {JSON.stringify(
                            { args: JSON.parse(t.arguments), result: t.result ? JSON.parse(t.result) : null },
                            null,
                            2,
                          )}
                        </pre>
                      </details>
                    </li>
                  );
                })}
              </ol>
            </Card>
          )}

          {conversation.customer && (
            <Card>
              <CardHeader>
                <CardTitle>Customer</CardTitle>
              </CardHeader>
              <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1.5 px-5 py-3 text-[13px]">
                <dt className="text-ink-500">Name</dt>
                <dd className="text-ink-900">{conversation.customer.name}</dd>
                <dt className="text-ink-500">Email</dt>
                <dd className="text-ink-900">{conversation.customer.email ?? "—"}</dd>
                <dt className="text-ink-500">Company</dt>
                <dd className="text-ink-900">{conversation.customer.company ?? "—"}</dd>
                {conversation.customer.companySize && (
                  <>
                    <dt className="text-ink-500">Size</dt>
                    <dd className="tabular text-ink-900">{conversation.customer.companySize} employees</dd>
                  </>
                )}
              </dl>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function MessageBubble({
  message,
}: {
  message: { id: string; role: string; content: string; createdAt: Date };
}) {
  const isCustomer = message.role === "CUSTOMER";
  const isSystem = message.role === "SYSTEM";
  const isHuman = message.role === "HUMAN";
  if (isSystem) {
    return (
      <div className="text-center text-[12px] text-ink-500">{message.content}</div>
    );
  }
  const label = isCustomer ? "Customer" : isHuman ? "Human agent" : "AI Agent";
  return (
    <div className={`flex ${isCustomer ? "justify-end" : "justify-start"}`}>
      <div className="max-w-[80%]">
        <div
          className={`rounded-md px-3.5 py-2.5 text-[14px] leading-6 ${
            isCustomer
              ? "bg-brand-600 text-white"
              : isHuman
                ? "border border-ink-200 border-l-[3px] border-l-brand-600 bg-white text-ink-900"
                : "border border-ink-200 bg-ink-50 text-ink-900"
          }`}
        >
          {message.content}
        </div>
        <div className={`mt-1 text-[11px] text-ink-500 ${isCustomer ? "text-right" : ""}`}>
          {label} · {formatRelative(message.createdAt)}
        </div>
      </div>
    </div>
  );
}

type Tone = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

/** Tool outcome in audit language: executed, blocked by a rule, or failed. */
function toolOutcome(status: string, rawResult: string | null): { tone: Tone; label: string } {
  if (status === "SUCCESS") return { tone: "success", label: "Executed" };
  let requiresApproval = false;
  try {
    requiresApproval = Boolean(rawResult && JSON.parse(rawResult)?.data?.requiresApproval);
  } catch {
    requiresApproval = false;
  }
  if (requiresApproval) return { tone: "danger", label: "Blocked by rule" };
  if (status === "PENDING") return { tone: "neutral", label: "Pending" };
  return { tone: "danger", label: "Failed" };
}

function currencyFromTrace(toolCalls: { result: string | null }[]): string | null {
  for (const t of toolCalls) {
    try {
      const c = t.result ? JSON.parse(t.result)?.data?.currency : null;
      if (typeof c === "string") return c;
    } catch {
      // ignore malformed trace rows
    }
  }
  return null;
}

function escalationTone(status: string): { tone: Tone; label: string } {
  switch (status) {
    case "OPEN":
      return { tone: "warning", label: "Awaiting decision" };
    case "APPROVED":
      return { tone: "success", label: "Approved" };
    case "REJECTED":
      return { tone: "danger", label: "Rejected" };
    case "RESOLVED":
      return { tone: "success", label: "Resolved" };
    default:
      return { tone: "neutral", label: status };
  }
}

/**
 * Human approval panel. Reads like an approval record: what was requested,
 * for how much, why it stopped, and who has to decide.
 */
function EscalationPanel({
  escalation,
  currency,
}: {
  escalation: {
    id: string;
    reason: string;
    aiSummary: string;
    status: string;
    proposedAction: string | null;
    createdAt: Date;
    decidedAt: Date | null;
  };
  currency: string | null;
}) {
  const st = escalationTone(escalation.status);
  let action: { action?: string; orderNumber?: string; amountCents?: number } | null = null;
  try {
    action = escalation.proposedAction ? JSON.parse(escalation.proposedAction) : null;
  } catch {
    action = null;
  }
  const open = escalation.status === "OPEN";
  return (
    <section
      aria-labelledby={`esc-${escalation.id}`}
      className={`rounded-md border border-ink-200 bg-white shadow-[var(--shadow-card)] ${open ? "border-l-[3px] border-l-amber-500" : ""}`}
    >
      <div className="flex items-center justify-between border-b border-ink-200 px-5 py-3">
        <h3 id={`esc-${escalation.id}`} className="text-[13px] font-semibold text-ink-900">
          Escalation
        </h3>
        <Badge tone={st.tone} dot>
          {st.label}
        </Badge>
      </div>
      <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1.5 px-5 py-3 text-[13px]">
        <dt className="text-ink-500">Reason</dt>
        <dd className="font-medium text-ink-900">{escalation.reason}</dd>
        {action?.action && (
          <>
            <dt className="text-ink-500">Proposed action</dt>
            <dd className="font-mono text-[12px] text-ink-900">{action.action}</dd>
          </>
        )}
        {action?.orderNumber && (
          <>
            <dt className="text-ink-500">Order</dt>
            <dd className="tabular font-mono text-[12px] text-ink-900">#{action.orderNumber}</dd>
          </>
        )}
        {action?.amountCents != null && (
          <>
            <dt className="text-ink-500">Amount</dt>
            <dd className="tabular font-semibold text-ink-900">
              {currency ? formatCurrency(action.amountCents, currency) : (action.amountCents / 100).toFixed(2)}
            </dd>
          </>
        )}
        <dt className="text-ink-500">Opened</dt>
        <dd className="text-ink-900">{formatRelative(escalation.createdAt)}</dd>
        {escalation.decidedAt && (
          <>
            <dt className="text-ink-500">Decided</dt>
            <dd className="text-ink-900">{formatRelative(escalation.decidedAt)}</dd>
          </>
        )}
      </dl>
      <p className="border-t border-ink-100 px-5 py-3 text-[13px] leading-5 text-ink-700">{escalation.aiSummary}</p>
      {open && (
        <div className="border-t border-ink-100 bg-ink-50 px-5 py-3">
          <DecisionButtons escalationId={escalation.id} status={escalation.status} />
        </div>
      )}
      {!open && (
        <div className="border-t border-ink-100 px-5 py-2.5 text-[12px] text-ink-500">
          Status: {escalation.status.toLowerCase()}
        </div>
      )}
    </section>
  );
}
