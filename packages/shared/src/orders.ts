import { z } from "zod";
import { phoneSchema } from "./schemas";

export const ORDER_STATUSES = [
  "AWAITING_PAYMENT",
  "STORE_REVIEW",
  "PREPARING",
  "FUNDED",
  "SHOPPER_ASSIGNED",
  "SHOPPING",
  "TOP_UP_REQUIRED",
  "AWAITING_PICKUP",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Wording the customer sees. */
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  AWAITING_PAYMENT: "Waiting for payment",
  STORE_REVIEW: "Waiting for the store",
  PREPARING: "Store is packing your order",
  FUNDED: "Paid, finding a shopper",
  SHOPPER_ASSIGNED: "Shopper on the way to the shop",
  SHOPPING: "Shopping now",
  TOP_UP_REQUIRED: "Top-up needed",
  AWAITING_PICKUP: "Ready for collection",
  OUT_FOR_DELIVERY: "On the way to you",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export const ACTIVE_STATUSES: OrderStatus[] = ["STORE_REVIEW", "PREPARING", "FUNDED", "SHOPPER_ASSIGNED", "SHOPPING", "TOP_UP_REQUIRED", "AWAITING_PICKUP", "OUT_FOR_DELIVERY"];

export const SUBSTITUTION_PREFS = ["CONTACT_ME", "AUTO_SIMILAR", "NEVER"] as const;
export type SubstitutionPref = (typeof SUBSTITUTION_PREFS)[number];
export const SUBSTITUTION_LABELS: Record<SubstitutionPref, string> = {
  CONTACT_ME: "Ask me first",
  AUTO_SIMILAR: "Replace with something similar",
  NEVER: "Don't replace, skip it",
};

export const ITEM_STATUS_LABELS = {
  PENDING: "Not yet found",
  FOUND: "Found",
  UNAVAILABLE: "Not available",
  SUB_PROPOSED: "Swap suggested",
  SUB_APPROVED: "Swap accepted",
  SUB_REJECTED: "Swap declined",
} as const;
export type ItemStatus = keyof typeof ITEM_STATUS_LABELS;

/** Manual payment methods offered until a payment provider is integrated. */
export const PAYMENT_METHODS = ["ecocash", "innbucks", "onemoney", "bank_transfer"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  ecocash: "EcoCash",
  innbucks: "InnBucks",
  onemoney: "OneMoney",
  bank_transfer: "Bank transfer",
};

const minor = z.number().int().min(0).max(10_000_00);
const text = (max: number) => z.string().trim().min(1).max(max);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);

export const listItemSchema = z.object({
  name: text(120),
  quantity: z.string().trim().max(40).default("1").transform((v) => v || "1"),
  note: optText(200),
  estPriceMinor: minor.optional(),
});

const common = {
  addressId: z.string().uuid({ message: "Choose a delivery address" }),
  priority: z.boolean().default(false),
  notes: optText(500),
};

export const createAnywhereSchema = z.object({
  service: z.literal("ANYWHERE"),
  storeName: text(120),
  storeArea: text(200),
  items: z.array(listItemSchema).min(1, "Add at least one item").max(100),
  budgetMinor: z.number().int().min(100, "Budget must be at least $1").max(5_000_00, "Budget over $5,000 needs a bulk order"),
  substitutionPref: z.enum(SUBSTITUTION_PREFS).default("CONTACT_ME"),
  ...common,
});

export const createDeliverSchema = z.object({
  service: z.literal("DELIVER"),
  pickupName: text(120),
  pickupAddress: text(200),
  pickupContact: optText(60),
  packageDesc: text(300),
  ...common,
});

export const createOnlineSchema = z.object({
  service: z.literal("ONLINE"),
  storeId: z.string().uuid(),
  items: z
    .array(z.object({ productId: z.string().uuid(), qty: z.number().int().min(1).max(99) }))
    .min(1, "Your cart is empty")
    .max(80, "That's a lot of different items. Split it into two orders."),
  ...common,
});

export const createOrderSchema = z.discriminatedUnion("service", [createOnlineSchema, createAnywhereSchema, createDeliverSchema]);
export type CreateOrderInput = z.input<typeof createOrderSchema>;

export const submitPaymentSchema = z.object({
  method: z.enum(PAYMENT_METHODS),
  payerPhone: phoneSchema,
  customerRef: text(60),
});

export const itemUpdateSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("FOUND"), actualPriceMinor: minor }),
  z.object({ status: z.literal("UNAVAILABLE") }),
  z.object({ status: z.literal("SUB_PROPOSED"), subName: text(120), subPriceMinor: minor, subNote: optText(200) }),
]);

export const receiptSchema = z.object({
  actualGoodsMinor: minor,
  receiptRef: text(120),
});

export const assignSchema = z.object({
  shopperId: z.string().uuid().nullable().optional(),
  driverId: z.string().uuid().nullable().optional(),
  floatRef: optText(80),
});

/**
 * After the receipt: compare what was spent with what the customer deposited for groceries
 * (goods + buffer). Unspent money becomes wallet credit; any shortfall needs a top-up.
 */
export function reconcile(heldMinor: number, actualMinor: number): { changeMinor: number; topUpMinor: number } {
  if (!Number.isInteger(heldMinor) || !Number.isInteger(actualMinor) || heldMinor < 0 || actualMinor < 0) {
    throw new Error("reconcile expects non-negative integer minor units");
  }
  return actualMinor <= heldMinor
    ? { changeMinor: heldMinor - actualMinor, topUpMinor: 0 }
    : { changeMinor: 0, topUpMinor: actualMinor - heldMinor };
}

/** Receipt total vs the sum of item prices the shopper entered; flag for support review if they differ too much. */
export function receiptLooksWrong(receiptMinor: number, itemsMinor: number, toleranceMinor = 100): boolean {
  return Math.abs(receiptMinor - itemsMinor) > toleranceMinor;
}

/** A substitution is auto-accepted only for "similar" preference and when not much dearer than the estimate. */
export function autoAcceptSub(pref: SubstitutionPref, estMinor: number | null, subMinor: number, maxIncreaseBp = 1000): boolean {
  if (pref !== "AUTO_SIMILAR") return false;
  if (estMinor === null || estMinor === 0) return true;
  return subMinor * 10_000 <= estMinor * (10_000 + maxIncreaseBp);
}

export const RATING_TARGETS = ["STORE", "SHOPPER", "DRIVER"] as const;
export type RatingTarget = (typeof RATING_TARGETS)[number];

export const rateOrderSchema = z.object({
  ratings: z
    .array(z.object({ target: z.enum(RATING_TARGETS), stars: z.number().int().min(1).max(5), comment: optText(300) }))
    .min(1)
    .max(3),
});
