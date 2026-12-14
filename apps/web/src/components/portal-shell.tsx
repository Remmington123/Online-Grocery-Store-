import Link from "next/link";
import { ROLE_LABELS, type Role } from "@groceryy/shared";
import type { Me } from "@/lib/api-server";
import { Logo } from "./logo";
import { LogoutButton } from "./logout-button";
import { NotificationBell } from "./notification-bell";

const AREAS: { href: string; label: string; roles: Role[] }[] = [
  { href: "/account", label: "My account", roles: ["customer"] },
  { href: "/shop", label: "Shop Online", roles: ["customer"] },
  { href: "/work", label: "My jobs", roles: ["shopper", "driver"] },
  { href: "/merchant", label: "My store", roles: ["merchant"] },
  { href: "/support", label: "Support desk", roles: ["support", "admin"] },
  { href: "/admin", label: "Admin", roles: ["admin"] },
];

export function PortalShell({
  me,
  active,
  subnav,
  children,
}: {
  me: Me;
  active: string;
  subnav?: { href: string; label: string }[];
  children: React.ReactNode;
}) {
  const areas = AREAS.filter((a) => a.roles.some((r) => me.roles.includes(r)));
  return (
    <>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <Logo />
          <nav className="flex flex-wrap gap-1 text-sm font-medium">
            {areas.map((a) => (
              <Link
                key={a.href}
                href={a.href}
                className={`rounded-full px-3 py-1.5 ${active === a.href ? "bg-emerald-700 text-white" : "text-stone-700 hover:bg-stone-100"}`}
              >
                {a.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <NotificationBell />
            <span className="hidden text-stone-600 sm:inline">
              {me.name} · <span className="text-stone-400">{me.roles.map((r) => ROLE_LABELS[r]).join(", ")}</span>
            </span>
            <LogoutButton />
          </div>
        </div>
        {subnav && (
          <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2 text-sm">
            {subnav.map((s) => (
              <Link key={s.href} href={s.href} className="whitespace-nowrap rounded-lg px-3 py-1.5 text-stone-600 hover:bg-stone-100 hover:text-stone-900">
                {s.label}
              </Link>
            ))}
          </div>
        )}
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
    </>
  );
}

export function ComingSoon({ phase, title, items }: { phase: string; title: string; items: string[] }) {
  return (
    <div className="card border-dashed">
      <span className="pill bg-amber-100 text-amber-900">{phase}</span>
      <h2 className="mt-2 text-lg font-bold">{title}</h2>
      <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-stone-600">
        {items.map((i) => <li key={i}>{i}</li>)}
      </ul>
    </div>
  );
}
