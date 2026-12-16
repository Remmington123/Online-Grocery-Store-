import Link from "next/link";
import { homeFor } from "@groceryy/shared";
import { Logo } from "@/components/logo";
import { apiGet, getMe } from "@/lib/api-server";

const SERVICES = [
  {
    title: "Shop Anywhere",
    body: "Name any supermarket, market or shop in your town, add your list and budget. A vetted personal shopper buys it and we deliver.",
    tag: "Launching first",
  },
  {
    title: "Deliver for Me",
    body: "Already paid for your groceries or a parcel? We collect it and bring it to your door, from a bag to a lorry load.",
    tag: "Launching first",
  },
  {
    title: "Shop Online",
    body: "Browse registered stores, see real prices and stock, add to cart and check out. Stores manage everything from their own dashboard.",
    tag: "Coming next",
  },
];

export default async function Landing() {
  const [me, cities] = await Promise.all([getMe(), apiGet<{ name: string }[]>("/pricing/cities")]);
  const live = cities.ok ? cities.data.map((c) => c.name) : [];
  return (
    <>
      <header className="bg-emerald-800">
        <nav className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-4">
          <Logo light />
          <div className="ml-auto flex gap-2 text-sm font-semibold">
            {me ? (
              <Link href={homeFor(me.roles)} className="rounded-full bg-white px-4 py-2 text-emerald-900">
                Open my dashboard
              </Link>
            ) : (
              <>
                <Link href="/login" className="rounded-full px-4 py-2 text-white hover:bg-white/10">Log in</Link>
                <Link href="/register" className="rounded-full bg-amber-400 px-4 py-2 text-emerald-950 hover:bg-amber-300">Sign up</Link>
              </>
            )}
          </div>
        </nav>
        <section className="mx-auto max-w-6xl px-4 pb-14 pt-6 text-white">
          <h1 className="max-w-2xl text-4xl font-extrabold leading-tight sm:text-5xl">
            Any shop. Your list. <span className="text-amber-300">Delivered.</span>
          </h1>
          <p className="mt-4 max-w-xl text-lg text-emerald-100">
            Groceryy connects you with trusted personal shoppers and delivery partners across Zimbabwe. Pay with
            EcoCash, card or cash, and follow every step.
          </p>
          {live.length > 0 && (
            <p className="mt-3 text-sm text-emerald-100">
              Now delivering in <span className="font-semibold text-white">{live.join(" · ")}</span>. More towns coming soon.
            </p>
          )}
        </section>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10">
        <div className="grid gap-4 md:grid-cols-3">
          {SERVICES.map((s) => (
            <div key={s.title} className="card">
              <span className={`pill ${s.tag === "Coming next" ? "bg-stone-100 text-stone-700" : "bg-emerald-100 text-emerald-900"}`}>{s.tag}</span>
              <h2 className="mt-3 text-xl font-bold">{s.title}</h2>
              <p className="mt-2 text-stone-600">{s.body}</p>
            </div>
          ))}
        </div>
        <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
          <strong>Work with us:</strong> personal shoppers, delivery partners and stores join by invitation after
          vetting. Create a normal account first and our team will set up your access.
        </div>
      </main>
      <footer className="border-t border-stone-200 py-6 text-center text-sm text-stone-500">Groceryy · Zimbabwe</footer>
    </>
  );
}
