import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/db";
import { defaultSettings, serializeSettings } from "@/lib/settings";
import { recordConversationUsage } from "./usage";
import { DemoProvider } from "./providers/demo";
import type { LLMProvider } from "./types";

function liveLike(usage: NonNullable<LLMProvider["usage"]>): LLMProvider {
  const p = new DemoProvider() as unknown as LLMProvider;
  return Object.assign(p, { name: "openai", isDemo: false, model: "deepseek-flash", usage });
}

describe("recordConversationUsage", () => {
  it("accumulates tokens and cost per conversation across messages", async () => {
    const org = await prisma.organization.create({
      data: { name: "Usage Org", slug: `usage-${Date.now()}`, settings: serializeSettings(defaultSettings) },
    });
    const customer = await prisma.customer.create({ data: { orgId: org.id, name: "U", externalId: `usage-${Date.now()}` } });
    const conv = await prisma.conversation.create({ data: { orgId: org.id, customerId: customer.id } });

    await recordConversationUsage(conv.id, liveLike({ calls: 3, promptTokens: 1000, cachedPromptTokens: 0, completionTokens: 80, totalTokens: 1080, costUsd: 0.0004 }));
    await recordConversationUsage(conv.id, liveLike({ calls: 2, promptTokens: 500, cachedPromptTokens: 0, completionTokens: 20, totalTokens: 520, costUsd: 0.0001 }));

    const after = await prisma.conversation.findUniqueOrThrow({ where: { id: conv.id } });
    expect(after.llmModel).toBe("deepseek-flash");
    expect(after.llmCalls).toBe(5);
    expect(after.promptTokens).toBe(1500);
    expect(after.completionTokens).toBe(100);
    expect(after.costUsd).toBeCloseTo(0.0005, 10);
  });

  it("is a no-op for the offline demo provider", async () => {
    const org = await prisma.organization.create({
      data: { name: "Usage Org 2", slug: `usage2-${Date.now()}`, settings: serializeSettings(defaultSettings) },
    });
    const customer = await prisma.customer.create({ data: { orgId: org.id, name: "U", externalId: `usage2-${Date.now()}` } });
    const conv = await prisma.conversation.create({ data: { orgId: org.id, customerId: customer.id } });
    await recordConversationUsage(conv.id, new DemoProvider());
    const after = await prisma.conversation.findUniqueOrThrow({ where: { id: conv.id } });
    expect(after.llmCalls).toBe(0);
    expect(after.costUsd).toBe(0);
  });
});
