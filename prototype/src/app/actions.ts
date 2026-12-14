"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import {
  createSession,
  destroySession,
  getCurrentUser,
  hashPassword,
  normalisePhone,
  verifyPassword,
} from "@/lib/auth";
import {
  DELIVERY_SLOTS,
  MIN_ORDER_CENTS,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  SUBSTITUTION_OPTIONS,
  deliveryFeeFor,
  money,
  serviceFeeFor,
  upcomingDeliveryDates,
} from "@/lib/pricing";

export type FormState = { error?: string } | undefined;

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

/** Only allow redirects to our own pages. */
function safeNext(next: string): string {
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

// ---- Accounts -------------------------------------------------------------

export async function register(_: FormState, fd: FormData): Promise<FormState> {
  const name = str(fd, "name");
  const phone = normalisePhone(str(fd, "phone"));
  const password = String(fd.get("password") ?? "");
  const next = safeNext(str(fd, "next"));

  if (name.length < 2) return { error: "Please enter your name." };
  if (!phone) return { error: "Enter a valid Zimbabwean mobile number, e.g. 077 123 4567." };
  if (password.length < 6) return { error: "Password must be at least 6 characters." };

  const exists = db.prepare("SELECT 1 FROM users WHERE phone = ?").get(phone);
  if (exists) return { error: "That number already has an account. Try logging in." };

  const { lastInsertRowid } = db
    .prepare("INSERT INTO users (name, phone, password_hash) VALUES (?, ?, ?)")
    .run(name, phone, hashPassword(password));
  await createSession(Number(lastInsertRowid));
  redirect(next);
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const phone = normalisePhone(str(fd, "phone"));
  const password = String(fd.get("password") ?? "");
  const next = safeNext(str(fd, "next"));

  const user = phone
    ? (db.prepare("SELECT id, password_hash FROM users WHERE phone = ?").get(phone) as
        | { id: number; password_hash: string }
        | undefined)
    : undefined;
  if (!user || !verifyPassword(password, user.password_hash)) {
    return { error: "Wrong phone number or password." };
  }
  await createSession(user.id);
  redirect(next);
}

export async function logout() {
  await destroySession();
  redirect("/");
}

// ---- Orders ---------------------------------------------------------------

type CartLine = { productId: number; qty: number };

function newOrderCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "GR-";
  for (let i = 0; i < 6; i++) code += chars[randomInt(chars.length)];
  return code;
}

export async function placeOrder(_: FormState, fd: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/checkout");

  // 1. Parse the cart and re-price every item from the database.
  //    Never trust prices sent from the browser.
  let lines: CartLine[];
  try {
    lines = (JSON.parse(String(fd.get("cart") ?? "[]")) as CartLine[]).filter(
      (l) => Number.isInteger(l.productId) && Number.isInteger(l.qty) && l.qty > 0 && l.qty <= 50,
    );
  } catch {
    return { error: "Your cart could not be read. Please refresh and try again." };
  }
  const specialRequests = str(fd, "special_requests");
  if (lines.length === 0 && !specialRequests) return { error: "Your cart is empty." };

  const getProduct = db.prepare(
    "SELECT id, name, unit, price_cents FROM products WHERE id = ? AND active = 1",
  );
  const items = lines.map((l) => {
    const p = getProduct.get(l.productId) as
      | { id: number; name: string; unit: string; price_cents: number }
      | undefined;
    return p ? { ...p, qty: l.qty } : null;
  });
  if (items.some((i) => i === null)) {
    return { error: "Some items in your cart are no longer available. Please review your cart." };
  }
  const priced = items as NonNullable<(typeof items)[number]>[];

  // 2. Validate delivery details.
  const recipientName = str(fd, "recipient_name");
  const recipientPhone = normalisePhone(str(fd, "recipient_phone"));
  const suburb = str(fd, "suburb");
  const address = str(fd, "address");
  const date = str(fd, "delivery_date");
  const slot = str(fd, "delivery_slot");
  const payment = str(fd, "payment_method");
  const substitution = str(fd, "substitution_pref");

  if (recipientName.length < 2) return { error: "Who should receive the order?" };
  if (!recipientPhone) return { error: "Enter a valid phone number for the recipient." };
  const deliveryFee = deliveryFeeFor(suburb);
  if (deliveryFee === null) return { error: "Please choose a suburb we deliver to." };
  if (address.length < 5) return { error: "Please enter the full street address." };
  if (!upcomingDeliveryDates().includes(date)) return { error: "Please choose a delivery date." };
  if (!DELIVERY_SLOTS.includes(slot)) return { error: "Please choose a delivery time." };
  if (!PAYMENT_METHODS.some((p) => p.id === payment)) return { error: "Choose a payment method." };
  if (!SUBSTITUTION_OPTIONS.some((s) => s.id === substitution)) {
    return { error: "Tell us what to do if an item is out of stock." };
  }

  // 3. Work out the money.
  const subtotal = priced.reduce((sum, i) => sum + i.price_cents * i.qty, 0);
  if (subtotal < MIN_ORDER_CENTS && !specialRequests) {
    return { error: `The minimum order is ${money(MIN_ORDER_CENTS)} before fees.` };
  }
  const serviceFee = serviceFeeFor(subtotal);
  const total = subtotal + serviceFee + deliveryFee;

  // 4. Save everything in one transaction.
  const code = newOrderCode();
  db.exec("BEGIN");
  try {
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO orders (code, user_id, recipient_name, recipient_phone, suburb, address,
           delivery_date, delivery_slot, preferred_store, substitution_pref, special_requests,
           notes, payment_method, subtotal_cents, service_fee_cents, delivery_fee_cents, total_cents)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        code,
        user.id,
        recipientName,
        recipientPhone,
        suburb,
        address,
        date,
        slot,
        str(fd, "preferred_store") || null,
        substitution,
        specialRequests || null,
        str(fd, "notes") || null,
        payment,
        subtotal,
        serviceFee,
        deliveryFee,
        total,
      );
    const orderId = Number(lastInsertRowid);
    const addItem = db.prepare(
      "INSERT INTO order_items (order_id, product_id, name, unit, price_cents, qty) VALUES (?, ?, ?, ?, ?, ?)",
    );
    for (const i of priced) addItem.run(orderId, i.id, i.name, i.unit, i.price_cents, i.qty);
    db.prepare("INSERT INTO order_events (order_id, status, note) VALUES (?, 'placed', ?)").run(
      orderId,
      "Order received",
    );
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    console.error("placeOrder failed", e);
    return { error: "Something went wrong saving your order. Please try again." };
  }

  redirect(`/orders/${code}?new=1`);
}

