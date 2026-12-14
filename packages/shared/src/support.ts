import { z } from "zod";
import { PAYMENT_METHODS } from "./orders";
import { phoneSchema } from "./schemas";

export const TICKET_CATEGORIES = ["MISSING_ITEM", "WRONG_ITEM", "DAMAGED", "LATE", "PAYMENT", "REFUND", "OTHER"] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];
export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  MISSING_ITEM: "Something was missing",
  WRONG_ITEM: "Wrong item",
  DAMAGED: "Damaged or spoiled",
  LATE: "Late delivery",
  PAYMENT: "Payment problem",
  REFUND: "Refund or credit",
  OTHER: "Something else",
};

export const TICKET_STATUSES = ["OPEN", "WAITING_CUSTOMER", "RESOLVED"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  OPEN: "Open",
  WAITING_CUSTOMER: "Waiting for you",
  RESOLVED: "Resolved",
};

const body = z.string().trim().min(1, "Write a message").max(2000);

export const createTicketSchema = z.object({
  orderId: z.string().uuid().optional(),
  category: z.enum(TICKET_CATEGORIES),
  subject: z.string().trim().min(3, "Add a short subject").max(120),
  body,
});

export const ticketMessageSchema = z.object({ body, internal: z.boolean().optional().default(false) });
export const ticketStatusSchema = z.object({ status: z.enum(TICKET_STATUSES) });

/** Goodwill or correction credit to a customer's wallet. Requested by support, approved by an admin. */
export const creditRequestSchema = z.object({
  customerId: z.string().uuid(),
  ticketId: z.string().uuid().optional(),
  orderId: z.string().uuid().optional(),
  amountMinor: z.number().int().min(1, "Enter an amount").max(500_00, "Credits above $500 need a manual process"),
  reason: z.string().trim().min(3, "Give a reason").max(300),
});

/** Customer asks for Groceryy credit to be paid back to them in cash / mobile money. */
export const cashoutSchema = z.object({
  amountMinor: z.number().int().min(100, "The minimum cash-out is $1.00"),
  method: z.enum(PAYMENT_METHODS),
  toPhone: phoneSchema,
});
