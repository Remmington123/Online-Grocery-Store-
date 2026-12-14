import "server-only";
import { db } from "./db";

export type Order = {
  id: number;
  code: string;
  user_id: number;
  status: string;
  recipient_name: string;
  recipient_phone: string;
  suburb: string;
  address: string;
  delivery_date: string;
  delivery_slot: string;
  preferred_store: string | null;
  substitution_pref: string;
  special_requests: string | null;
  notes: string | null;
  payment_method: string;
  payment_status: string;
  subtotal_cents: number;
  service_fee_cents: number;
  delivery_fee_cents: number;
  total_cents: number;
  created_at: string;
};

export type OrderItem = { id: number; name: string; unit: string; price_cents: number; qty: number };
export type OrderEvent = { id: number; status: string; note: string | null; created_at: string };

export function getOrderByCode(code: string): Order | undefined {
  return db.prepare("SELECT * FROM orders WHERE code = ?").get(code) as Order | undefined;
}

export function getOrderItems(orderId: number): OrderItem[] {
  return db
    .prepare("SELECT id, name, unit, price_cents, qty FROM order_items WHERE order_id = ? ORDER BY id")
    .all(orderId) as OrderItem[];
}

export function getOrderEvents(orderId: number): OrderEvent[] {
  return db
    .prepare("SELECT id, status, note, created_at FROM order_events WHERE order_id = ? ORDER BY id")
    .all(orderId) as OrderEvent[];
}

export function listOrdersForUser(userId: number): Order[] {
  return db
    .prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC")
    .all(userId) as Order[];
}

export function listAllOrders(): (Order & { item_count: number })[] {
  return db
    .prepare(
      `SELECT o.*, (SELECT COALESCE(SUM(qty),0) FROM order_items WHERE order_id = o.id) AS item_count
       FROM orders o ORDER BY o.id DESC LIMIT 200`,
    )
    .all() as (Order & { item_count: number })[];
}

/** SQLite stores UTC "YYYY-MM-DD HH:MM:SS"; show it in local time. */
export function formatTimestamp(ts: string): string {
  return new Date(ts.replace(" ", "T") + "Z").toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Harare",
  });
}
