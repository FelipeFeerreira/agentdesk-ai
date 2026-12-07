import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";

const STEPS = [
  { label: "Customer", sub: "WhatsApp or web chat" },
  { label: "Application API", sub: "Ingest & idempotency" },
  { label: "AI Agent", sub: "Intent + tool calling" },
  { label: "Tools & data", sub: "RAG, CRM, orders" },
  { label: "Response", sub: "Structured result" },
];

const FEATURES = [
  {
    title: "Tool-calling agent",
    desc: "Orders, customers, tickets and refunds are resolved through validated tools — the model never invents data.",
  },
  {
    title: "RAG knowledge base",
    desc: "Policies and docs are chunked, embedded and retrieved with source citations.",
  },
  {
    title: "n8n automations",
    desc: "Qualified leads, escalations and follow-ups flow through documented, importable workflows.",
  },
  {
    title: "Human-in-the-loop",
    desc: "Sensitive actions and low-confidence cases escalate for review with a clear decision summary.",
  },
  {
    title: "Observability",
    desc: "Every tool call, CRM sync and webhook is logged with status, latency and retries.",
  },
  {
    title: "Measured, not claimed",
    desc: "An evaluation suite runs 110 scenarios and records accuracy, latency and token cost per run.",
  },
];

const primary =
  "inline-flex h-10 items-center rounded-md bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700";
const outline =
  "inline-flex h-10 items-center rounded-md border border-ink-300 bg-white px-4 text-sm font-medium text-ink-800 hover:bg-ink-50";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[var(--background)] text-ink-900">
      <header className="border-b border-ink-200 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-sm font-semibold">AgentDesk AI</span>
          </div>
          <nav className="flex items-center gap-4">
            <Link href="/chat" className="text-[13px] font-medium text-ink-700 hover:text-ink-900">
              Try the demo
            </Link>
            <Link
              href="/login"
              className="inline-flex h-8 items-center rounded-md bg-ink-900 px-3.5 text-[13px] font-medium text-white hover:bg-ink-800"
            >
              Sign in
            </Link>
          </nav>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-6 pt-16 pb-14">
        <p className="text-[13px] font-medium text-brand-700">AI customer operations platform</p>
        <h1 className="mt-3 max-w-3xl text-3xl font-semibold leading-tight sm:text-[40px] sm:leading-[48px]">
          AI agents that actually work with your business.
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-ink-500">
          Customer support, lead qualification and business automation connected to your real data,
          tools and workflows — not just a chatbot.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Link href="/chat" className={primary}>
            Try the live demo
          </Link>
          <Link href="/login" className={outline}>
            View the dashboard
          </Link>
        </div>
      </section>

      <section className="border-y border-ink-200 bg-white py-12">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-lg font-semibold">How it works</h2>
          <p className="mt-1 text-sm text-ink-500">
            Every message flows through a tool-calling agent that works with real data.
          </p>
          <ol className="mt-6 grid grid-cols-1 divide-y divide-ink-200 rounded-md border border-ink-200 md:grid-cols-5 md:divide-x md:divide-y-0">
            {STEPS.map((s, i) => (
              <li key={s.label} className="p-4">
                <div className="font-mono text-[11px] font-medium text-brand-700">
                  {String(i + 1).padStart(2, "0")}
                </div>
                <div className="mt-1 text-sm font-medium text-ink-900">{s.label}</div>
                <div className="text-[13px] text-ink-500">{s.sub}</div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-12">
        <h2 className="text-lg font-semibold">Built for real operations</h2>
        <div className="mt-6 grid grid-cols-1 gap-px overflow-hidden rounded-md border border-ink-200 bg-ink-200 md:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="bg-white p-5">
              <h3 className="text-sm font-semibold text-ink-900">{f.title}</h3>
              <p className="mt-1.5 text-[13px] leading-6 text-ink-500">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-ink-200 bg-white py-12">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-semibold">See the agent in action</h2>
            <p className="mt-1 text-sm text-ink-500">
              No signup, no API keys — the demo runs fully offline with deterministic AI behaviour.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/chat" className={primary}>
              Open web chat demo
            </Link>
            <Link href="/login" className={outline}>
              Explore the dashboard
            </Link>
          </div>
        </div>
      </section>

      <footer className="mx-auto max-w-6xl px-6 py-6 text-xs text-ink-500">
        AgentDesk AI — a full-stack AI customer operations platform. Demo data is simulated and
        clearly labelled.
      </footer>
    </div>
  );
}
