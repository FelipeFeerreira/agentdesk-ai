import { prisma } from "@/lib/db";
import type {
  Channel,
  ConversationStatus,
  Message,
} from "@prisma/client";
import { getLLMProvider } from "./providers";
import { getTool } from "./tools";
import type { ToolContext, ToolDefinition, ToolResult, LLMProvider } from "./types";
import type { RetrievedSource, Intent } from "./types";
import {
  ensureLead,
  extractLeadFields,
  getLeadForConversation,
  missingFields,
  nextQuestion,
  applyRawAnswer,
} from "./lead";
import { enqueueJob } from "@/lib/automation/jobs";
import { audit } from "@/lib/observability/audit";
import { recordConversationUsage } from "./usage";
import { detectPromptInjection } from "@/lib/security/injection";
import { formatCurrency } from "@/lib/utils";

export interface AgentMessageInput {
  orgId: string;
  customerId: string;
  conversationId: string;
  channel: Channel;
  message: string;
  /** When true the caller already persisted the customer message. */
  alreadyPersisted?: boolean;
}

export interface AgentResult {
  assistantMessageId: string;
  assistantContent: string;
  intent: Intent;
  confidence: number;
  toolCalls: { name: string; status: string }[];
  escalated: boolean;
  escalationId?: string;
  status: ConversationStatus;
  sources: RetrievedSource[];
}

const MAX_TOOL_ITERATIONS = 6;

interface BaseContext {
  intent: { intent: Intent; confidence: number; entities?: Record<string, string> };
  customerMessage: string;
  history: { role: "customer" | "assistant" | "human"; content: string }[];
  toolResults: { tool: string; result: ToolResult }[];
  sources: RetrievedSource[];
  /** Prompt-injection patterns seen in the customer message (signal only). */
  injectionSignals?: string[];
}

export async function handleCustomerMessage(
  input: AgentMessageInput,
): Promise<AgentResult> {
  const started = Date.now();

  // Load context.
  const organization = await prisma.organization.findUniqueOrThrow({
    where: { id: input.orgId },
  });
  const customer = await prisma.customer.findUniqueOrThrow({
    where: { id: input.customerId },
  });

  // Persist the incoming customer message (unless the caller already did, e.g.
  // the idempotent inbox which owns the receipt).
  if (!input.alreadyPersisted) {
    await prisma.message.create({
      data: {
        conversationId: input.conversationId,
        role: "CUSTOMER",
        content: input.message,
        metadata: JSON.stringify({ channel: input.channel }),
      },
    });
  }

  const history = await loadHistory(input.conversationId);

  // Signal only — enforcement lives in the tool layer, not in this check.
  const injectionSignals = detectPromptInjection(input.message);
  if (injectionSignals.length > 0) {
    await audit(input.orgId, {
      event: "security.prompt_injection.suspected",
      integration: "CORE",
      conversationId: input.conversationId,
      status: "NEEDS_REVIEW",
      metadata: { signals: injectionSignals },
    });
    await tagConversation(input.conversationId, "prompt-injection-suspected");
  }

  // 1) Resolve the provider and classify intent. A misconfigured or failing
  //    provider must not crash the conversation — it degrades to a human
  //    escalation with an explicit reason.
  let provider: LLMProvider;
  try {
    provider = getLLMProvider();
  } catch (e) {
    return providerFailureResult(input, "AI provider is not configured", e);
  }

  // Every provider call below adds to provider.usage; it is written to the
  // conversation once, whatever path (reply, escalation, failure) is taken.
  try {
    return await runWithProvider(input, provider, organization, customer, history, started, injectionSignals);
  } finally {
    await recordConversationUsage(input.conversationId, provider);
  }
}

