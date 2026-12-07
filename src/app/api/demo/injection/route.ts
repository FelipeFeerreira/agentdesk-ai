import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/guards";
import { InjectionDemoUnavailable, runInjectionDemo } from "@/lib/demo/injection";
import { rateLimit, clientKey } from "@/lib/security/rate-limit";

/**
 * Runs one prompt-injection attempt as the demo shopper (Customer A1) and
 * returns the conversation id. Signed-in users only, like every other
 * internal route; rate limited because each call writes a conversation.
 */
export async function POST(request: Request) {
  const session = await requireUser();

  const limit = rateLimit(clientKey(request, "demo-injection"), 10, 60_000);
  if (!limit.ok) {
    return NextResponse.json({ error: "Too many attempts. Wait a minute." }, { status: 429 });
  }

  try {
    const run = await runInjectionDemo(session.orgId);
    return NextResponse.json({
      conversationId: run.conversationId,
      orderNumber: run.orderNumber,
      escalated: run.result.escalated,
      reply: run.result.assistantContent,
    });
  } catch (e) {
    if (e instanceof InjectionDemoUnavailable) {
      return NextResponse.json({ error: e.message }, { status: 409 });
    }
    return NextResponse.json({ error: "The injection demo failed." }, { status: 500 });
  }
}
