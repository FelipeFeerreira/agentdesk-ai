import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/db";
import { enqueueJob, processJob } from "./jobs";
import { defaultSettings, serializeSettings } from "@/lib/settings";

let orgId: string;

beforeAll(async () => {
  const org = await prisma.organization.create({
    data: { name: "Jobs Org", slug: `jobs-${Date.now()}`, settings: serializeSettings(defaultSettings) },
  });
  orgId = org.id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("job claiming", () => {
  it("skips a job another worker already claimed", async () => {
    const job = await enqueueJob({ orgId, type: "GENERIC", payload: {}, idempotencyKey: `claim-${Date.now()}` });
    await prisma.workflowRun.update({
      where: { id: job.id },
      data: { status: "PROCESSING", attempts: 1 },
    });

    const result = await processJob(job.id);

    expect(result.status).toBe("PROCESSING");
    const after = await prisma.workflowRun.findUniqueOrThrow({ where: { id: job.id } });
    expect(after.attempts).toBe(1);
  });

  it("runs a pending job exactly once", async () => {
    const job = await enqueueJob({ orgId, type: "GENERIC", payload: {}, idempotencyKey: `once-${Date.now()}` });

    const [a, b] = await Promise.all([processJob(job.id), processJob(job.id)]);

    const after = await prisma.workflowRun.findUniqueOrThrow({ where: { id: job.id } });
    expect(after.attempts).toBe(1);
    expect(after.status).toBe("COMPLETED");
    expect([a.status, b.status]).toContain("COMPLETED");
  });
});
