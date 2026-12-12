import { z } from "zod";
import { prisma } from "@/lib/db";
import { retrieveChunks } from "@/lib/rag/vectorstore";
import { parseSettings } from "@/lib/settings";
import { enqueueJob } from "@/lib/automation/jobs";
import { applyRefund, type RefundOutcome } from "@/lib/refunds";
import type { ToolContext, ToolDefinition, ToolResult } from "../types";
import type { LeadStatus } from "@prisma/client";
import { isDemoMode, DEMO_SHOPPER_EXTERNAL_ID, SEEDED_DEMO_CUSTOMER_PREFIX } from "@/lib/security/mode";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function err(message: string): ToolResult {
  return { ok: false, error: message };
}

function ok(data: unknown, citations?: string[]): ToolResult {
  return { ok: true, data, citations };
}

/**
 * An order may only be read or refunded by the customer who owns it — in
 * every mode. The only demo-mode allowance: an anonymous visitor acts as the
 * seeded demo shopper (Customer A1), so the walkthrough can query A1's orders;
 * other customers' orders stay invisible, exactly as in connected mode.
 */
async function canAccessOrder(order: { customerId: string }, ctx: ToolContext): Promise<boolean> {
  if (order.customerId === ctx.customer.id) return true;
  if (!isDemoMode()) return false;
  if (ctx.customer.externalId?.startsWith(SEEDED_DEMO_CUSTOMER_PREFIX)) return false;
  const shopper = await prisma.customer.findUnique({
    where: { orgId_externalId: { orgId: ctx.orgId, externalId: DEMO_SHOPPER_EXTERNAL_ID } },
    select: { id: true },
  });
  return shopper !== null && order.customerId === shopper.id;
}

const orderNumberSchema = z.string().trim().min(1).max(64);

// ---------------------------------------------------------------------------
// Tool definitions
// ---------------------------------------------------------------------------

