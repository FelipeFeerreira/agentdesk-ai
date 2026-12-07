import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { cache } from "react";
import type { Role } from "@prisma/client";
import { prisma } from "@/lib/db";

const SESSION_COOKIE = "agentdesk_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionPayload {
  userId: string;
  orgId: string;
  name: string;
  email: string;
  role: Role;
}

function getSecret(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("AUTH_SECRET is not set. See .env.example");
  }
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSecret());
}

export async function verifySessionToken(
  token: string,
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    if (!payload.userId || !payload.orgId || !payload.role) return null;
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

export async function setSessionCookie(token: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

/**
 * Secure cookies require HTTPS. Default is secure in production, but a local
 * HTTP demo (e.g. Playwright/CI against `next start` on localhost) can opt out
 * with SESSION_COOKIE_SECURE=false. Never disable this on a real HTTPS deploy.
 */
function isSecureCookie(): boolean {
  const override = process.env.SESSION_COOKIE_SECURE;
  if (override === "true") return true;
  if (override === "false") return false;
  return process.env.NODE_ENV === "production";
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export async function getSessionToken(): Promise<string | undefined> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value;
}

/**
 * What the request's session cookie points at:
 *  - none:  no cookie;
 *  - stale: a cookie that no longer identifies a user of an existing org
 *           (bad or expired token, user deleted, org recreated by a reseed);
 *  - valid: the user exists in the org the token names.
 * A signed token alone is not enough: every page filters by the session's
 * orgId, and an orphan orgId renders empty screens instead of an error.
 */
export type SessionLookup =
  | { status: "none" }
  | { status: "stale" }
  | { status: "valid"; session: SessionPayload };

export const resolveSession = cache(async (): Promise<SessionLookup> => {
  const token = await getSessionToken();
  if (!token) return { status: "none" };
  const payload = await verifySessionToken(token);
  if (!payload) return { status: "stale" };
  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: { orgId: true, role: true, name: true, email: true },
  });
  if (!user || user.orgId !== payload.orgId) return { status: "stale" };
  // Role and profile come from the database, not from the cookie.
  return { status: "valid", session: { ...payload, role: user.role, name: user.name, email: user.email } };
});

/**
 * Resolve the current authenticated user for a server request.
 * Returns null when there is no valid session (none or stale).
 */
export const getCurrentSession = cache(async (): Promise<SessionPayload | null> => {
  const lookup = await resolveSession();
  return lookup.status === "valid" ? lookup.session : null;
});

/** Where a stale session is sent: a route that clears the cookie, then /login. */
export const SESSION_EXPIRED_PATH = "/api/auth/session-expired";

export { SESSION_COOKIE };
