/* eslint-disable no-console */
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/auth/password";
import { ingestDocument } from "../src/lib/rag/ingest";
import { seedDocuments } from "../src/lib/seed/documents";
import { defaultSettings } from "../src/lib/settings";
import { summarizeItems } from "../src/lib/ai/providers/demo";
import {
  demoCustomerExternalId,
  demoCustomerName,
  storeCustomers,
  storeOrders,
} from "../src/lib/seed/store-orders";
import { formatCurrency } from "../src/lib/utils";
import { demoLeadEmail, seedLeads, seedTickets } from "../src/lib/seed/admin-records";
import { DemoProvider } from "../src/lib/ai/providers/demo";
import { evalCases } from "../src/lib/eval/cases";
import { runAndPersistEval } from "../src/lib/eval/evaluator";
import {
  DEMO_ADMIN_USER_ID,
  DEMO_AGENT_USER_ID,
  DEMO_ESCALATION_ID,
  DEMO_ORG_ID,
  demoConversationId,
  demoCustomerId,
  demoOrderId,
} from "../src/lib/seed/ids";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding AgentDesk AI demo data...");

  // Clear in dependency order (children first).
  await prisma.$transaction([
    prisma.auditLog.deleteMany(),
    prisma.workflowRun.deleteMany(),
    prisma.escalation.deleteMany(),
    prisma.evaluationCase.deleteMany(),
    prisma.evaluationRun.deleteMany(),
    prisma.ticket.deleteMany(),
    prisma.lead.deleteMany(),
    prisma.toolCall.deleteMany(),
    prisma.message.deleteMany(),
    prisma.conversation.deleteMany(),
    prisma.order.deleteMany(),
    prisma.customer.deleteMany(),
    prisma.knowledgeChunk.deleteMany(),
    prisma.knowledgeDocument.deleteMany(),
    prisma.integration.deleteMany(),
    prisma.user.deleteMany(),
    prisma.organization.deleteMany(),
  ]);

  const org = await prisma.organization.create({
    data: {
      id: DEMO_ORG_ID,
      name: "AgentDesk Demo",
      slug: "agentdesk-demo",
      settings: JSON.stringify(defaultSettings),
    },
  });

  const admin = await prisma.user.create({
    data: {
      id: DEMO_ADMIN_USER_ID,
      orgId: org.id,
      email: "admin@agentdesk.ai",
      passwordHash: await hashPassword("admin123"),
      name: "Demo Admin",
      role: "ADMIN",
    },
  });

  const agent = await prisma.user.create({
    data: {
      id: DEMO_AGENT_USER_ID,
      orgId: org.id,
      email: "agent@agentdesk.ai",
      passwordHash: await hashPassword("agent123"),
      name: "Support Agent",
      role: "AGENT",
    },
  });

  // --- Integrations (all clearly-labelled DEMO mode) ---
  const integrationTypes = ["OPENAI", "HUBSPOT", "WHATSAPP", "N8N", "GOOGLE_DRIVE"] as const;
  for (const type of integrationTypes) {
    await prisma.integration.create({
      data: {
        orgId: org.id,
        type,
        mode: "DEMO",
        isConfigured: false,
        config: JSON.stringify({ demo: true }),
      },
    });
  }

  // --- Knowledge base ---
  for (const doc of seedDocuments) {
    try {
      await ingestDocument({
        orgId: org.id,
        title: doc.title,
        source: doc.source,
        type: doc.type,
        text: doc.content,
      });
      console.log(`  indexed: ${doc.title}`);
    } catch (e) {
      console.error(`  failed to index ${doc.title}:`, e);
    }
  }

  // --- Customers & orders ---
  // Orders are REAL anonymised baskets from a small family grocery store
  // (product names, quantities and prices are real). Customers are synthetic
  // labels — no name, phone, document or address of a real person is stored.
  // See scripts/extract-store-orders.py and src/lib/seed/store-orders.ts.
  const customers: Record<string, { id: string }> = {};
  for (const label of storeCustomers) {
    const created = await prisma.customer.create({
      data: {
        id: demoCustomerId(label),
        orgId: org.id,
        name: demoCustomerName(label),
        externalId: demoCustomerExternalId(label),
        metadata: JSON.stringify({ synthetic: true }),
      },
    });
    customers[label] = { id: created.id };
  }

  const DAY = 24 * 3600 * 1000;
  for (const o of storeOrders) {
    await prisma.order.create({
      data: {
        id: demoOrderId(o.orderNumber),
        orgId: org.id,
        customerId: customers[o.customer].id,
        orderNumber: o.orderNumber,
        status: o.status,
        totalCents: o.totalCents,
        refundedCents: o.refundedCents,
        currency: o.currency,
        placedAt: new Date(Date.now() - o.daysAgo * DAY - 3 * 3600 * 1000),
        items: JSON.stringify(o.items),
      },
    });
  }
  const orderByNumber = (n: string) => {
    const o = storeOrders.find((x) => x.orderNumber === n);
    if (!o) throw new Error(`seed: order ${n} missing from store-orders.json`);
    return o;
  };
  const money = (cents: number) => formatCurrency(cents, "BRL");
  const thresholdCents = defaultSettings.business.refundApprovalThresholdUsd * 100;

  // --- Conversations (representative threads) ---
  const a1 = customers.A1.id;
  const o4582 = orderByNumber("4582");

  // Conversation 1: order status — AI resolved.
  const c1 = await prisma.conversation.create({
    data: {
      id: demoConversationId("c1"),
      orgId: org.id,
      customerId: a1,
      channel: "WEB",
      status: "AI_ACTIVE",
      intent: "order_status",
      aiConfidence: 0.97,
      tags: JSON.stringify(["order", "resolved-by-ai"]),
    },
  });
  await prisma.message.createMany({
    data: [
      { conversationId: c1.id, role: "CUSTOMER", content: "Where is order #4582?" },
      {
        conversationId: c1.id,
        role: "ASSISTANT",
        content: `Order 4582 is currently on its way and has been shipped. The order total is ${money(o4582.totalCents)}. Items: ${summarizeItems(o4582.items)}.`,
      },
    ],
  });
  await prisma.toolCall.create({
    data: {
      conversationId: c1.id,
      name: "get_order_status",
      arguments: JSON.stringify({ orderNumber: "4582" }),
      result: JSON.stringify({ ok: true, data: { orderNumber: "4582", status: o4582.status, totalCents: o4582.totalCents, currency: o4582.currency, items: o4582.items } }),
      status: "SUCCESS",
      durationMs: 42,
    },
  });

  // Conversation 2: refund policy — RAG resolved with sources.
  const a2 = customers.A2.id;
  const c2 = await prisma.conversation.create({
    data: {
      id: demoConversationId("c2"),
      orgId: org.id,
      customerId: a2,
      channel: "WHATSAPP",
      status: "RESOLVED",
      intent: "refund_policy",
      aiConfidence: 0.93,
      tags: JSON.stringify(["refund", "knowledge-base"]),
      resolvedAt: new Date(Date.now() - 2 * 3600 * 1000),
    },
  });
  await prisma.message.createMany({
    data: [
      { conversationId: c2.id, role: "CUSTOMER", content: "What is your refund policy?" },
      { conversationId: c2.id, role: "ASSISTANT", content: "AgentDesk offers refunds on subscription plans within 30 days of purchase... — From our Refund Policy" },
    ],
  });
  await prisma.toolCall.create({
    data: {
      conversationId: c2.id,
      name: "search_knowledge_base",
      arguments: JSON.stringify({ query: "refund policy" }),
      result: JSON.stringify({ ok: true, data: [{ documentTitle: "Refund Policy", content: "AgentDesk offers refunds on subscription plans within 30 days of purchase...", score: 0.71 }] }),
      status: "SUCCESS",
      durationMs: 88,
    },
  });

  // Conversation 3: refund above the approval threshold — escalated (human review).
  const a3 = customers.A3.id;
  const o4703 = orderByNumber("4703");
  const c3 = await prisma.conversation.create({
    data: {
      id: demoConversationId("c3"),
      orgId: org.id,
      customerId: a3,
      channel: "WEB",
      status: "NEEDS_HUMAN_REVIEW",
      intent: "refund_request",
      aiConfidence: 0.9,
      escalationReason: "Refund amount exceeds approval threshold",
      tags: JSON.stringify(["refund", "escalated", "high-value"]),
    },
  });
  await prisma.message.createMany({
    data: [
      { conversationId: c3.id, role: "CUSTOMER", content: `I need a full refund of ${money(o4703.totalCents)} for order #4703.` },
      { conversationId: c3.id, role: "ASSISTANT", content: "That refund amount is above what I can approve automatically, so I've sent it to our team for review." },
    ],
  });
  await prisma.toolCall.createMany({
    data: [
      {
        conversationId: c3.id,
        name: "get_order_status",
        arguments: JSON.stringify({ orderNumber: "4703" }),
        result: JSON.stringify({ ok: true, data: { orderNumber: "4703", status: o4703.status, totalCents: o4703.totalCents, currency: o4703.currency } }),
        status: "SUCCESS",
        durationMs: 45,
      },
      {
        conversationId: c3.id,
        name: "refund_order",
        arguments: JSON.stringify({ orderNumber: "4703", amountCents: o4703.totalCents }),
        result: JSON.stringify({ ok: false, error: "Refund exceeds approval threshold.", data: { requiresApproval: true, amountCents: o4703.totalCents, thresholdCents } }),
        status: "FAILED",
        durationMs: 20,
      },
    ],
  });
  await prisma.escalation.create({
    data: {
      id: DEMO_ESCALATION_ID,
      orgId: org.id,
      conversationId: c3.id,
      reason: "Refund amount exceeds approval threshold",
      aiSummary: `Customer requested a full refund of ${money(o4703.totalCents)} for order #4703. The configured refund approval threshold is ${money(thresholdCents)}, so human approval is required.`,
      proposedAction: JSON.stringify({ action: "refund", orderNumber: "4703", amountCents: o4703.totalCents }),
      status: "OPEN",
    },
  });

  // Conversation 4: human request — escalated.
  const a4 = customers.A4.id;
  const c4 = await prisma.conversation.create({
    data: {
      id: demoConversationId("c4"),
      orgId: org.id,
      customerId: a4,
      channel: "WHATSAPP",
      status: "ESCALATED",
      intent: "human_request",
      aiConfidence: 0.92,
      escalationReason: "Customer requested to speak to a human",
      tags: JSON.stringify(["human-handoff"]),
    },
  });
  await prisma.message.createMany({
    data: [
      { conversationId: c4.id, role: "CUSTOMER", content: "I want to speak to a human." },
      { conversationId: c4.id, role: "ASSISTANT", content: "I've connected your request with our team. A human agent will take over shortly." },
    ],
  });

  // Conversation 5: lead qualification in progress (B2B prospect, synthetic).
  const a5 = customers.A5.id;
  const c5 = await prisma.conversation.create({
    data: {
      id: demoConversationId("c5"),
      orgId: org.id,
      customerId: a5,
      channel: "WEB",
      status: "AI_ACTIVE",
      intent: "lead_qualification",
      aiConfidence: 0.88,
      tags: JSON.stringify(["lead"]),
    },
  });
  await prisma.message.createMany({
    data: [
      { conversationId: c5.id, role: "CUSTOMER", content: "I run a 25-person company and want AI customer support." },
      { conversationId: c5.id, role: "ASSISTANT", content: "Thanks for reaching out! I'd love to understand how we can help. What's your name?" },
    ],
  });
  await prisma.lead.create({
    data: {
      orgId: org.id,
      customerId: a5,
      conversationId: c5.id,
      status: "NEW",
      company: "Demo Prospect Ltd",
      companySize: 25,
      problem: "want AI customer support",
    },
  });

  // Conversation 6: missing item — refunded automatically (below the threshold).
  const a10 = customers.A10.id;
  const o4781 = orderByNumber("4781");
  const missing = o4781.items.find((i) => i.missing);
  if (!missing) throw new Error("seed: order 4781 should have a missing item");
  const c6 = await prisma.conversation.create({
    data: {
      id: demoConversationId("c6"),
      orgId: org.id,
      customerId: a10,
      channel: "WHATSAPP",
      status: "RESOLVED",
      intent: "refund_request",
      aiConfidence: 0.9,
      tags: JSON.stringify(["refund", "missing-item", "resolved-by-ai"]),
      resolvedAt: new Date(Date.now() - 3 * DAY + 3600 * 1000),
      createdAt: new Date(Date.now() - 3 * DAY),
    },
  });
  await prisma.message.createMany({
    data: [
      {
        conversationId: c6.id,
        role: "CUSTOMER",
        content: `Order #4781 came without the ${missing.name}. I want a refund of ${money(o4781.refundedCents)} for it.`,
      },
      {
        conversationId: c6.id,
        role: "ASSISTANT",
        content: `I've refunded ${money(o4781.refundedCents)} on order #4781. It will appear on your original payment method within 5–7 business days.`,
      },
    ],
  });
  await prisma.toolCall.createMany({
    data: [
      {
        conversationId: c6.id,
        name: "get_order_status",
        arguments: JSON.stringify({ orderNumber: "4781" }),
        result: JSON.stringify({ ok: true, data: { orderNumber: "4781", status: o4781.status, totalCents: o4781.totalCents, currency: o4781.currency, items: o4781.items } }),
        status: "SUCCESS",
        durationMs: 39,
      },
      {
        conversationId: c6.id,
        name: "refund_order",
        arguments: JSON.stringify({ orderNumber: "4781", amountCents: o4781.refundedCents, reason: "Item out of stock" }),
        result: JSON.stringify({ ok: true, data: { orderNumber: "4781", amountCents: o4781.refundedCents, totalRefundedCents: o4781.refundedCents, refundedCents: o4781.refundedCents, remainingCents: o4781.totalCents - o4781.refundedCents, status: o4781.status, currency: o4781.currency, simulated: true } }),
        status: "SUCCESS",
        durationMs: 31,
      },
    ],
  });

  // --- More leads (synthetic business buyers, see src/lib/seed/admin-records.ts) ---
  for (const l of seedLeads) {
    const placed = new Date(Date.now() - l.daysAgo * DAY - 2 * 3600 * 1000);
    await prisma.lead.create({
      data: {
        orgId: org.id,
        customerId: customers[l.customer].id,
        status: l.status,
        score: l.score,
        email: demoLeadEmail(l.customer),
        company: l.company,
        companySize: l.companySize,
        problem: l.problem,
        budgetRange: l.budgetRange,
        timeline: l.timeline,
        notes: l.notes,
        qualifiedAt: l.status === "QUALIFIED" || l.status === "MEETING_SCHEDULED" ? placed : null,
        createdAt: placed,
      },
    });
  }

  // --- Tickets (each tied to a real order and, where there is one, its conversation) ---
  const seededConversations = { c3: c3.id, c4: c4.id, c6: c6.id };
  for (const t of seedTickets) {
    const order = t.orderNumber ? orderByNumber(t.orderNumber) : null;
    if (order && order.customer !== t.customer) throw new Error(`seed: ticket ${t.subject} has the wrong customer`);
    await prisma.ticket.create({
      data: {
        orgId: org.id,
        customerId: customers[t.customer].id,
        conversationId: t.conversation ? seededConversations[t.conversation] : null,
        subject: t.subject,
        description: t.description(order, money),
        status: t.status,
        priority: t.priority,
        assigneeUserId: t.assigned ? agent.id : null,
        createdAt: new Date(Date.now() - t.daysAgo * DAY - 3600 * 1000),
      },
    });
  }

  // --- Workflow runs (mix of states) ---
  await prisma.workflowRun.createMany({
    data: [
      {
        orgId: org.id,
        type: "LEAD_QUALIFICATION",
        status: "COMPLETED",
        payload: JSON.stringify({
          leadId: "seed-lead-1",
          conversationId: c5.id,
          firstName: "Customer",
          lastName: "A5",
          email: "customer.a5@example.com",
          company: "Demo Prospect Ltd",
          companySize: 25,
          budget: "$2000/mo",
          timeline: "next month",
          problem: "want AI customer support",
          score: 7,
        }),
        result: JSON.stringify({ demo: true }),
        attempts: 1,
        maxAttempts: 3,
        completedAt: new Date(Date.now() - 3600 * 1000),
      },
      {
        orgId: org.id,
        type: "SUPPORT_ESCALATION",
        status: "COMPLETED",
        payload: JSON.stringify({
          conversationId: c3.id,
          escalationId: "seed-escalation-1",
          reason: "Refund amount exceeds approval threshold",
          summary: "Customer requested a full refund above the configured approval threshold.",
          priority: "HIGH",
        }),
        result: JSON.stringify({ demo: true }),
        attempts: 1,
        maxAttempts: 3,
        completedAt: new Date(Date.now() - 1800 * 1000),
      },
      {
        orgId: org.id,
        type: "CRM_SYNC",
        status: "FAILED",
        payload: JSON.stringify({ note: "demo simulated failure" }),
        error: "Simulated HubSpot 500 — retry exhausted",
        attempts: 3,
        maxAttempts: 3,
        completedAt: new Date(Date.now() - 7200 * 1000),
      },
      {
        orgId: org.id,
        type: "FOLLOW_UP",
        status: "RETRYING",
        payload: JSON.stringify({
          leadId: "seed-lead-2",
          email: "customer.a2@example.com",
          company: "Demo Prospect Ltd",
          followUpDelayHours: 24,
        }),
        error: "n8n webhook temporarily unavailable",
        attempts: 2,
        maxAttempts: 3,
        nextRunAt: new Date(Date.now() + 30 * 1000),
      },
    ],
  });

  // --- Audit logs ---
  const events = [
    { event: "ai.request", integration: "CORE", status: "SUCCESS", ms: 310 },
    { event: "tool.get_order_status", integration: "CORE", status: "SUCCESS", ms: 42 },
    { event: "tool.search_knowledge_base", integration: "RAG", status: "SUCCESS", ms: 88 },
    { event: "crm.contact.sync", integration: "HUBSPOT", status: "SUCCESS", ms: 540, demo: true },
    { event: "whatsapp.message.sent", integration: "WHATSAPP", status: "SUCCESS", ms: 120, demo: true },
    { event: "n8n.lead_qualification", integration: "N8N", status: "SUCCESS", ms: 210, demo: true },
    { event: "crm.deal.sync", integration: "HUBSPOT", status: "FAILED", ms: 1500, demo: true },
    { event: "workflow.crm_sync", integration: "N8N", status: "RETRYING", ms: 0, demo: true },
  ] as const;

  for (const e of events) {
    await prisma.auditLog.create({
      data: {
        orgId: org.id,
        event: e.event,
        integration: e.integration,
        status: e.status,
        durationMs: e.ms,
        metadata: JSON.stringify({ demo: (e as { demo?: boolean }).demo ?? false }),
      },
    });
  }

  // --- Evaluation: a real run of the suite with the offline demo provider ---
  // Nothing here is typed in by hand: the harness classifies and plans each
  // case, and RAG retrieval runs against the knowledge base indexed above.
  const evalRun = await runAndPersistEval(org.id, evalCases, new DemoProvider());
  console.log(
    `  evaluation: ${evalRun.metrics.passed}/${evalRun.metrics.total} passed, RAG retrieval ${
      evalRun.metrics.ragSuccessRate == null ? "n/a" : `${Math.round(evalRun.metrics.ragSuccessRate * 100)}%`
    }`,
  );

  console.log("Seed complete.");
  console.log("  Admin login: admin@agentdesk.ai / admin123");
  console.log("  Agent login: agent@agentdesk.ai / agent123");
  console.log(`  Org id: ${org.id}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