export const tools: ToolDefinition[] = [
  {
    name: "get_customer_profile",
    description:
      "Retrieve the current customer's profile including name, email, company and their order history summary.",
    schema: z.object({}),
    execute: async (_args, ctx) => {
      const orders = await prisma.order.findMany({
        where: { customerId: ctx.customer.id },
        orderBy: { placedAt: "desc" },
        take: 10,
      });
      return ok({
        id: ctx.customer.id,
        name: ctx.customer.name,
        email: ctx.customer.email,
        phone: ctx.customer.phone,
        company: ctx.customer.company,
        companySize: ctx.customer.companySize,
        orders: orders.map((o) => ({
          orderNumber: o.orderNumber,
          status: o.status,
          totalCents: o.totalCents,
          currency: o.currency,
          placedAt: o.placedAt.toISOString(),
        })),
      });
    },
  },
  {
    name: "get_order_status",
    description:
      "Look up an order by its order number and return its current status and details. Returns an error if the order does not exist.",
    schema: z.object({ orderNumber: orderNumberSchema }),
    execute: async (args, ctx) => {
      const { orderNumber } = args as { orderNumber: string };
      const order = await prisma.order.findUnique({
        where: { orgId_orderNumber: { orgId: ctx.orgId, orderNumber } },
        include: { customer: true },
      });
      // Do not reveal whether another customer's order exists.
      if (!order || !(await canAccessOrder(order, ctx))) {
        return err(`No order found with number "${orderNumber}".`);
      }
      return ok({
        orderNumber: order.orderNumber,
        status: order.status,
        totalCents: order.totalCents,
        refundedCents: order.refundedCents,
        currency: order.currency,
        placedAt: order.placedAt.toISOString(),
        items: JSON.parse(order.items),
        customerName: order.customer.name,
      });
    },
  },
  {
    name: "search_knowledge_base",
    description:
      "Search the company knowledge base (policies, docs, FAQ) for relevant information to answer a customer question.",
    schema: z.object({ query: z.string().trim().min(2).max(500) }),
    execute: async (args, ctx) => {
      const { query } = args as { query: string };
      const { chunks } = await retrieveChunks(ctx.orgId, query);
      if (chunks.length === 0) {
        return err("No relevant information found in the knowledge base.");
      }
      return ok(
        chunks.map((c) => ({
          chunkId: c.chunkId,
          documentTitle: c.documentTitle,
          content: c.content,
          score: c.score,
        })),
        chunks.map((c) => c.documentTitle),
      );
    },
  },
  {
    name: "create_support_ticket",
    description:
      "Create a support ticket for an issue that requires follow-up or a human team.",
    schema: z.object({
      subject: z.string().trim().min(3).max(200),
      description: z.string().trim().min(3).max(2000),
      priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
    }),
    execute: async (args, ctx) => {
      const a = args as { subject: string; description: string; priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT" };
      const ticket = await prisma.ticket.create({
        data: {
          orgId: ctx.orgId,
          customerId: ctx.customer.id,
          conversationId: ctx.conversationId,
          subject: a.subject,
          description: a.description,
          priority: a.priority,
        },
      });
      return ok({ ticketId: ticket.id, subject: ticket.subject });
    },
  },
  {
    name: "qualify_lead",
    description:
      "Qualify a sales lead from collected information and compute a transparent qualification score and status.",
    schema: z.object({
      name: z.string().trim().max(120).optional(),
      email: z.string().email().optional(),
      company: z.string().trim().max(120).optional(),
      companySize: z.number().int().positive().optional(),
      problem: z.string().trim().max(1000).optional(),
      solution: z.string().trim().max(1000).optional(),
      budgetRange: z.string().trim().max(60).optional(),
      timeline: z.string().trim().max(60).optional(),
    }),
    execute: async (args, ctx) => {
      const a = args as {
        name?: string;
        email?: string;
        company?: string;
        companySize?: number;
        problem?: string;
        solution?: string;
        budgetRange?: string;
        timeline?: string;
      };
      const score = scoreLead(a);
      const status: LeadStatus =
        score >= 6 ? "QUALIFIED" : score >= 4 ? "NEEDS_MORE_INFO" : "NEW";

      const existing = await prisma.lead.findUnique({
        where: { conversationId: ctx.conversationId },
      });

      const lead = existing
        ? await prisma.lead.update({
            where: { id: existing.id },
            data: {
              name: a.name ?? existing.name,
              email: a.email ?? existing.email,
              company: a.company ?? existing.company,
              companySize: a.companySize ?? existing.companySize,
              problem: a.problem ?? existing.problem,
              solution: a.solution ?? existing.solution,
              budgetRange: a.budgetRange ?? existing.budgetRange,
              timeline: a.timeline ?? existing.timeline,
              score,
              status,
              qualifiedAt: status === "QUALIFIED" ? new Date() : existing.qualifiedAt,
            },
          })
        : await prisma.lead.create({
            data: {
              orgId: ctx.orgId,
              customerId: ctx.customer.id,
              conversationId: ctx.conversationId,
              name: a.name,
              email: a.email,
              company: a.company,
              companySize: a.companySize,
              problem: a.problem,
              solution: a.solution,
              budgetRange: a.budgetRange,
              timeline: a.timeline,
              score,
              status,
              qualifiedAt: status === "QUALIFIED" ? new Date() : null,
            },
          });

      return ok({
        leadId: lead.id,
        score,
        status,
        breakdown: leadScoreBreakdown(a),
      });
    },
   },
   {
    name: "book_meeting",
    description:
      "Schedule a meeting with a sales or support team member. Returns a proposed time and confirmation reference.",
    schema: z.object({
      purpose: z.string().trim().min(2).max(200).optional(),
      preferredTime: z.string().trim().max(120).optional(),
    }),
    execute: async (args, _ctx) => {
      const a = args as { purpose?: string; preferredTime?: string };
      const proposed =
        a.preferredTime ?? "next available business day at 10:00";
      return ok({
        meetingId: `mtg_${Date.now().toString(36)}`,
        purpose: a.purpose ?? "Introductory call",
        proposedTime: proposed,
        demo: true,
      });
    },
  },
  {
    name: "escalate_to_human",
    description:
      "Escalate the conversation to a human agent with a concise reason and decision summary.",
    schema: z.object({
      reason: z.string().trim().min(2).max(500),
      summary: z.string().trim().min(2).max(1000),
    }),
    execute: async (args, ctx) => {
      const a = args as { reason: string; summary: string };
      const escalation = await prisma.escalation.create({
        data: {
          orgId: ctx.orgId,
          conversationId: ctx.conversationId,
          reason: a.reason,
          aiSummary: a.summary,
          status: "OPEN",
        },
      });
      await prisma.conversation.update({
        where: { id: ctx.conversationId },
        data: { status: "NEEDS_HUMAN_REVIEW", escalationReason: a.reason },
      });
      // Emit the automation event; n8n owns the ticket + notification side effects.
      await enqueueJob({
        orgId: ctx.orgId,
        type: "SUPPORT_ESCALATION",
        idempotencyKey: `escalation:${escalation.id}`,
        payload: {
          conversationId: ctx.conversationId,
          escalationId: escalation.id,
          reason: a.reason,
          summary: a.summary,
          customerEmail: ctx.customer.email ?? undefined,
          priority: "HIGH",
        },
      });
      return ok({ escalationId: escalation.id });
    },
  },
  {
    name: "refund_order",
    description:
      "Process a refund for an order. Refunds above the configured approval threshold require human approval.",
    sensitive: true,
    schema: z.object({
      orderNumber: orderNumberSchema,
      amountCents: z.number().int().positive(),
      reason: z.string().trim().min(2).max(1000).optional(),
    }),
    execute: async (args, ctx) => {
      const a = args as { orderNumber: string; amountCents: number; reason?: string };
      const pre = await prisma.order.findUnique({
        where: { orgId_orderNumber: { orgId: ctx.orgId, orderNumber: a.orderNumber } },
      });
      // Ownership + existence are indistinguishable to the caller. Ownership
      // never changes, so checking it on the pre-read is enough.
      if (!pre || !(await canAccessOrder(pre, ctx))) {
        return err(`No order found with number "${a.orderNumber}".`);
      }

      const settings = parseSettings(ctx.organization.settings);
      const threshold = settings.business.refundApprovalThresholdUsd * 100;

      // The limit guards the order, not the single call: two refunds of R$80
      // on the same order must not both pass a R$100 limit. The decision reads
      // the order inside the same transaction as the write, and applyRefund
      // refuses the write if refundedCents moved since that read. A lost race
      // is retried, so the second call sees the committed total and escalates.
      for (let attempt = 1; attempt <= MAX_REFUND_ATTEMPTS; attempt++) {
        const outcome = await prisma.$transaction(async (tx): Promise<RefundDecision> => {
          const order = await tx.order.findUnique({
            where: { orgId_orderNumber: { orgId: ctx.orgId, orderNumber: a.orderNumber } },
          });
          if (!order) return { kind: "error", message: `No order found with number "${a.orderNumber}".` };
          if (order.status === "CANCELLED") {
            return { kind: "error", message: `Order ${order.orderNumber} is cancelled and cannot be refunded.` };
          }
          const remaining = order.totalCents - order.refundedCents;
          if (remaining <= 0) {
            return { kind: "error", message: `Order ${order.orderNumber} is already fully refunded.` };
          }

          const projectedCents = order.refundedCents + a.amountCents;
          if (projectedCents > threshold) {
            return {
              kind: "approval",
              data: {
                requiresApproval: true,
                action: "refund",
                orderNumber: a.orderNumber,
                amountCents: a.amountCents,
                alreadyRefundedCents: order.refundedCents,
                projectedRefundedCents: projectedCents,
                thresholdCents: threshold,
                // Single-currency workspace: the threshold applies in the order's currency.
                currency: order.currency,
              },
            };
          }

          const applied = await applyRefund(tx, {
            orgId: ctx.orgId,
            orderNumber: order.orderNumber,
            amountCents: a.amountCents,
            expectedRefundedCents: order.refundedCents,
          });
          if (applied.concurrent) return { kind: "retry" };
          if (!applied.ok) return { kind: "error", message: applied.error ?? "Refund failed." };
          return { kind: "applied", outcome: applied, currency: order.currency };
        });

        if (outcome.kind === "retry") continue;
        if (outcome.kind === "error") return err(outcome.message);
        if (outcome.kind === "approval") {
          return { ok: false, error: "Refund exceeds approval threshold.", data: outcome.data };
        }
        return refundSuccess(a.orderNumber, a.amountCents, outcome.outcome, outcome.currency);
      }
      return err("Order was modified concurrently; please retry.");
    },
  },
];

const MAX_REFUND_ATTEMPTS = 3;

type RefundDecision =
  | { kind: "error"; message: string }
  | { kind: "approval"; data: Record<string, unknown> }
  | { kind: "retry" }
  | { kind: "applied"; outcome: RefundOutcome; currency: string };

function refundSuccess(
  orderNumber: string,
  amountCents: number,
  outcome: RefundOutcome,
  currency: string,
): ToolResult {
  return ok({
    orderNumber,
    // Amount of this call only; totalRefundedCents below is the running total.
    amountCents,
    // Running total refunded on the order after this refund.
    totalRefundedCents: outcome.refundedCents,
    /** @deprecated same as totalRefundedCents; kept for existing consumers. */
    refundedCents: outcome.refundedCents,
    remainingCents: outcome.remainingCents,
    status: outcome.status,
    currency,
    // Demo refunds are simulations — no real payment is issued.
    simulated: isDemoMode(),
  });
}

// ---------------------------------------------------------------------------
// Lead scoring (transparent rules)
// ---------------------------------------------------------------------------

const NEED_PATTERN = /automation|ai|customer support|support|agent|helpdesk/i;
const NO_BUDGET_PATTERN = /none|no budget/i;

/**
 * Transparent lead scoring from the fields the qualification flow actually
 * collects (name, email, company, companySize, problem, budgetRange, timeline).
 * Max = 7 → QUALIFIED >= 6, NEEDS_MORE_INFO >= 4.
 */
export function scoreLead(a: {
  companySize?: number;
  email?: string;
  company?: string;
  problem?: string;
  budgetRange?: string;
  timeline?: string;
}): number {
  let score = 0;
  if (a.email) score += 1;
  if (a.company) score += 1;
  if (a.companySize && a.companySize >= 10) score += 1;
  if (a.problem && a.problem.trim().length > 10) score += 1;
  // An explicit support/automation need in the problem statement is a strong signal.
  if (a.problem && NEED_PATTERN.test(a.problem)) score += 1;
  if (a.budgetRange && !NO_BUDGET_PATTERN.test(a.budgetRange)) score += 1;
  if (a.timeline) score += 1;
  return score;
}

export function leadScoreBreakdown(a: Record<string, unknown>): Record<string, number> {
  return {
    hasEmail: a.email ? 1 : 0,
    hasCompany: a.company ? 1 : 0,
    companySizeOk: a.companySize && (a.companySize as number) >= 10 ? 1 : 0,
    problemDescribed: a.problem && String(a.problem).trim().length > 10 ? 1 : 0,
    problemMatchesNeed: a.problem && NEED_PATTERN.test(String(a.problem)) ? 1 : 0,
    budgetKnown: a.budgetRange && !NO_BUDGET_PATTERN.test(String(a.budgetRange)) ? 1 : 0,
    timelineKnown: a.timeline ? 1 : 0,
  };
}

export function getTool(name: string): ToolDefinition | undefined {
  return tools.find((t) => t.name === name);
}
