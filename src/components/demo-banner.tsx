import { getIntegrationModes } from "@/lib/integrations";

export async function DemoBanner() {
  const modes = await getIntegrationModes();
  const demos = modes.filter((m) => m.mode === "DEMO").map((m) => m.type);

  if (demos.length === 0) return null;

  return (
    <div
      role="note"
      className="mb-5 flex items-start gap-2 rounded-md border border-ink-200 border-l-[3px] border-l-amber-500 bg-white px-4 py-2 text-[13px] text-ink-700"
    >
      <span className="font-semibold text-ink-900">Demo workspace</span>
      <span>
        — running in demo mode. Simulated integrations: {demos.join(", ")}. No real external
        calls are made.
      </span>
    </div>
  );
}
