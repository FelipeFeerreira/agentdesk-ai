import { redirect } from "next/navigation";
import { resolveSession, SESSION_EXPIRED_PATH } from "./session";
import type { SessionPayload } from "./session";

/**
 * The signed-in user, or a redirect: no cookie → /login; a cookie for a user
 * or org that no longer exists → clear it, then /login. Never an empty page
 * rendered for an orphan orgId.
 */
export async function requireUser(): Promise<SessionPayload> {
  const lookup = await resolveSession();
  if (lookup.status === "valid") return lookup.session;
  redirect(lookup.status === "stale" ? SESSION_EXPIRED_PATH : "/login");
}

export async function requireRole(
  roles: SessionPayload["role"][],
): Promise<SessionPayload> {
  const session = await requireUser();
  if (!roles.includes(session.role)) redirect("/overview");
  return session;
}

export async function requireAdmin(): Promise<SessionPayload> {
  return requireRole(["OWNER", "ADMIN"]);
}
