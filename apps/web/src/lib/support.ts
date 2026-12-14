import type { TicketStatus } from "@groceryy/shared";
import type { TicketMessage } from "@/components/ticket-bits";

export type TicketSummary = {
  id: string;
  code: string;
  category: string;
  subject: string;
  status: TicketStatus;
  updatedAt: string;
  createdAt: string;
  order: { code: string } | null;
  customer?: { name: string; phone: string };
  assignee?: { name: string } | null;
};

export type TicketDetail = TicketSummary & {
  customerId: string;
  orderId: string | null;
  order: { id: string; code: string; status: string; service: string; totalMinor: number; currency: "USD" | "ZWG"; creditedMinor: number | null } | null;
  customer: { id: string; name: string; phone: string };
  assignee?: { id: string; name: string } | null;
  messages: TicketMessage[];
  credits: { id: string; amountMinor: number; currency: "USD" | "ZWG"; status: string; reason?: string; createdAt?: string; decidedAt: string | null }[];
};

export const TICKET_TONE: Record<TicketStatus, string> = {
  OPEN: "bg-amber-100 text-amber-900",
  WAITING_CUSTOMER: "bg-sky-100 text-sky-900",
  RESOLVED: "bg-emerald-100 text-emerald-900",
};

/** How staff read the same statuses. */
export const DESK_STATUS_LABELS: Record<TicketStatus, string> = { OPEN: "Needs reply", WAITING_CUSTOMER: "Waiting for customer", RESOLVED: "Resolved" };