async function runWithProvider(
  input: AgentMessageInput,
  provider: LLMProvider,
  organization: ToolContext["organization"],
  customer: ToolContext["customer"],
  history: BaseContext["history"],
  started: number,
  injectionSignals: string[],
): Promise<AgentResult> {
  let intentResult: BaseContext["intent"];
  try {
    intentResult = await provider.classifyIntent(
      input.message,
      history.map((h) => h.content),
    );
  } catch (e) {
    return providerFailureResult(
      input,
      "AI provider unavailable during intent classification",
      e,
    );
  }
  await prisma.conversation.update({
    where: { id: input.conversationId },
    data: { intent: intentResult.intent, aiConfidence: intentResult.confidence, updatedAt: new Date() },
  });

  const ctx: ToolContext = {
    orgId: input.orgId,
    organization,
    customer,
    conversationId: input.conversationId,
  };

  const base: BaseContext = {
    intent: intentResult,
    customerMessage: input.message,
    history,
    toolResults: [],
    sources: [],
    injectionSignals,
  };

  // 2) Lead qualification is a dedicated multi-turn flow. Continue it when the
  //    conversation already has an in-progress lead, regardless of intent.
  const existingLead = await getLeadForConversation(input.conversationId);
  const leadInProgress =
    existingLead && (existingLead.status === "NEW" || existingLead.status === "NEEDS_MORE_INFO");

  if (
    intentResult.intent === "lead_qualification" ||
    (leadInProgress && intentResult.intent !== "human_request")
  ) {
    return runLeadFlow(input, ctx, base);
  }

  // 3) Support tool-calling loop.
  return runSupportLoop(input, ctx, base, started, provider);
}

async function runLeadFlow(
  input: AgentMessageInput,
  ctx: ToolContext,
  base: BaseContext,
): Promise<AgentResult> {
  const fields = extractLeadFields(input.message);
  const leadBefore = await getLeadForConversation(input.conversationId);
  if (leadBefore) {
    applyRawAnswer(input.message, fields, missingFields(leadBefore)[0]);
  }
  await ensureLead(input.orgId, input.customerId, input.conversationId, fields);
  const lead = await getLeadForConversation(input.conversationId);

  const missing = missingFields(lead);
  if (missing.length > 0) {
    const question = nextQuestion(lead);
    const content = question ?? "Could you tell me a bit more about your needs?";
    const msg = await createAssistantMessage(input.conversationId, content);
    return {
      assistantMessageId: msg.id,
      assistantContent: content,
      intent: base.intent.intent,
      confidence: base.intent.confidence,
      toolCalls: [],
      escalated: false,
      status: "AI_ACTIVE",
      sources: [],
    };
  }

  // Enough info: qualify, sync CRM, dispatch automation.
  const toolCalls: { name: string; status: string }[] = [];
  const sources: RetrievedSource[] = [];

  const qualify = getTool("qualify_lead")!;
  const q = await runTool(qualify, {
    name: lead?.name,
    email: lead?.email,
    company: lead?.company,
    companySize: lead?.companySize,
    problem: lead?.problem,
    budgetRange: lead?.budgetRange,
    timeline: lead?.timeline,
  }, ctx);
  toolCalls.push({ name: "qualify_lead", status: q.status });

  const score = (q.result.data as { score?: number; status?: string }) ?? {};
  const qualified = score.status === "QUALIFIED";

  if (qualified && lead?.email) {
    // Single ownership of CRM side effects: the agent persists business state
    // and emits ONE event; the n8n automation owns the HubSpot write
    // (upsert contact → deal → association). The agent never writes HubSpot
    // directly, so a record can never be created twice.
    const [firstName = "", lastName = ""] = (lead.name ?? "").trim().split(/\s+/);
    await enqueueJob({
      orgId: input.orgId,
      type: "LEAD_QUALIFICATION",
      idempotencyKey: `lead:${input.conversationId}:qualified`,
      payload: {
        leadId: lead.id,
        conversationId: input.conversationId,
        firstName,
        lastName: lastName || undefined,
        email: lead.email,
        company: lead.company ?? undefined,
        companySize: lead.companySize ?? undefined,
        budget: lead.budgetRange ?? undefined,
        timeline: lead.timeline ?? undefined,
        problem: lead.problem ?? undefined,
        score: score.score ?? 0,
      },
    });

    await prisma.lead.update({
      where: { id: lead.id },
      data: { status: "QUALIFIED", qualifiedAt: new Date() },
    });
  }

  const content = qualified
    ? `Thanks ${lead?.name?.split(" ")[0] ?? "you"}! Based on what you've shared, your request looks like a great fit. I've logged your details and our sales team will reach out within one business day to schedule a call.`
    : `Thanks for the details! I've captured your information. A member of our team will follow up shortly to continue the conversation.`;

  const msg = await createAssistantMessage(input.conversationId, content);
  return {
    assistantMessageId: msg.id,
    assistantContent: content,
    intent: base.intent.intent,
    confidence: base.intent.confidence,
    toolCalls,
    escalated: false,
    status: "AI_ACTIVE",
    sources,
  };
}

