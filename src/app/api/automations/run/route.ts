import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { requireUser } from "@/lib/auth/guards";
import { processDueJobs } from "@/lib/automation/jobs";

/** A scheduler (e.g. Vercel Cron) has no session: let it in with a bearer secret. */
function isCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization") ?? "";
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export async function POST(request: Request) {
  if (!isCron(request)) await requireUser();
  const processed = await processDueJobs();
  return NextResponse.json({ ok: true, processed });
}

// Vercel Cron calls with GET and the same bearer header.
export const GET = POST;
