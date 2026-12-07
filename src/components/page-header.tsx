import type { ReactNode } from "react";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-ink-200 pb-4">
      <div>
        <h1 className="text-[20px] font-semibold leading-7 text-ink-900">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-[13px] text-ink-500">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