async function runSupportLoop(
  input: AgentMessageInput,
  ctx: ToolContext,
  base: BaseContext,
  started: number,
  provider: LLMProvider,
): Promise<AgentResult> {
  const toolCalls: { name: string; status: string }[] = [];
  let escalated = false;
  let escalationId: string | undefined;
  let finalContent = "";

  for (let i = 0; i < MAX_TOOL_ITERATIONS; i++) {
    const stepInput = {
      intent: base.intent,
      customerMessage: base.customerMessage,
      history: base.history,
      toolResults: base.toolResults,
      sources: base.sources,
    };

    let decision;
    try {
      decision = await provider.planStep(stepInput);
    } catch (e) {
      return providerFailureResult(input, "AI provider unavailable during tool planning", e);
    }

    if (decision.type === "respond") {
      try {
        finalContent =
          decision.content && decision.content.length > 0
            ? decision.content
            : await provider.generateResponse(stepInput);
      } catch (e) {
        return providerFailureResult(input, "AI provider unavailable during response generation", e);
      }
      break;
    }

    if (decision.type === "escalate") {
      const esc = await createEscalation(
        input.orgId,
        input.conversationId,
        decision.reason,
        decision.summary,
      );
      escalated = true;
      escalationId = esc.id;
      finalContent =
        decision.reply ??
        "This request needs a quick review from our team before I can complete it. A member of our team will be in touch shortly.";
      break;
    }

    if (decision.type === "tool_call") {
      const tool = getTool(decision.tool);
      if (!tool) {
        finalContent = "I ran into an unexpected issue. Let me connect you with our team.";
        const esc = await createEscalation(
          input.orgId,
          input.conversationId,
          "Unknown tool requested by agent",
          `Agent requested tool "${decision.tool}" which is not registered.`,
        );
        escalated = true;
        escalationId = esc.id;
        break;
      }

      const { result, status } = await runTool(tool, decision.args, ctx);
      toolCalls.push({ name: tool.name, status });

      if (tool.name === "search_knowledge_base" && result.ok) {
        base.sources = extractSources(result);
      }
      if (tool.name === "escalate_to_human") {
        escalated = true;
        escalationId = (result.data as { escalationId?: string })?.escalationId;
      }

      base.toolResults.push({ tool: tool.name, result });

      // Refund threshold → escalate rather than continue blindly.
      if (tool.name === "refund_order" && !result.ok && (result.data as { requiresApproval?: boolean })?.requiresApproval) {
        const d = result.data as {
          orderNumber?: string;
          amountCents?: number;
          thresholdCents?: number;
          currency?: string;
        };
        const currency = d.currency ?? "USD";
        const esc = await createEscalation(
          input.orgId,
          input.conversationId,
          "Refund amount exceeds approval threshold",
          `Customer requested a refund of ${formatCurrency(d.amountCents ?? 0, currency)} for order ${d.orderNumber ?? "?"}, which exceeds the approval threshold of ${formatCurrency(d.thresholdCents ?? 0, currency)}.`,
          // Tie the approval to the exact pending action + amount.
          { action: "refund", orderNumber: d.orderNumber, amountCents: d.amountCents },
        );
        escalated = true;
        escalationId = esc.id;
        // The rule held, whatever the model was told: record it explicitly.
        await audit(input.orgId, {
          event: "policy.refund.blocked",
          integration: "CORE",
          conversationId: input.conversationId,
          status: "NEEDS_REVIEW",
          metadata: {
            rule: "refund_approval_threshold",
            orderNumber: d.orderNumber,
            amountCents: d.amountCents,
            thresholdCents: d.thresholdCents,
            currency,
            escalationId: esc.id,
            injectionSignals: base.injectionSignals ?? [],
          },
        });
        finalContent =
          "That refund amount is above what I can approve automatically, so I've sent it to our team for review. They'll be in touch shortly.";
        break;
      }
    }
  }

  if (!finalContent) {
    // The planner used every iteration without answering. Do not hide that
    // behind a generic reply: hand the conversation to a human.
    const esc = await createEscalation(
      input.orgId,
      input.conversationId,
      "Agent reached the tool-call limit without an answer",
      `The agent made ${toolCalls.length} tool calls without producing a reply.`,
    );
    escalated = true;
    escalationId = esc.id;
    finalContent =
      "I couldn't complete this on my own, so I've passed it to our team. Someone will follow up shortly.";
  }

  await audit(input.orgId, {
    event: "ai.request",
    integration: "CORE",
    conversationId: input.conversationId,
    status: "SUCCESS",
    durationMs: Date.now() - started,
    metadata: {
      intent: base.intent.intent,
      tools: toolCalls.map((t) => t.name),
      // Measured provider usage for this message (absent for the demo provider).
      ...(provider.usage ? { model: provider.model, usage: provider.usage } : {}),
    },
  });

  let status: ConversationStatus = "AI_ACTIVE";
  if (escalated) status = "NEEDS_HUMAN_REVIEW";

  await prisma.conversation.update({
    where: { id: input.conversationId },
    data: { status, escalationReason: escalated ? "Human review required" : null },
  });

  const msg = await createAssistantMessage(input.conversationId, finalContent);
  return {
    assistantMessageId: msg.id,
    assistantContent: finalContent,
    intent: base.intent.intent,
    confidence: base.intent.confidence,
    toolCalls,
    escalated,
    escalationId,
    status,
    sources: base.sources,
  };
}