export async function cancelOrder(fd: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const code = str(fd, "code");
  const order = db
    .prepare("SELECT id, status FROM orders WHERE code = ? AND user_id = ?")
    .get(code, user.id) as { id: number; status: string } | undefined;
  // Customers can only cancel before shopping starts.
  if (order && (order.status === "placed" || order.status === "confirmed")) {
    db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(order.id);
    db.prepare("INSERT INTO order_events (order_id, status, note) VALUES (?, 'cancelled', ?)").run(
      order.id,
      "Cancelled by customer",
    );
  }
  revalidatePath(`/orders/${code}`);
}

// ---- Admin (minimal, so you can move orders along while drivers are assigned by phone)

const ADMIN_COOKIE = "groceryy_admin";

function pinDigest(pin: string): Buffer {
  return createHash("sha256").update(`groceryy-admin:${pin}`).digest();
}

export async function isAdmin(): Promise<boolean> {
  const pin = process.env.ADMIN_PIN;
  if (!pin) return false;
  const value = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!value) return false;
  const given = Buffer.from(value, "hex");
  const expected = pinDigest(pin);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function adminLogin(_: FormState, fd: FormData): Promise<FormState> {
  const pin = process.env.ADMIN_PIN;
  if (!pin) return { error: "Set ADMIN_PIN in web/.env.local first." };
  const given = pinDigest(String(fd.get("pin") ?? ""));
  if (!timingSafeEqual(given, pinDigest(pin))) return { error: "Wrong PIN." };
  (await cookies()).set(ADMIN_COOKIE, pinDigest(pin).toString("hex"), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 12,
    path: "/",
  });
  redirect("/admin");
}

export async function adminSetStatus(fd: FormData) {
  if (!(await isAdmin())) redirect("/admin");
  const code = str(fd, "code");
  const status = str(fd, "status");
  const note = str(fd, "note");
  const valid = status === "cancelled" || ORDER_STATUSES.some((s) => s.id === status);
  if (!valid) return;
  const order = db.prepare("SELECT id FROM orders WHERE code = ?").get(code) as
    | { id: number }
    | undefined;
  if (!order) return;
  db.prepare("UPDATE orders SET status = ? WHERE id = ?").run(status, order.id);
  db.prepare("INSERT INTO order_events (order_id, status, note) VALUES (?, ?, ?)").run(
    order.id,
    status,
    note || null,
  );
  if (status === "delivered") {
    db.prepare("UPDATE orders SET payment_status = 'paid' WHERE id = ?").run(order.id);
  }
  revalidatePath("/admin");
  revalidatePath(`/orders/${code}`);
}

export async function adminSetPaid(fd: FormData) {
  if (!(await isAdmin())) redirect("/admin");
  const code = str(fd, "code");
  db.prepare("UPDATE orders SET payment_status = 'paid' WHERE code = ?").run(code);
  revalidatePath("/admin");
  revalidatePath(`/orders/${code}`);
}
