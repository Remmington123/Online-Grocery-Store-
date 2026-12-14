import type { Metadata } from "next";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { ADMIN_NAV } from "../nav";

export const metadata: Metadata = { title: "Audit log" };

type Entry = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  createdAt: string;
  actor: { name: string; phone: string } | null;
};

export default async function AuditPage() {
  const me = await requireRole(["admin"], "/admin/audit");
  const r = await apiGet<Entry[]>("/admin/audit");
  const rows = r.ok ? r.data : [];
  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <h1 className="text-2xl font-bold">Audit log</h1>
      <p className="mt-1 text-sm text-stone-600">Sensitive actions, newest first. Entries can&apos;t be edited or deleted.</p>
      <section className="card mt-5 overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                <td className="whitespace-nowrap">{new Date(e.createdAt).toLocaleString("en-GB", { timeZone: "Africa/Harare" })}</td>
                <td>{e.actor?.name ?? "System"}</td>
                <td><code className="rounded bg-stone-100 px-1.5 py-0.5 text-xs">{e.action}</code></td>
                <td className="max-w-md text-xs text-stone-600">
                  {e.before != null && <div><span className="font-semibold">Before:</span> {summarise(e.before)}</div>}
                  {e.after != null && <div><span className="font-semibold">After:</span> {summarise(e.after)}</div>}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={4} className="text-stone-500">Nothing yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </PortalShell>
  );
}

function summarise(v: unknown): string {
  if (!v || typeof v !== "object") return String(v);
  const skip = new Set(["id", "createdAt", "updatedAt", "setById", "passwordHash"]);
  return Object.entries(v as Record<string, unknown>)
    .filter(([k]) => !skip.has(k))
    .map(([k, x]) => `${k}: ${Array.isArray(x) ? x.join(", ") : String(x)}`)
    .join(" · ")
    .slice(0, 300);
}
