import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import { prisma } from "@/lib/db";

// A session cookie set per test; next/headers is not available outside Next.
let cookieValue: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "agentdesk_session" && cookieValue ? { name, value: cookieValue } : undefined),
    set: () => {},
    delete: () => {
      cookieValue = undefined;
    },
  }),
}));

const { createSessionToken, getCurrentSession, SESSION_EXPIRED_PATH } = await import("./session");
const { requireUser } = await import("./guards");
const { GET: sessionExpired } = await import("@/app/api/auth/session-expired/route");

/** Next's redirect() throws; its digest carries the target. */
async function redirectTarget(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    const digest = (e as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return digest.split(";")[2];
    throw e;
  }
  throw new Error("expected a redirect, got a result");
}

describe("session: a cookie for a user that no longer exists", () => {
  const stamp = Date.now();
  let orgId: string;
  let userId: string;
  let token: string;

  beforeAll(async () => {
    process.env.AUTH_SECRET = `test-${crypto.randomUUID()}-${crypto.randomUUID()}`;
    const org = await prisma.organization.create({ data: { name: "Session Org", slug: `session-${stamp}` } });
    orgId = org.id;
    const user = await prisma.user.create({
      data: { orgId, email: `session-${stamp}@example.com`, passwordHash: "x", name: "Session User", role: "ADMIN" },
    });
    userId = user.id;
    token = await createSessionToken({ userId, orgId, name: user.name, email: user.email, role: "ADMIN" });
  });

  beforeEach(() => {
    cookieValue = undefined;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("valid session: requireUser returns the user", async () => {
    cookieValue = token;
    await expect(requireUser()).resolves.toMatchObject({ userId, orgId, role: "ADMIN" });
  });

  it("no cookie: redirect to /login", async () => {
    expect(await redirectTarget(requireUser())).toBe("/login");
  });

  it("tampered token: treated as stale, never as a user", async () => {
    cookieValue = `${token.slice(0, -4)}abcd`;
    expect(await getCurrentSession()).toBeNull();
    expect(await redirectTarget(requireUser())).toBe(SESSION_EXPIRED_PATH);
  });

  it("token for a user in another org (org recreated): stale", async () => {
    const other = await createSessionToken({ userId, orgId: "org_that_was_reseeded", name: "x", email: "x@example.com", role: "ADMIN" });
    cookieValue = other;
    expect(await getCurrentSession()).toBeNull();
    expect(await redirectTarget(requireUser())).toBe(SESSION_EXPIRED_PATH);
  });

  it("the expiry route clears a stale cookie and sends to /login", async () => {
    cookieValue = await createSessionToken({ userId: "user_gone", orgId, name: "x", email: "x@example.com", role: "ADMIN" });
    const res = await sessionExpired(new Request("http://localhost/api/auth/session-expired"));
    expect(res.status).toBe(303);
    expect(new URL(res.headers.get("location")!).pathname + new URL(res.headers.get("location")!).search).toBe("/login?expired=1");
    expect(res.headers.get("set-cookie")).toMatch(/agentdesk_session=;/);
  });

  it("the expiry route does NOT sign out a valid session (prefetch-safe)", async () => {
    cookieValue = token;
    const res = await sessionExpired(new Request("http://localhost/api/auth/session-expired"));
    expect(new URL(res.headers.get("location")!).pathname).toBe("/overview");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("user deleted after sign-in (the reseed case): redirect, never an empty page", async () => {
    cookieValue = token;
    await prisma.user.delete({ where: { id: userId } });
    expect(await getCurrentSession()).toBeNull();
    expect(await redirectTarget(requireUser())).toBe(SESSION_EXPIRED_PATH);
  });
});
