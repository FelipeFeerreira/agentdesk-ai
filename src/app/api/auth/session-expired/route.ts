import { NextResponse } from "next/server";
import { resolveSession, SESSION_COOKIE } from "@/lib/auth/session";

/**
 * requireUser sends a stale session here (pages cannot change cookies while
 * rendering). Only an invalid session is cleared: a prefetch or a crawler
 * hitting this URL cannot sign out a user whose session is still valid.
 */
export async function GET(request: Request) {
  const lookup = await resolveSession();
  if (lookup.status === "valid") {
    return NextResponse.redirect(new URL("/overview", request.url), 303);
  }
  const res = NextResponse.redirect(new URL("/login?expired=1", request.url), 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
