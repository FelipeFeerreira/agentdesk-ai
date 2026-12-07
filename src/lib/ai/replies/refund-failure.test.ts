import { describe, it, expect, afterAll } from "vitest";
import { prisma } from "@/lib/db";
import { demoCustomerWithOrders } from "./setup";

afterAll(() => {
  delete process.env.DEMO_MODE;
});

describe("a refund the tool rejects is really handed to a human", () => {
  it("cancelled order: real escalation, honest reply, audit trail", async () => {
    const { ask } = await demoCustomerWithOrders("fail", [
      { orderNumber: "8101", status: "CANCELLED", totalCents: 1575 },
    ]);
    const { result, conversationId } = await ask("I want a refund of $5 for order #8101.");

    // The reply must not claim something that did not happen.
    expect(result.assistantContent).not.toMatch(/flagged it/i);
    expect(result.assistantContent).toMatch(/couldn't process that refund/i);
    expect(result.assistantContent).toMatch(/cancelled/i);

    // ...and what it does claim must exist.
    expect(result.escalated).toBe(true);
    expect(result.status).toBe("NEEDS_HUMAN_REVIEW");
    const esc = await prisma.escalation.findFirstOrThrow({ where: { conversationId } });
    expect(esc.reason).toMatch(/refund could not be processed/i);
    expect(esc.aiSummary).toMatch(/cancelled/i);

    const events = (await prisma.auditLog.findMany({ where: { conversationId } })).map((a) => a.event);
    expect(events).toContain("tool.refund_order.failed");
    expect(events).toContain("escalation.created");
  });

  it("amount above the remaining balance: same path, the reason is the balance", async () => {
    const { ask } = await demoCustomerWithOrders("fail2", [
      { orderNumber: "8102", status: "DELIVERED", totalCents: 2180, refundedCents: 1460 },
    ]);
    const { result, conversationId } = await ask("I want a refund of $9 for order #8102.");
    expect(result.escalated).toBe(true);
    expect(result.assistantContent).toMatch(/remaining balance/i);
    const esc = await prisma.escalation.findFirstOrThrow({ where: { conversationId } });
    expect(esc.aiSummary).toMatch(/remaining balance/i);
  });
});
