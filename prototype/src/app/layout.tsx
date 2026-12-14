import type { Metadata } from "next";
import { Geist } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { CartBadge, CartProvider } from "@/components/cart";
import { getCurrentUser } from "@/lib/auth";
import { logout } from "./actions";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Groceryy — groceries delivered to your door",
  description: "Order groceries online in Harare. We shop, you relax, we deliver.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();
  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-stone-50 text-stone-900">
        <CartProvider>
          <header className="sticky top-0 z-20 border-b border-emerald-900/10 bg-emerald-800 text-white">
            <nav className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
              <Link href="/" className="text-xl font-extrabold tracking-tight">
                Grocer<span className="text-amber-300">yy</span>
              </Link>
              <div className="ml-auto flex items-center gap-1 text-sm font-medium sm:gap-3">
                {user ? (
                  <>
                    <Link href="/orders" className="rounded-full px-3 py-2 hover:bg-white/10">
                      My orders
                    </Link>
                    <form action={logout} className="hidden sm:block">
                      <button className="rounded-full px-3 py-2 text-emerald-100 hover:bg-white/10">
                        Log out ({user.name.split(" ")[0]})
                      </button>
                    </form>
                  </>
                ) : (
                  <Link href="/login" className="rounded-full px-3 py-2 hover:bg-white/10">
                    Log in
                  </Link>
                )}
                <Link
                  href="/cart"
                  className="flex items-center rounded-full bg-white px-4 py-2 font-semibold text-emerald-900 hover:bg-emerald-50"
                >
                  Cart
                  <CartBadge />
                </Link>
              </div>
            </nav>
          </header>
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
          <footer className="border-t border-stone-200 py-6 text-center text-sm text-stone-500">
            Groceryy · Harare · We shop, you relax, we deliver.
          </footer>
        </CartProvider>
      </body>
    </html>
  );
}
