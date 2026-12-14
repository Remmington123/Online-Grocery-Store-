"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ROLES, ROLE_LABELS, type Role } from "@groceryy/shared";
import { api, errorMessage } from "@/lib/api-client";

export type AdminUser = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  status: "ACTIVE" | "SUSPENDED";
  createdAt: string;
  roles: Role[];
};

export function UsersTable({ users, meId, q, role }: { users: AdminUser[]; meId: string; q: string; role: string }) {
  const router = useRouter();
  const [rows, setRows] = useState(users);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function act(id: string, fn: () => Promise<AdminUser>) {
    setBusy(id);
    setError(null);
    try {
      const updated = await fn();
      setRows((rs) => rs.map((r) => (r.id === id ? updated : r)));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-4 space-y-3">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          router.push(`/admin/users?q=${encodeURIComponent(String(fd.get("q")))}&role=${encodeURIComponent(String(fd.get("role")))}`);
          router.refresh();
        }}
      >
        <input name="q" defaultValue={q} className="field max-w-xs" placeholder="Search name, phone, email" />
        <select name="role" defaultValue={role} className="field w-auto">
          <option value="">All roles</option>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </select>
        <button className="btn-ghost">Filter</button>
      </form>
      {error && <p className="error-box">{error}</p>}
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr><th>User</th><th>Roles</th><th>Status</th><th className="w-56">Actions</th></tr>
          </thead>
          <tbody>
            {rows.map((u) => {
              const missing = ROLES.filter((r) => !u.roles.includes(r));
              return (
                <tr key={u.id} className={busy === u.id ? "opacity-50" : ""}>
                  <td>
                    <p className="font-semibold">{u.name}{u.id === meId && <span className="text-stone-400"> (you)</span>}</p>
                    <p className="text-stone-500">{u.phone}{u.email ? ` · ${u.email}` : ""}</p>
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {u.roles.map((r) => (
                        <span key={r} className="pill bg-emerald-50 text-emerald-900">
                          {ROLE_LABELS[r]}
                          {!(u.id === meId && r === "admin") && (
                            <button
                              aria-label={`Remove ${ROLE_LABELS[r]} role`}
                              className="ml-1 text-emerald-700 hover:text-red-700"
                              onClick={() => confirm(`Remove ${ROLE_LABELS[r]} from ${u.name}?`) && act(u.id, () => api("DELETE", `/admin/users/${u.id}/roles/${r}`))}
                            >
                              ×
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <span className={`pill ${u.status === "ACTIVE" ? "bg-emerald-100 text-emerald-900" : "bg-red-100 text-red-900"}`}>{u.status === "ACTIVE" ? "Active" : "Suspended"}</span>
                  </td>
                  <td className="space-y-2">
                    {missing.length > 0 && (
                      <select
                        className="field py-1.5 text-sm"
                        value=""
                        aria-label={`Grant a role to ${u.name}`}
                        onChange={(e) => {
                          const r = e.target.value as Role;
                          if (r && confirm(`Grant ${ROLE_LABELS[r]} to ${u.name}?`)) act(u.id, () => api("POST", `/admin/users/${u.id}/roles`, { role: r }));
                        }}
                      >
                        <option value="">Grant role…</option>
                        {missing.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                      </select>
                    )}
                    {u.id !== meId && (
                      <button
                        className={u.status === "ACTIVE" ? "btn-danger py-1 text-sm" : "btn-ghost py-1 text-sm"}
                        onClick={() =>
                          confirm(u.status === "ACTIVE" ? `Suspend ${u.name}? They'll be logged out everywhere.` : `Reactivate ${u.name}?`) &&
                          act(u.id, () => api("PATCH", `/admin/users/${u.id}/status`, { status: u.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" }))
                        }
                      >
                        {u.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={4} className="text-stone-500">No users found.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
