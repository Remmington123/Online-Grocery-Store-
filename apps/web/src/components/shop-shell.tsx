import Link from "next/link";
import type { Me } from "@/lib/api-server";
import { Logo } from "./logo";
import { PortalShell } from "./portal-shell";

/** Shop pages work signed in (normal portal header) or signed out (simple header with log in). */
export function ShopShell({ me, children }: { me: Me | null; children: React.ReactNode }) {
  if (me) return <PortalShell me={me} active="/shop">{children}</PortalShell>;
  return (
    <>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Logo />
          <Link href="/shop" className="rounded-full bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white">Shop Online</Link>
          <div className="ml-auto flex gap-2 text-sm font-semibold">
            <Link href="/login?next=/shop" className="rounded-full px-4 py-2 hover:bg-stone-100">Log in</Link>
            <Link href="/register" className="btn-primary py-2">Sign up</Link>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
    </>
  );
}