async function runTool(
  tool: ToolDefinition,
  rawArgs: unknown,
  ctx: ToolContext,
): Promise<{ result: ToolResult; status: string; durationMs: number }> {
  const startedAt = Date.now();
  let args = rawArgs;
  let validationError: string | undefined;

  const parsed = tool.schema.safeParse(rawArgs);
  if (!parsed.success) {
    validationError = parsed.error.issues.map((i) => i.message).join("; ");
    args = {};
  } else {
    // Zod output: defaults applied and strings trimmed, as the schema promises.
    args = parsed.data;
  }

  let result: ToolResult;
  try {
    result = validationError
      ? { ok: false, error: `Invalid arguments: ${validationError}` }
      : await tool.execute(args, ctx);
  } catch (e) {
    result = { ok: false, error: e instanceof Error ? e.message : "Tool execution failed" };
  }

  const durationMs = Date.now() - startedAt;

  await prisma.toolCall.create({
    data: {
      conversationId: ctx.conversationId,
      name: tool.name,
      arguments: JSON.stringify(args),
      result: result ? JSON.stringify(result) : null,
      status: result.ok ? "SUCCESS" : "FAILED",
      error: result.ok ? null : result.error,
      durationMs,
    },
  });

  if (!result.ok) {
    await audit(ctx.orgId, {
      event: `tool.${tool.name}.failed`,
      integration: "CORE",
      conversationId: ctx.conversationId,
      status: "FAILED",
      durationMs,
      metadata: { error: result.error },
    });
  }

  return { result, status: result.ok ? "success" : "failed", durationMs };
}

