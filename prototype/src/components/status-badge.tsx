import { statusLabel } from "@/lib/pricing";

const COLORS: Record<string, string> = {
  placed: "bg-stone-100 text-stone-800",
  confirmed: "bg-sky-100 text-sky-900",
  shopping: "bg-amber-100 text-amber-900",
  on_the_way: "bg-indigo-100 text-indigo-900",
  delivered: "bg-emerald-100 text-emerald-900",
  cancelled: "bg-red-100 text-red-900",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${COLORS[status] ?? COLORS.placed}`}>
      {statusLabel(status)}
    </span>
  );
}
