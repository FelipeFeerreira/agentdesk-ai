"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn, initials } from "@/lib/utils";
import { NAV_ITEMS, isActive } from "./nav-items";
import { SignOutButton } from "./sign-out-button";
import { BrandMark } from "./brand-mark";

export function AppSidebar({ user }: { user: { name: string; email: string; role: string } }) {
  const pathname = usePathname();

  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-ink-200 bg-white md:flex">
      <div className="flex h-14 items-center gap-2.5 border-b border-ink-200 px-4">
        <BrandMark />
        <div className="flex flex-col leading-tight">
          <span className="text-[14px] font-semibold text-ink-900">AgentDesk</span>
          <span className="text-[11px] text-ink-500">AI Operations</span>
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3 thin-scroll">
        {NAV_ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-sm border-l-2 px-3 py-1.5 text-[13px] font-medium transition-colors",
                active
                  ? "border-brand-600 bg-ink-100 text-ink-900"
                  : "border-transparent text-ink-600 hover:bg-ink-50 hover:text-ink-900",
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-ink-100 p-3">
        <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-100 text-xs font-semibold text-ink-700">
            {initials(user.name)}
          </div>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[13px] font-medium text-ink-900">{user.name}</div>
            <div className="truncate text-[11px] text-ink-500">{user.email}</div>
          </div>
        </div>
        <SignOutButton className="mt-1 block w-full rounded-lg px-3 py-1.5 text-left text-xs font-medium text-ink-500 hover:bg-ink-50 hover:text-ink-700">
          Sign out
        </SignOutButton>
      </div>
    </aside>
  );
}
