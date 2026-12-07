import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

type Tone = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

/**
 * Semantic colour is reserved for risk:
 *   warning (amber) = needs a human decision · danger (red) = blocked/failed ·
 *   success (green) = completed. Everything else is neutral or the accent.
 * "info" is kept as an alias of the accent so existing call sites stay valid.
 */
const tones: Record<Tone, string> = {
  neutral: "bg-ink-50 text-ink-700 border-ink-200",
  brand: "bg-brand-50 text-brand-800 border-brand-200",
  success: "bg-emerald-50 text-emerald-800 border-emerald-200",
  warning: "bg-amber-50 text-amber-800 border-amber-300",
  danger: "bg-red-50 text-red-800 border-red-200",
  info: "bg-brand-50 text-brand-800 border-brand-200",
};

const dots: Record<Tone, string> = {
  neutral: "bg-ink-400",
  brand: "bg-brand-500",
  success: "bg-emerald-600",
  warning: "bg-amber-500",
  danger: "bg-red-600",
  info: "bg-brand-500",
};

export function Badge({
  tone = "neutral",
  children,
  className,
  dot,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded-sm border px-1.5 text-[12px] font-medium leading-none",
        tones[tone],
        className,
      )}
    >
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full", dots[tone])} aria-hidden />}
      {children}
    </span>
  );
}

// --- Status → tone helpers (single source of truth) ---

export function conversationStatusTone(status: string): { tone: Tone; label: string } {
  switch (status) {
    case "AI_ACTIVE":
      return { tone: "brand", label: "AI Active" };
    case "WAITING":
      return { tone: "neutral", label: "Waiting" };
    case "RESOLVED":
      return { tone: "success", label: "Resolved" };
    case "NEEDS_HUMAN_REVIEW":
      return { tone: "warning", label: "Needs Review" };
    case "HUMAN_ACTIVE":
      return { tone: "brand", label: "Human Active" };
    case "ESCALATED":
      return { tone: "warning", label: "Escalated" };
    default:
      return { tone: "neutral", label: status };
  }
}

export function leadStatusTone(status: string): { tone: Tone; label: string } {
  switch (status) {
    case "NEW":
      return { tone: "neutral", label: "New" };
    case "UNQUALIFIED":
      return { tone: "neutral", label: "Unqualified" };
    case "NEEDS_MORE_INFO":
      return { tone: "neutral", label: "Needs Info" };
    case "QUALIFIED":
      return { tone: "success", label: "Qualified" };
    case "MEETING_SCHEDULED":
      return { tone: "brand", label: "Meeting Scheduled" };
    default:
      return { tone: "neutral", label: status };
  }
}

export function ticketStatusTone(status: string): { tone: Tone; label: string } {
  switch (status) {
    case "OPEN":
      return { tone: "brand", label: "Open" };
    case "IN_PROGRESS":
      return { tone: "brand", label: "In Progress" };
    case "PENDING":
      return { tone: "neutral", label: "Pending" };
    case "RESOLVED":
      return { tone: "success", label: "Resolved" };
    case "CLOSED":
      return { tone: "neutral", label: "Closed" };
    default:
      return { tone: "neutral", label: status };
  }
}

export function workflowStatusTone(status: string): { tone: Tone; label: string } {
  switch (status) {
    case "PENDING":
      return { tone: "neutral", label: "Pending" };
    case "PROCESSING":
      return { tone: "brand", label: "Processing" };
    case "COMPLETED":
      return { tone: "success", label: "Completed" };
    case "FAILED":
      return { tone: "danger", label: "Failed" };
    case "RETRYING":
      return { tone: "neutral", label: "Retrying" };
    case "DEAD":
      return { tone: "danger", label: "Dead Letter" };
    case "NEEDS_REVIEW":
      return { tone: "warning", label: "Needs Review" };
    default:
      return { tone: "neutral", label: status };
  }
}

export function auditStatusTone(status: string): { tone: Tone; label: string } {
  switch (status) {
    case "SUCCESS":
      return { tone: "success", label: "Success" };
    case "FAILED":
      return { tone: "danger", label: "Failed" };
    case "RETRYING":
      return { tone: "neutral", label: "Retrying" };
    case "SKIPPED":
      return { tone: "neutral", label: "Skipped" };
    case "NEEDS_REVIEW":
      return { tone: "warning", label: "Needs Review" };
    default:
      return { tone: "neutral", label: status };
  }
}

export function channelTone(channel: string): { tone: Tone; label: string } {
  return channel === "WHATSAPP"
    ? { tone: "neutral", label: "WhatsApp" }
    : { tone: "neutral", label: "Web Chat" };
}
