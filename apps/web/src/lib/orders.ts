import type { Currency, ItemStatus, OrderStatus, SubstitutionPref } from "@groceryy/shared";

export type OrderItem = {
  id: string;
  name: string;
  quantity: string;
  note: string | null;
  estPriceMinor: number | null;
  status: ItemStatus;
  actualPriceMinor: number | null;
  subName: string | null;
  subPriceMinor: number | null;
  subNote: string | null;
  productId?: string | null;
  qty?: number | null;
};

export type Payment = {
  id: string;
  purpose: "DEPOSIT" | "TOP_UP";
  method: string;
  amountMinor: number;
  status: "PENDING" | "CONFIRMED" | "FAILED" | "CANCELLED";
  payerPhone: string | null;
  customerRef: string | null;
  providerRef: string | null;
  createdAt: string;
};

export type Order = {
  id: string;
  code: string;
  service: "ONLINE" | "ANYWHERE" | "DELIVER";
  status: OrderStatus;
  store?: { name: string; slug: string; phone: string | null } | null;
  storeId?: string | null;
  shopperId?: string | null;
  driverId?: string | null;
  ratings?: { target: "STORE" | "SHOPPER" | "DRIVER"; stars: number; comment: string | null }[];
  currency: Currency;
  dropoff: { label: string; recipientName: string; recipientPhone: string; line1: string; suburb: string; city: string; landmark: string | null; zoneName: string };
  pickupName: string;
  pickupAddress: string;
  pickupContact: string | null;
  packageDesc: string | null;
  substitutionPref: SubstitutionPref;
  notes: string | null;
  priority: boolean;
  goodsMinor: number;
  bufferMinor: number;
  feesMinor: number;
  totalMinor: number;
  feeLines: { type: string; label: string; amountMinor: number }[];
  floatMinor?: number | null;
  floatRef?: string | null;
  floatReturnedAt?: string | null;
  actualGoodsMinor: number | null;
  receiptRef: string | null;
  receiptFlagged?: boolean;
  topUpMinor: number | null;
  creditedMinor: number | null;
  deliveredTo: string | null;
  createdAt: string;
  items: OrderItem[];
  events: { id: string; type: string; message: string; createdAt: string }[];
  payments: Payment[];
  photos: { id: string; kind: string; itemId: string | null; createdAt: string }[];
  customer: { id: string; name: string; phone: string };
  shopper: { id?: string; name: string; phone?: string } | null;
  driver: { id?: string; name: string; phone?: string } | null;
  paymentInstructions: { headline: string; steps: string[]; requiredMinor: number; paidMinor: number; remainingMinor: number } | null;
};

export type OrderSummary = Pick<Order, "id" | "code" | "service" | "status" | "pickupName" | "totalMinor" | "currency" | "createdAt">;

export const SERVICE_LABELS = { ONLINE: "Shop Online", ANYWHERE: "Shop Anywhere", DELIVER: "Deliver for Me" } as const;

export const STATUS_TONE: Record<OrderStatus, string> = {
  AWAITING_PAYMENT: "bg-amber-100 text-amber-900",
  STORE_REVIEW: "bg-sky-100 text-sky-900",
  PREPARING: "bg-violet-100 text-violet-900",
  FUNDED: "bg-sky-100 text-sky-900",
  SHOPPER_ASSIGNED: "bg-sky-100 text-sky-900",
  SHOPPING: "bg-violet-100 text-violet-900",
  TOP_UP_REQUIRED: "bg-amber-100 text-amber-900",
  AWAITING_PICKUP: "bg-sky-100 text-sky-900",
  OUT_FOR_DELIVERY: "bg-emerald-100 text-emerald-900",
  DELIVERED: "bg-emerald-700 text-white",
  CANCELLED: "bg-stone-200 text-stone-700",
};

export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Harare", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
