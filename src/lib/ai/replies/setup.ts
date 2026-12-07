import { prisma } from "@/lib/db";
import { defaultSettings, serializeSettings } from "@/lib/settings";
import { handleCustomerMessage } from "@/lib/ai/agent";

/** One org, one customer who owns the given orders, demo provider. */
export async function demoCustomerWithOrders(
  tag: string,
  orders: { orderNumber: string; status: string; totalCents: number; refundedCents?: number; items?: unknown[] }[],
) {
  process.env.DEMO_MODE = "true";
  const stamp = `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const org = await prisma.organization.create({
    data: { name: `Replies ${tag}`, slug: stamp, settings: serializeSettings(defaultSettings) },
  });
  const customer = await prisma.customer.create({ data: { orgId: org.id, name: "Customer T", externalId: `t_${stamp}` } });
  for (const o of orders) {
    await prisma.order.create({
      data: {
        orgId: org.id,
        customerId: customer.id,
        orderNumber: o.orderNumber,
        status: o.status,
        totalCents: o.totalCents,
        refundedCents: o.refundedCents ?? 0,
        currency: "BRL",
        placedAt: new Date(),
        items: JSON.stringify(o.items ?? []),
      },
    });
  }
  async function ask(message: string) {
    const conv = await prisma.conversation.create({ data: { orgId: org.id, customerId: customer.id, channel: "WEB" } });
    const result = await handleCustomerMessage({ orgId: org.id, customerId: customer.id, conversationId: conv.id, channel: "WEB", message });
    return { result, conversationId: conv.id };
  }
  return { orgId: org.id, ask };
}
