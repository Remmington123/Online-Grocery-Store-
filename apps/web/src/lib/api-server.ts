import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { homeFor, hasAnyRole, type Role } from "@groceryy/shared";

const API = process.env.INTERNAL_API_URL ?? "http://127.0.0.1:4000";

export type Me = { id: string; name: string; phone: string; email: string | null; roles: Role[] };

/** Call the API from a server component, forwarding the visitor's session cookie. */
export async function apiGet<T>(path: string): Promise<{ ok: true; data: T } | { ok: false; status: number }> {
  const jar = await cookies();
  const res = await fetch(`${API}${path}`, {
    headers: { cookie: jar.toString() },
    cache: "no-store",
  }).catch(() => null);
  if (!res) return { ok: false, status: 503 };
  if (!res.ok) return { ok: false, status: res.status };
  return { ok: true, data: (await res.json()) as T };
}

export async function getMe(): Promise<Me | null> {
  const r = await apiGet<{ user: Me }>("/auth/me");
  return r.ok ? r.data.user : null;
}

/**
 * Gate a portal page: not logged in → login; logged in without the role → their own home.
 * The API enforces the same rules on every request; this only keeps the UI tidy.
 */
export async function requireRole(roles: Role[], path: string): Promise<Me> {
  const me = await getMe();
  if (!me) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (!hasAnyRole(me.roles, roles)) redirect(homeFor(me.roles) === path ? "/" : homeFor(me.roles));
  return me;
}
