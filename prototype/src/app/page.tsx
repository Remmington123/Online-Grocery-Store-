import Link from "next/link";
import { db } from "@/lib/db";
import { AddToCartButton } from "@/components/cart";
import { money } from "@/lib/pricing";

type Product = {
  id: number;
  name: string;
  category: string;
  unit: string;
  price_cents: number;
  emoji: string;
};

export default async function Home({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const category = typeof sp.category === "string" ? sp.category : "";

  const categories = (
    db.prepare("SELECT DISTINCT category FROM products WHERE active = 1 ORDER BY category").all() as {
      category: string;
    }[]
  ).map((r) => r.category);

  const products = db
    .prepare(
      `SELECT id, name, category, unit, price_cents, emoji FROM products
       WHERE active = 1
         AND (? = '' OR category = ?)
         AND (? = '' OR name LIKE '%' || ? || '%')
       ORDER BY category, name`,
    )
    .all(category, category, q, q) as Product[];

  const chip = (active: boolean) =>
    `whitespace-nowrap rounded-full border px-4 py-2 text-sm font-medium ${
      active
        ? "border-emerald-700 bg-emerald-700 text-white"
        : "border-stone-300 bg-white text-stone-700 hover:border-emerald-600"
    }`;

  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-gradient-to-br from-emerald-700 to-emerald-900 px-6 py-8 text-white sm:px-10 sm:py-12">
        <h1 className="max-w-xl text-3xl font-extrabold leading-tight sm:text-4xl">
          Your groceries, shopped and delivered to your door.
        </h1>
        <p className="mt-3 max-w-xl text-emerald-100">
          Pick what you need, choose a delivery time, and a trusted shopper does the rest. We call
          you before swapping anything.
        </p>
        <form className="mt-6 flex max-w-lg gap-2" action="/">
          {category && <input type="hidden" name="category" value={category} />}
          <input
            name="q"
            defaultValue={q}
            placeholder="Search e.g. rice, milk, soap…"
            className="w-full rounded-full px-5 py-3 text-stone-900 outline-none ring-amber-300 focus:ring-2 bg-white"
          />
          <button className="rounded-full bg-amber-400 px-5 font-semibold text-emerald-950 hover:bg-amber-300">
            Search
          </button>
        </form>
      </section>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <Link href={q ? `/?q=${encodeURIComponent(q)}` : "/"} className={chip(!category)}>
          All
        </Link>
        {categories.map((c) => (
          <Link
            key={c}
            href={`/?category=${encodeURIComponent(c)}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
            className={chip(category === c)}
          >
            {c}
          </Link>
        ))}
      </div>

      {products.length === 0 ? (
        <div className="card text-center text-stone-600">
          <p>No items match “{q}”.</p>
          <p className="mt-1 text-sm">
            Can&apos;t find it? Add it as a <strong>special request</strong> at checkout and your
            shopper will look for it.
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {products.map((p) => (
            <li key={p.id} className="flex flex-col rounded-2xl border border-stone-200 bg-white p-4">
              <div className="mb-3 flex h-20 items-center justify-center rounded-xl bg-stone-100 text-5xl">
                {p.emoji}
              </div>
              <p className="font-semibold leading-tight">{p.name}</p>
              <p className="text-sm text-stone-500">{p.unit}</p>
              <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                <span className="font-bold text-emerald-800">{money(p.price_cents)}</span>
                <AddToCartButton
                  product={{
                    productId: p.id,
                    name: p.name,
                    unit: p.unit,
                    emoji: p.emoji,
                    priceCents: p.price_cents,
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="text-center text-xs text-stone-500">
        Prices are estimates. Your shopper confirms the shelf price and you only pay for what&apos;s
        bought.
      </p>
    </div>
  );
}
