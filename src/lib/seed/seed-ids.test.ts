import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { DEMO_ADMIN_USER_ID, DEMO_AGENT_USER_ID, DEMO_ORG_ID, demoOrderId } from "./ids";
import { storeOrders } from "./store-orders";

/**
 * Runs the real seed twice against a throwaway SQLite file (never dev.db) and
 * checks that the ids a session cookie or a bookmarked link depend on do not
 * change. A reseed that renamed them left signed-in admins on empty screens.
 */
const DIR = resolve("prisma/.test-dbs");
const FILE = `seed-ids-${process.pid}-${Date.now()}.db`;
const URL_ = `file:./.test-dbs/${FILE}`;
const env = { ...process.env, DATABASE_URL: URL_ };

const execFileAsync = promisify(execFile);

/**
 * Async on purpose: the seed takes minutes. A synchronous call blocks the
 * worker's event loop, and Vitest then reports "Timeout calling onTaskUpdate"
 * even when every assertion passed.
 */
async function run(args: string[]) {
  await execFileAsync(process.execPath, args, { env, timeout: 240_000 });
}

async function snapshotIds() {
  const db = new PrismaClient({ datasourceUrl: URL_ });
  try {
    return {
      orgs: (await db.organization.findMany({ select: { id: true }, orderBy: { id: "asc" } })).map((r) => r.id),
      users: (await db.user.findMany({ select: { id: true, email: true }, orderBy: { id: "asc" } })),
      orders: (await db.order.findMany({ select: { id: true, orderNumber: true }, orderBy: { id: "asc" } })),
      customers: (await db.customer.findMany({ select: { id: true }, orderBy: { id: "asc" } })).map((r) => r.id),
      conversations: (await db.conversation.findMany({ select: { id: true }, orderBy: { id: "asc" } })).map((r) => r.id),
    };
  } finally {
    await db.$disconnect();
  }
}

describe("demo seed keeps stable ids across reseeds", () => {
  let first: Awaited<ReturnType<typeof snapshotIds>>;
  let second: Awaited<ReturnType<typeof snapshotIds>>;

  beforeAll(async () => {
    mkdirSync(DIR, { recursive: true });
    await run([resolve("node_modules/prisma/build/index.js"), "db", "push", "--skip-generate", "--accept-data-loss"]);
    const tsx = resolve("node_modules/tsx/dist/cli.mjs");
    await run([tsx, "prisma/seed.ts"]);
    first = await snapshotIds();
    await run([tsx, "prisma/seed.ts"]);
    second = await snapshotIds();
  }, 240_000);

  afterAll(() => {
    for (const s of ["", "-journal", "-wal", "-shm"]) {
      const f = resolve(DIR, `${FILE}${s}`);
      if (existsSync(f)) rmSync(f, { force: true });
    }
  });

  it("organization and users: fixed ids, identical after the second seed", () => {
    expect(first.orgs).toEqual([DEMO_ORG_ID]);
    expect(first.users.map((u) => u.id).sort()).toEqual([DEMO_ADMIN_USER_ID, DEMO_AGENT_USER_ID].sort());
    expect(second.orgs).toEqual(first.orgs);
    expect(second.users).toEqual(first.users);
  });

  it("the 40 orders keep their ids", () => {
    expect(first.orders).toHaveLength(storeOrders.length);
    for (const o of first.orders) expect(o.id).toBe(demoOrderId(o.orderNumber));
    expect(second.orders).toEqual(first.orders);
  });

  it("customers and the walkthrough conversations keep their ids", () => {
    expect(first.customers).toHaveLength(10);
    expect(first.conversations).toHaveLength(6);
    expect(second.customers).toEqual(first.customers);
    expect(second.conversations).toEqual(first.conversations);
  });
});
