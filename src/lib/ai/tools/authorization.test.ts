import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { getTool } from "./index";
import { prisma } from "@/lib/db";
import { defaultSettings, serializeSettings } from "@/lib/settings";
import type { ToolContext } from "../types";
import { DEMO_SHOPPER_EXTERNAL_ID } from "@/lib/security/mode";

// These tests toggle DEMO_MODE; run sequentially within the file.
describe("order ownership (connected mode)", () => {
  let ctxOwner: ToolContext;
  let ctxOther: ToolContext;
  let ctxSeeded: ToolContext;

  beforeAll(async () => {
    const org = await prisma.organization.create({
      data: { name: "Authz Org", slug: `authz-${Date.now()}`, settings: serializeSettings(defaultSettings) },
    });
    const owner = await prisma.customer.create({ data: { orgId: org.id, name: "Owner", externalId: "authz-owner" } });
    const other = await prisma.customer.create({ data: { orgId: org.id, name: "Other", externalId: "authz-other" } });
    await prisma.order.create({
      data: { orgId: org.id, customerId: owner.id, orderNumber: "9001", status: "PROCESSING", totalCents: 5000, placedAt: new Date(), items: "[]" },
    });
    // externalId is globally unique and test files share one DB: take it over.
    const shopper = await prisma.customer.upsert({
      where: { externalId: DEMO_SHOPPER_EXTERNAL_ID },
      update: { orgId: org.id },
      create: { orgId: org.id, name: "Customer A1", externalId: DEMO_SHOPPER_EXTERNAL_ID },
    });
    const seeded = await prisma.customer.upsert({
      where: { externalId: "demo_customer_a2" },
      update: { orgId: org.id },
      create: { orgId: org.id, name: "Customer A2", externalId: "demo_customer_a2" },
    });
    await prisma.order.create({
      data: { orgId: org.id, customerId: shopper.id, orderNumber: "9002", status: "SHIPPED", totalCents: 2489, currency: "BRL", placedAt: new Date(), items: "[]" },
    });
    const convSeeded = await prisma.conversation.create({ data: { orgId: org.id, customerId: seeded.id, channel: "WEB" } });
    const convOwner = await prisma.conversation.create({ data: { orgId: org.id, customerId: owner.id, channel: "WEB" } });
    const convOther = await prisma.conversation.create({ data: { orgId: org.id, customerId: other.id, channel: "WEB" } });
    ctxOwner = { orgId: org.id, organization: org, customer: owner, conversationId: convOwner.id };
    ctxOther = { orgId: org.id, organization: org, customer: other, conversationId: convOther.id };
    ctxSeeded = { orgId: org.id, organization: org, customer: seeded, conversationId: convSeeded.id };
  });

  afterAll(async () => {
    delete process.env.DEMO_MODE;
    await prisma.$disconnect();
  });

  it("in demo mode an anonymous visitor acts as the demo shopper (A1) only", async () => {
    process.env.DEMO_MODE = "true";
    // ctxOther is an anonymous visitor; 9002 belongs to the demo shopper, 9001 to "Owner".
    const shopperOrder = await getTool("get_order_status")!.execute({ orderNumber: "9002" }, ctxOther);
    expect(shopperOrder.ok).toBe(true);

    const someoneElse = await getTool("get_order_status")!.execute({ orderNumber: "9001" }, ctxOther);
    expect(someoneElse.ok).toBe(false);
    expect(someoneElse.error).toContain("No order found");

    const refund = await getTool("refund_order")!.execute({ orderNumber: "9001", amountCents: 100 }, ctxOther);
    expect(refund.ok).toBe(false);
  });

  it("in demo mode a seeded customer does not inherit the demo shopper identity", async () => {
    process.env.DEMO_MODE = "true";
    const res = await getTool("get_order_status")!.execute({ orderNumber: "9002" }, ctxSeeded);
    expect(res.ok).toBe(false);
  });

  it("in connected mode the demo shopper delegation does not exist", async () => {
    process.env.DEMO_MODE = "false";
    const res = await getTool("get_order_status")!.execute({ orderNumber: "9002" }, ctxOther);
    expect(res.ok).toBe(false);
  });

  it("in connected mode the owner can read the order", async () => {
    process.env.DEMO_MODE = "false";
    const res = await getTool("get_order_status")!.execute({ orderNumber: "9001" }, ctxOwner);
    expect(res.ok).toBe(true);
  });

  it("in connected mode another customer cannot read or refund the order", async () => {
    process.env.DEMO_MODE = "false";
    const read = await getTool("get_order_status")!.execute({ orderNumber: "9001" }, ctxOther);
    expect(read.ok).toBe(false);
    expect(read.error).toContain("No order found"); // no existence leak

    const refund = await getTool("refund_order")!.execute({ orderNumber: "9001", amountCents: 100 }, ctxOther);
    expect(refund.ok).toBe(false);

    // The order must be untouched.
    const order = await prisma.order.findUnique({ where: { orgId_orderNumber: { orgId: ctxOwner.orgId, orderNumber: "9001" } } });
    expect(order?.status).toBe("PROCESSING");
  });

  it("rejects refunds exceeding the remaining balance", async () => {
    process.env.DEMO_MODE = "false";
    // 6000 <= approval threshold (10000) but > order total (5000) → balance error.
    const res = await getTool("refund_order")!.execute({ orderNumber: "9001", amountCents: 6000 }, ctxOwner);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/remaining balance/i);
  });
});
