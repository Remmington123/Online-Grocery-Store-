import { apiGet } from "./api-server";

export type MyStore = { id: string; name: string; slug: string; status: string; commissionBp: number; address: string; suburb: string };
export type StoreOrder = {
  id: string;
  code: string;
  status: string;
  createdAt: string;
  notes: string | null;
  goodsMinor: number;
  actualGoodsMinor: number | null;
  currency: "USD";
  customerFirstName: string | null;
  items: { id: string; name: string; qty: number | string; lineMinor: number | null; status: string }[];
  driver: { name: string; phone: string | null } | null;
};
export type Statement = { payableMinor: number; salesMinor: number; ordersFulfilled: number; openOrders: number; payouts: { id: string; amountMinor: number; ref: string; createdAt: string }[] };

/** The store this merchant is working in: ?store=… if it's theirs, else their first store. */
export async function currentStore(storeParam?: string) {
  const r = await apiGet<MyStore[]>("/merchant/stores");
  const stores = r.ok ? r.data : [];
  return { stores, store: stores.find((s) => s.id === storeParam) ?? stores[0] ?? null };
}

export const MERCHANT_NAV = (storeId?: string) => [
  { href: `/merchant${storeId ? `?store=${storeId}` : ""}`, label: "Orders" },
  { href: `/merchant/products${storeId ? `?store=${storeId}` : ""}`, label: "Products & stock" },
];

export const STORE_STATUS_TEXT: Record<string, string> = {
  STORE_REVIEW: "New: accept or reject",
  PREPARING: "Packing",
  AWAITING_PICKUP: "Waiting for driver",
  OUT_FOR_DELIVERY: "Collected",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};
