/**
 * Demo-mode gate — the single source of truth for "am I allowed to touch the
 * outside world / enforce production authorization".
 *
 * When demo mode is active (the default), the application must never perform an
 * external side effect (LLM, CRM, WhatsApp, n8n, embeddings) regardless of
 * which credentials happen to be present, and it intentionally shares the
 * seeded fictional fixtures for the walkthrough.
 */
export function isDemoMode(): boolean {
  return (process.env.DEMO_MODE ?? "true") !== "false";
}

/**
 * Demo identity. In demo mode an anonymous visitor (web chat or WhatsApp) is
 * treated as signed in as this seeded demo shopper ("Customer A1"), so the
 * walkthrough can look up A1's orders while order ownership stays ENFORCED:
 * orders of every other customer remain invisible. Seeded customers never
 * inherit this identity. Connected mode has no such delegation.
 */
export const DEMO_SHOPPER_EXTERNAL_ID = "demo_customer_a1";
export const SEEDED_DEMO_CUSTOMER_PREFIX = "demo_customer_";
