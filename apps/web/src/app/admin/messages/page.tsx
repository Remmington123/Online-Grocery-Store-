import type { Metadata } from "next";
import { PortalShell } from "@/components/portal-shell";
import { apiGet, requireRole } from "@/lib/api-server";
import { ADMIN_NAV } from "../nav";

export const metadata: Metadata = { title: "Messages sent" };

type Message = {
  id: string;
  channel: "EMAIL" | "SMS" | "WHATSAPP";
  to: string;
  subject: string | null;
  body: string;
  status: "PENDING" | "SENT" | "FAILED" | "SKIPPED";
  attempts: number;
  lastError: string | null;
  createdAt: string;
};

const TONE = { PENDING: "bg-amber-100 text-amber-900", SENT: "bg-emerald-100 text-emerald-900", FAILED: "bg-red-100 text-red-900", SKIPPED: "bg-stone-200 text-stone-700" };

export default async function MessagesPage() {
  const me = await requireRole(["admin"], "/admin/messages");
  const r = await apiGet<Message[]>("/admin/outbox");
  const rows = r.ok ? r.data : [];
  return (
    <PortalShell me={me} active="/admin" subnav={ADMIN_NAV}>
      <h1 className="text-2xl font-bold">Messages sent</h1>
      <p className="mt-1 text-sm text-stone-600">
        The last 100 emails and SMS. &ldquo;Skipped&rdquo; means that channel isn&apos;t connected yet (no SMS provider chosen). In-app notifications always work.
      </p>
      <section className="card mt-5 overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>When</th><th>Channel</th><th>To</th><th>Message</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <td className="whitespace-nowrap text-stone-500">{new Date(m.createdAt).toLocaleString("en-ZW", { dateStyle: "short", timeStyle: "short" })}</td>
                <td>{m.channel}</td>
                <td className="whitespace-nowrap">{m.to}</td>
                <td className="max-w-md">
                  {m.subject && <p className="font-medium">{m.subject}</p>}
                  <p className="line-clamp-2 text-stone-600">{m.body}</p>
                </td>
                <td>
                  <span className={`pill ${TONE[m.status]}`}>{m.status.toLowerCase()}</span>
                  {m.lastError && <p className="mt-1 text-xs text-stone-500">{m.lastError}</p>}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-stone-500">No messages yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </PortalShell>
  );
}
