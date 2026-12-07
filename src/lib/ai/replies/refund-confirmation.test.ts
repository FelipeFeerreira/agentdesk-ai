import { describe, it, expect, afterAll } from "vitest";
import { prisma } from "@/lib/db";
import { demoCustomerWithOrders } from "./setup";

afterAll(() => {
  delete process.env.DEMO_MODE;
});

describe("refund confirmation reports THIS refund, not the order's running total", () => {
  it("second refund on an order: says R$5.00 refunded now and R$8.49 in total", async () => {
    const { ask, orgId } = await demoCustomerWithOrders("conf", [
      { orderNumber: "8001", status: "DELIVERED", totalCents: 1547, refundedCents: 349 },
    ]);
    const { result, conversationId } = await ask("I want a refund of $5 for order #8001, a bottle leaked.");

    expect(result.escalated).toBe(false);
    expect(result.assistantContent).toMatch(/refunded R\$5\.00 on order #?8001/i);
    expect(result.assistantContent).toContain("R$8.49 refunded on this order in total");
    expect(result.assistantContent).not.toMatch(/refund of R\$8\.49/);

    const call = await prisma.toolCall.findFirstOrThrow({ where: { conversationId, name: "refund_order" } });
    expect(JSON.parse(call.result!).data).toMatchObject({ amountCents: 500, totalRefundedCents: 849 });
    const order = await prisma.order.findUniqueOrThrow({ where: { orgId_orderNumber: { orgId, orderNumber: "8001" } } });
    expect(order.refundedCents).toBe(849);
  });

  it("first refund on an order: no redundant total", async () => {
    const { ask } = await demoCustomerWithOrders("conf1", [
      { orderNumber: "8002", status: "SHIPPED", totalCents: 2489 },
    ]);
    const { result } = await ask("I want a refund of $5 for order #8002.");
    expect(result.assistantContent).toMatch(/refunded R\$5\.00 on order #?8002/i);
    expect(result.assistantContent).not.toMatch(/in total/);
  });
});
