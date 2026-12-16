export type StoreCard = { id: string; name: string; slug: string; description: string | null; address: string; suburb: string; city: string; hours: string | null; phone: string | null; productCount: number; ratingAvg?: number | null; ratingCount: number };
export type ShopProduct = { id: string; name: string; brand: string | null; size: string | null; category: string; description: string | null; priceMinor: number; currency: "USD"; stock: string };
export type Catalogue = { store: Omit<StoreCard, "productCount">; categories: { name: string; count: number }[]; products: ShopProduct[] };

/** A city we deliver in, with its suburbs (GET /pricing/cities). */
export type LiveCity = { name: string; suburbs: string[] };

/** Any city on our list, live or coming soon, with suburb suggestions (GET /pricing/places). */
export type Place = { name: string; live: boolean; suburbs: string[] };

export const productTitle = (p: { brand: string | null; name: string; size: string | null }) => [p.brand, p.name, p.size].filter(Boolean).join(" ");
