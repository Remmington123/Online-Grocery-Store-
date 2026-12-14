"use client";

import { api } from "@/lib/api-client";
import { useSubmit } from "@/lib/use-submit";

const OPTIONS = [
  { value: "ONLINE", label: "Available", tone: "bg-emerald-700 text-white" },
  { value: "BUSY", label: "Busy", tone: "bg-amber-500 text-white" },
  { value: "OFFLINE", label: "Off duty", tone: "bg-stone-700 text-white" },
] as const;

/** Lets the team know who can take a job right now. */
export function Availability({ current }: { current: string }) {
  const { pending, error, run } = useSubmit();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-stone-600">I&apos;m</span>
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          disabled={pending}
          aria-pressed={current === o.value}
          className={`rounded-full px-3 py-1.5 text-sm font-semibold ${current === o.value ? o.tone : "bg-stone-100 text-stone-700 hover:bg-stone-200"}`}
          onClick={() => run(() => api("POST", "/work/status", { availability: o.value }))}
        >
          {o.label}
        </button>
      ))}
      {error && <span className="text-sm text-red-700">{error}</span>}
    </div>
  );
}
