import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { WebChat } from "./web-chat";

export default function ChatPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)]">
      <header className="flex h-14 items-center justify-between border-b border-ink-200 bg-white px-5">
        <div className="flex items-center gap-2.5">
          <BrandMark />
          <span className="text-[14px] font-semibold text-ink-900">AgentDesk AI</span>
          <span className="rounded-sm border border-ink-300 bg-ink-50 px-1.5 py-0.5 text-[11px] font-medium text-ink-700">
            Demo
          </span>
        </div>
        <Link
          href="/overview"
          className="text-[13px] font-medium text-brand-700 hover:text-brand-800 hover:underline"
        >
          Open admin dashboard →
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-6">
        <div className="mb-4">
          <h1 className="text-[20px] font-semibold leading-7 text-ink-900">Web Chat</h1>
          <p className="text-[13px] text-ink-500">
            Talk to the AI agent — order tracking, refunds, knowledge base and lead qualification.
          </p>
        </div>
        <div className="h-[min(640px,calc(100vh-11rem))] rounded-md border border-ink-200 bg-white shadow-[var(--shadow-card)]">
          <WebChat />
        </div>
      </main>
    </div>
  );
}