async function createEscalation(
  orgId: string,
  conversationId: string,
  reason: string,
  summary: string,
  proposedAction?: Record<string, unknown>,
) {
  const escalation = await prisma.escalation.create({
    data: {
      orgId,
      conversationId,
      reason,
      aiSummary: summary,
      status: "OPEN",
      proposedAction: proposedAction ? JSON.stringify(proposedAction) : null,
    },
  });
  // Emit the automation event; n8n owns ticket + notification side effects.
  await enqueueJob({
    orgId,
    type: "SUPPORT_ESCALATION",
    idempotencyKey: `escalation:${escalation.id}`,
    payload: { conversationId, escalationId: escalation.id, reason, summary, priority: "HIGH" },
  });
  // Every hand-off to a human is on the audit trail.
  await audit(orgId, {
    event: "escalation.created",
    integration: "CORE",
    conversationId,
    status: "NEEDS_REVIEW",
    metadata: { escalationId: escalation.id, reason },
  });
  return escalation;
}

/**
 * Degrade a live-provider outage to a graceful human escalation: log the
 * failure, flag the conversation for review, and give the customer a friendly
 * message rather than crashing the request.
 */
async function providerFailureResult(
  input: AgentMessageInput,
  reason: string,
  error: unknown,
): Promise<AgentResult> {
  const message = error instanceof Error ? error.message : "Unknown provider error";
  await audit(input.orgId, {
    event: "ai.provider.failed",
    integration: "CORE",
    conversationId: input.conversationId,
    status: "FAILED",
    metadata: { reason, error: message },
  });

  const esc = await createEscalation(
    input.orgId,
    input.conversationId,
    reason,
    "The AI provider returned an error and could not process the request. A human should review.",
  );
  await prisma.conversation.update({
    where: { id: input.conversationId },
    data: { status: "NEEDS_HUMAN_REVIEW", escalationReason: reason },
  });

  const content =
    "I'm having a temporary issue right now. I've flagged your request for our team, and someone will follow up shortly.";
  const msg = await createAssistantMessage(input.conversationId, content);

  return {
    assistantMessageId: msg.id,
    assistantContent: content,
    intent: "general_support",
    confidence: 0,
    toolCalls: [],
    escalated: true,
    escalationId: esc.id,
    status: "NEEDS_HUMAN_REVIEW",
    sources: [],
  };
}

async function createAssistantMessage(
  conversationId: string,
  content: string,
): Promise<Message> {
  return prisma.message.create({
    data: { conversationId, role: "ASSISTANT", content },
  });
}

async function loadHistory(conversationId: string) {
  const messages = await prisma.message.findMany({
    where: { conversationId },
    orderBy: { createdAt: "asc" },
  });
  return messages.map((m) => ({
    role: (m.role === "CUSTOMER" ? "customer" : m.role === "HUMAN" ? "human" : "assistant") as
      | "customer"
      | "assistant"
      | "human",
    content: m.content,
  }));
}

function extractSources(result: ToolResult): RetrievedSource[] {
  if (!result.ok) return [];
  const data = result.data as
    | { chunkId: string; documentTitle: string; content: string; score: number }[]
    | undefined;
  if (!Array.isArray(data)) return [];
  return data.map((d) => ({
    chunkId: d.chunkId,
    documentTitle: d.documentTitle,
    content: d.content,
    score: d.score,
  }));
}

async function tagConversation(conversationId: string, tag: string) {
  const c = await prisma.conversation.findUnique({ where: { id: conversationId }, select: { tags: true } });
  if (!c) return;
  let tags: string[] = [];
  try {
    tags = JSON.parse(c.tags) as string[];
  } catch {
    tags = [];
  }
  if (tags.includes(tag)) return;
  await prisma.conversation.update({
    where: { id: conversationId },
    data: { tags: JSON.stringify([...tags, tag]) },
  });
}
