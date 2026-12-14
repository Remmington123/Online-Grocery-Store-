/**
 * Phase 1 end-to-end: Shop Anywhere from list to delivery with change credited, a top-up, and a
 * Deliver for Me cancellation, checking the ledger stays balanced throughout.
 * Needs the seeded dev database (see README).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createApp } = require("../dist/bootstrap") as typeof import("../src/bootstrap");

let app: INestApplication;
let base = "";
const ADMIN = [process.env.SEED_ADMIN_PHONE ?? "0770000001", process.env.SEED_ADMIN_PASSWORD ?? "change-me-admin-123"] as const;

async function call(method: string, path: string, cookie?: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function login(phone: string, password = "demo-pass-123") {
  const res = await fetch(base + "/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone, password }) });
  expect(res.status).toBe(200);
  return res.headers.get("set-cookie")!.split(";")[0];
}

let customer = "", admin = "", shopper = "", driver = "", support = "", other = "";
let shopperId = "", driverId = "", addressId = "";

const ok = <T = any>(r: { status: number; body: T }, status = 200) => {
  expect(r.status, JSON.stringify(r.body)).toBe(status);
  return r.body;
};

async function payAndConfirm(orderId: string) {
  const o = ok(await call("POST", `/orders/${orderId}/payments`, customer, { method: "ecocash", payerPhone: "0770000010", customerRef: "MP" + Date.now() }), 201);
  const payment = o.payments.find((p: { status: string }) => p.status === "PENDING");
  return ok(await call("POST", `/admin/payments/${payment.id}/confirm`, admin, { ref: "CONF-" + payment.id.slice(0, 6) }));
}

async function walletBalance() {
  return ok(await call("GET", "/me/wallet", customer)).balanceMinor as number;
}

beforeAll(async () => {
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  [customer, admin, shopper, driver, support, other] = await Promise.all([
    login("0770000010"), login(...ADMIN), login("0770000012"), login("0770000013"), login("0770000015"), login("0770000014"),
  ]);
  shopperId = ok(await call("GET", "/auth/me", shopper)).user.id;
  driverId = ok(await call("GET", "/auth/me", driver)).user.id;
  addressId = ok(
    await call("POST", "/me/addresses", customer, { label: "Test home", recipientName: "Demo", recipientPhone: "0770000010", line1: "5 Test Close", suburb: "Borrowdale" }),
    201,
  ).id;
});

afterAll(async () => {
  if (addressId) await call("DELETE", `/me/addresses/${addressId}`, customer);
  await app?.close();
});

describe("Shop Anywhere, happy path with a swap and change credited", () => {
  let orderId = "";

  it("creates an order with a quote snapshot", async () => {
    const created = ok(
      await call("POST", "/orders", customer, {
        service: "ANYWHERE", storeName: "Bon Marché", storeArea: "Borrowdale Village", addressId, budgetMinor: 4000,
        substitutionPref: "CONTACT_ME",
        items: [{ name: "Bread", quantity: "2" }, { name: "Peanut butter", quantity: "1", note: "Crunchy" }, { name: "Milk 2L", quantity: "1", estPriceMinor: 250 }],
      }),
      201,
    );
    orderId = created.id;
    expect(created.code).toMatch(/^GR-[A-Z2-9]{6}$/);
    const o = ok(await call("GET", `/orders/${orderId}`, customer));
    expect(o.status).toBe("AWAITING_PAYMENT");
    expect(o.items).toHaveLength(3);
    expect(o.totalMinor).toBe(o.goodsMinor + o.bufferMinor + o.feesMinor);
    expect(o.bufferMinor).toBe(600);
    expect(o.paymentInstructions.headline).toMatch(/Send \$/);
  });

  it("is private to its customer until staff are assigned", async () => {
    expect((await call("GET", `/orders/${orderId}`, other)).status).toBe(403); // shopper-driver has no customer role
    expect((await call("GET", `/work/jobs/${orderId}`, shopper)).status).toBe(404);
    expect((await call("GET", `/admin/orders/${orderId}`, support)).status).toBe(200);
  });

  it("can't be assigned before payment", async () => {
    expect((await call("POST", `/admin/orders/${orderId}/assign`, admin, { shopperId, floatRef: "X" })).status).toBe(409);
  });

  it("payment confirmation funds the order exactly once", async () => {
    const o = await payAndConfirm(orderId);
    expect(o.status).toBe("FUNDED");
    const confirmed = o.payments.find((p: { status: string }) => p.status === "CONFIRMED");
    expect((await call("POST", `/admin/payments/${confirmed.id}/confirm`, admin, { ref: "again" })).status).toBe(409);
  });

  it("admin assigns a shopper (issuing a float) and a driver", async () => {
    expect((await call("POST", `/admin/orders/${orderId}/assign`, admin, { shopperId })).status).toBe(400); // float reference required
    const o = ok(await call("POST", `/admin/orders/${orderId}/assign`, admin, { shopperId, driverId, floatRef: "ECO-FLOAT-1" }));
    expect(o.status).toBe("SHOPPER_ASSIGNED");
    expect(o.floatMinor).toBe(4600);
  });

  it("shopper works through the list; the customer approves a swap", async () => {
    let o = ok(await call("POST", `/work/jobs/${orderId}/start`, shopper));
    expect(o.status).toBe("SHOPPING");
    const [bread, pb, milk] = o.items;
    ok(await call("POST", `/work/jobs/${orderId}/items/${bread.id}`, shopper, { status: "FOUND", actualPriceMinor: 1500 }));
    ok(await call("POST", `/work/jobs/${orderId}/items/${milk.id}`, shopper, { status: "UNAVAILABLE" }));
    o = ok(await call("POST", `/work/jobs/${orderId}/items/${pb.id}`, shopper, { status: "SUB_PROPOSED", subName: "Smooth peanut butter", subPriceMinor: 2000 }));
    expect(o.items.find((i: { id: string }) => i.id === pb.id).status).toBe("SUB_PROPOSED");

    // can't finish while the customer is deciding
    expect((await call("POST", `/work/jobs/${orderId}/receipt`, shopper, { actualGoodsMinor: 3500, receiptRef: "R1" })).status).toBe(409);
    // the driver can see the job but can't touch the shopping
    expect((await call("POST", `/work/jobs/${orderId}/items/${bread.id}`, driver, { status: "UNAVAILABLE" })).status).toBe(404);

    o = ok(await call("POST", `/orders/${orderId}/items/${pb.id}/decision`, customer, { approve: true }));
    expect(o.items.find((i: { id: string }) => i.id === pb.id).status).toBe("SUB_APPROVED");
    expect((await call("POST", `/orders/${orderId}/items/${pb.id}/decision`, customer, { approve: false })).status).toBe(409);
  });

  it("receipt under budget goes straight to delivery; change is credited on delivery", async () => {
    const before = await walletBalance();
    let o = ok(await call("POST", `/work/jobs/${orderId}/receipt`, shopper, { actualGoodsMinor: 3500, receiptRef: "TILL-0042" }));
    expect(o.status).toBe("AWAITING_PICKUP");
    expect(o.receiptFlagged).toBe(false);

    expect((await call("POST", `/work/jobs/${orderId}/deliver`, driver, { receivedBy: "Tariro" })).status).toBe(409); // not picked up yet
    ok(await call("POST", `/work/jobs/${orderId}/pickup`, driver));
    o = ok(await call("POST", `/work/jobs/${orderId}/deliver`, driver, { receivedBy: "Tariro" }));
    expect(o.status).toBe("DELIVERED");
    expect(o.creditedMinor).toBe(1100); // 4600 held - 3500 spent
    expect(await walletBalance()).toBe(before + 1100);
  });

  it("closing the float settles the shopper's balance", async () => {
    const staffBefore = ok(await call("GET", "/admin/staff?role=shopper", admin)).find((s: { id: string }) => s.id === shopperId);
    ok(await call("POST", `/admin/orders/${orderId}/float-returned`, admin, { ref: "ECO-RET-1" }));
    expect((await call("POST", `/admin/orders/${orderId}/float-returned`, admin, { ref: "again" })).status).toBe(409);
    const staffAfter = ok(await call("GET", "/admin/staff?role=shopper", admin)).find((s: { id: string }) => s.id === shopperId);
    expect(staffBefore.outstandingFloatMinor - staffAfter.outstandingFloatMinor).toBe(4600);
  });
});

describe("Shop Anywhere with a top-up", () => {
  it("asks for a top-up when the receipt exceeds the deposit", async () => {
    const { id } = ok(
      await call("POST", "/orders", customer, { service: "ANYWHERE", storeName: "Mbare Musika", storeArea: "Mbare", addressId, budgetMinor: 1000, substitutionPref: "NEVER", items: [{ name: "Tomatoes" }] }),
      201,
    );
    await payAndConfirm(id);
    ok(await call("POST", `/admin/orders/${id}/assign`, admin, { shopperId, driverId, floatRef: "ECO-FLOAT-2" }));
    let o = ok(await call("POST", `/work/jobs/${id}/start`, shopper));
    expect((await call("POST", `/work/jobs/${id}/items/${o.items[0].id}`, shopper, { status: "SUB_PROPOSED", subName: "x", subPriceMinor: 1 })).status).toBe(400); // NEVER replace
    ok(await call("POST", `/work/jobs/${id}/items/${o.items[0].id}`, shopper, { status: "FOUND", actualPriceMinor: 1500 }));
    o = ok(await call("POST", `/work/jobs/${id}/receipt`, shopper, { actualGoodsMinor: 1500, receiptRef: "MBARE-1" }));
    expect(o.status).toBe("TOP_UP_REQUIRED");
    expect(o.topUpMinor).toBe(350); // held 1000 + 15% = 1150

    const after = await payAndConfirm(id);
    expect(after.status).toBe("AWAITING_PICKUP");
    expect(after.payments.filter((p: { purpose: string; status: string }) => p.purpose === "TOP_UP" && p.status === "CONFIRMED")).toHaveLength(1);
    ok(await call("POST", `/admin/orders/${id}/float-returned`, admin, { ref: "REIMBURSE-1" })); // shopper spent 1500 of an 1150 float: reimbursed
  });
});

describe("Deliver for Me", () => {
  it("cancelling after payment credits the full amount", async () => {
    const { id } = ok(
      await call("POST", "/orders", customer, { service: "DELIVER", pickupName: "Gogo's house", pickupAddress: "14 Lomagundi Rd, Avondale", packageDesc: "One box of vegetables", addressId }),
      201,
    );
    const paid = await payAndConfirm(id);
    expect(paid.status).toBe("AWAITING_PICKUP");
    expect(paid.goodsMinor).toBe(0);
    const before = await walletBalance();
    const o = ok(await call("POST", `/orders/${id}/cancel`, customer, { reason: "Changed my mind" }));
    expect(o.status).toBe("CANCELLED");
    expect(await walletBalance()).toBe(before + paid.totalMinor);
    expect((await call("POST", `/orders/${id}/cancel`, customer, { reason: "again" })).status).toBe(409);
  });
});

describe("notifications", () => {
  it("tells the customer, admins and staff about the events that matter to them", async () => {
    const { id, code } = ok(
      await call("POST", "/orders", customer, { service: "DELIVER", pickupName: "Courier", pickupAddress: "Msasa", packageDesc: "Box", addressId }),
      201,
    );
    ok(await call("POST", `/orders/${id}/payments`, customer, { method: "ecocash", payerPhone: "0770000010", customerRef: "NOTE-1" }), 201);
    const adminBox = ok(await call("GET", "/me/notifications", admin));
    expect(adminBox.items[0].title).toBe(`Payment to check · ${code}`);
    expect(adminBox.items[0].link).toBe(`/admin/orders/${id}`);

    const o = ok(await call("GET", `/admin/orders/${id}`, admin));
    ok(await call("POST", `/admin/payments/${o.payments[0].id}/confirm`, admin, { ref: "NOTE-OK" }));
    const box = ok(await call("GET", "/me/notifications", customer));
    expect(box.unread).toBeGreaterThan(0);
    expect(box.items[0].title).toBe(`Payment received · ${code}`);
    expect(box.items.some((n: { title: string }) => n.title.includes("Payment to check"))).toBe(false);

    ok(await call("POST", `/admin/orders/${id}/assign`, admin, { driverId }));
    expect(ok(await call("GET", "/me/notifications", driver)).items[0].title).toBe(`New delivery ${code}`);

    ok(await call("POST", "/me/notifications/read-all", customer));
    expect(ok(await call("GET", "/me/notifications", customer)).unread).toBe(0);

    // the outbox has an SMS for the customer, and admins can see it; customers can't
    const outbox = ok(await call("GET", "/admin/outbox", admin));
    expect(outbox.some((m: { channel: string; body: string }) => m.channel === "SMS" && m.body.includes("Payment confirmed"))).toBe(true);
    expect((await call("GET", "/admin/outbox", customer)).status).toBe(403);

    ok(await call("POST", `/admin/orders/${id}/cancel`, admin, { reason: "test cleanup" }));
  });
});

describe("photos", () => {
  const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082", "hex");
  async function upload(cookie: string, orderId: string, kind: string, bytes: Buffer, name = "r.png") {
    const fd = new FormData();
    fd.append("photo", new Blob([new Uint8Array(bytes)]), name);
    const res = await fetch(`${base}/orders/${orderId}/photos?kind=${kind}`, { method: "POST", headers: { cookie }, body: fd });
    return { status: res.status, body: (await res.json()) as { id: string } };
  }

  it("shopper adds a receipt photo the customer can see; others can't", async () => {
    const { id } = ok(
      await call("POST", "/orders", customer, { service: "ANYWHERE", storeName: "OK Mart", storeArea: "CBD", addressId, budgetMinor: 1500, items: [{ name: "Rice" }] }),
      201,
    );
    await payAndConfirm(id);
    ok(await call("POST", `/admin/orders/${id}/assign`, admin, { shopperId, driverId, floatRef: "ECO-PHOTO" }));

    expect((await upload(customer, id, "RECEIPT", png)).status).toBe(403); // customers don't upload
    expect((await upload(driver, id, "RECEIPT", png)).status).toBe(403); // wrong kind for a driver
    expect((await upload(shopper, id, "RECEIPT", Buffer.from("<script>alert(1)</script>"), "x.png")).status).toBe(400); // not an image
    const up = await upload(shopper, id, "RECEIPT", png);
    expect(up.status).toBe(201);
    expect((await upload(driver, id, "DELIVERY", png)).status).toBe(201);

    const o = ok(await call("GET", `/orders/${id}`, customer));
    expect(o.photos.map((p: { kind: string }) => p.kind)).toEqual(["RECEIPT", "DELIVERY"]);
    const img = await fetch(`${base}/photos/${up.body.id}`, { headers: { cookie: customer } });
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toBe("image/png");
    expect((await fetch(`${base}/photos/${up.body.id}`, { headers: { cookie: other } })).status).toBe(404);
    expect((await fetch(`${base}/photos/${up.body.id}`)).status).toBe(401);

    // finish the shopping and close the float so the demo shopper isn't left holding money
    const started = ok(await call("POST", `/work/jobs/${id}/start`, shopper));
    ok(await call("POST", `/work/jobs/${id}/items/${started.items[0].id}`, shopper, { status: "FOUND", actualPriceMinor: 1000 }));
    ok(await call("POST", `/work/jobs/${id}/receipt`, shopper, { actualGoodsMinor: 1000, receiptRef: "PHOTO-R" }));
    ok(await call("POST", `/admin/orders/${id}/float-returned`, admin, { ref: "PHOTO-RET" }));
  });
});

describe("Groceryy credit", () => {
  it("pays an order entirely from credit, without staff confirmation", async () => {
    const credit = await walletBalance();
    expect(credit).toBeGreaterThan(1000); // earlier tests left credit
    const { id } = ok(
      await call("POST", "/orders", customer, { service: "DELIVER", pickupName: "Pharmacy", pickupAddress: "Avondale shops", packageDesc: "Small bag", addressId }),
      201,
    );
    const before = ok(await call("GET", `/orders/${id}`, customer));
    if (before.totalMinor > credit) return; // not enough credit in this database to exercise the full path
    const o = ok(await call("POST", `/orders/${id}/pay-with-credit`, customer));
    expect(o.status).toBe("AWAITING_PICKUP");
    expect(o.payments[0]).toMatchObject({ provider: "wallet", status: "CONFIRMED", amountMinor: o.totalMinor });
    expect(await walletBalance()).toBe(credit - o.totalMinor);
    expect((await call("POST", `/orders/${id}/pay-with-credit`, customer)).status).toBe(409);
    ok(await call("POST", `/orders/${id}/cancel`, customer, { reason: "test" })); // money goes back
    expect(await walletBalance()).toBe(credit);
  });

  it("uses credit for part of a deposit and the rest by EcoCash; cancelling returns only what was paid", async () => {
    const credit = await walletBalance();
    const budget = credit + 2000; // more than the credit covers
    const { id } = ok(
      await call("POST", "/orders", customer, { service: "ANYWHERE", storeName: "TM Pick n Pay", storeArea: "Avondale", addressId, budgetMinor: budget, items: [{ name: "Big shop" }] }),
      201,
    );
    let o = ok(await call("POST", `/orders/${id}/pay-with-credit`, customer));
    expect(o.status).toBe("AWAITING_PAYMENT");
    expect(o.paymentInstructions.paidMinor).toBe(credit);
    expect(o.paymentInstructions.remainingMinor).toBe(o.totalMinor - credit);
    expect(await walletBalance()).toBe(0);
    expect((await call("POST", `/orders/${id}/pay-with-credit`, customer)).status).toBe(400); // nothing left to use

    o = ok(await call("POST", `/orders/${id}/payments`, customer, { method: "ecocash", payerPhone: "0770000010", customerRef: "PART-1" }), 201);
    expect(o.payments.find((p: { status: string }) => p.status === "PENDING").amountMinor).toBe(o.totalMinor - credit);

    o = ok(await call("POST", `/orders/${id}/cancel`, customer, { reason: "too expensive" }));
    expect(o.status).toBe("CANCELLED");
    expect(await walletBalance()).toBe(credit);
  });

  it("completes a deposit made of credit plus a confirmed EcoCash payment", async () => {
    const credit = await walletBalance();
    const { id } = ok(
      await call("POST", "/orders", customer, { service: "ANYWHERE", storeName: "Spar", storeArea: "Avondale", addressId, budgetMinor: credit + 1000, items: [{ name: "Eggs" }] }),
      201,
    );
    ok(await call("POST", `/orders/${id}/pay-with-credit`, customer));
    const o = await payAndConfirm(id);
    expect(o.status).toBe("FUNDED");
    expect(o.payments.filter((p: { status: string }) => p.status === "CONFIRMED").reduce((s: number, p: { amountMinor: number }) => s + p.amountMinor, 0)).toBe(o.totalMinor);
    ok(await call("POST", `/admin/orders/${id}/cancel`, admin, { reason: "test cleanup" }));
    expect(await walletBalance()).toBe(o.totalMinor);
  });
});

describe("support desk, credits and cash-outs", () => {
  it("customer opens a request; support replies; internal notes stay internal; others can't see it", async () => {
    const t = ok(await call("POST", "/me/tickets", customer, { category: "MISSING_ITEM", subject: "Bread missing", body: "The bread wasn't in the bag." }), 201);
    expect(t.code).toMatch(/^T-/);
    expect(ok(await call("GET", "/me/notifications", support)).items[0].title).toBe(`New request ${t.code}`);

    expect([403, 404]).toContain((await call("GET", `/me/tickets/${t.id}`, other)).status);
    expect((await call("GET", "/desk/tickets", customer)).status).toBe(403);
    expect(ok(await call("GET", "/desk/tickets?status=OPEN", support)).some((x: { id: string }) => x.id === t.id)).toBe(true);

    ok(await call("POST", `/desk/tickets/${t.id}/messages`, support, { body: "Customer has ordered with us before; likely genuine.", internal: true }), 201);
    const after = ok(await call("POST", `/desk/tickets/${t.id}/messages`, support, { body: "Sorry about that! We'll credit you." }), 201);
    expect(after.status).toBe("WAITING_CUSTOMER");

    const seen = ok(await call("GET", `/me/tickets/${t.id}`, customer));
    expect(seen.messages).toHaveLength(2); // internal note hidden
    expect(seen.messages[1].author.name).toContain("(Groceryy support)");
    expect((await call("POST", `/desk/tickets/${t.id}/messages`, customer, { body: "x" })).status).toBe(403);

    const replied = ok(await call("POST", `/me/tickets/${t.id}/messages`, customer, { body: "Thanks" }), 201);
    expect(replied.status).toBe("OPEN");
  });

  it("support asks for a credit; only an admin can approve it; it lands in the wallet once", async () => {
    const before = await walletBalance();
    const me = ok(await call("GET", "/auth/me", customer)).user.id;
    const t = ok(await call("POST", "/me/tickets", customer, { category: "DAMAGED", subject: "Eggs broken", body: "Half the eggs were broken." }), 201);
    const c = ok(await call("POST", "/desk/credits", support, { customerId: me, ticketId: t.id, amountMinor: 250, reason: "Broken eggs" }), 201);
    expect(c.status).toBe("REQUESTED");
    expect(await walletBalance()).toBe(before); // nothing until approved

    expect((await call("POST", `/admin/credits/${c.id}/decide`, support, { approve: true })).status).toBe(403);
    ok(await call("POST", `/admin/credits/${c.id}/decide`, admin, { approve: true, note: "ok" }));
    expect(await walletBalance()).toBe(before + 250);
    expect((await call("POST", `/admin/credits/${c.id}/decide`, admin, { approve: true })).status).toBe(409);

    const seen = ok(await call("GET", `/me/tickets/${t.id}`, customer));
    expect(seen.credits).toEqual([expect.objectContaining({ amountMinor: 250, status: "APPROVED" })]);
    ok(await call("POST", `/desk/tickets/${t.id}/status`, support, { status: "RESOLVED" }));
  });

  it("cash-out reserves credit immediately, and is either paid or returned", async () => {
    const before = await walletBalance();
    expect((await call("POST", "/me/cashouts", customer, { amountMinor: before + 100, method: "ecocash", toPhone: "0770000010" })).status).toBe(400);

    const a = ok(await call("POST", "/me/cashouts", customer, { amountMinor: 300, method: "ecocash", toPhone: "0770000010" }), 201);
    expect(await walletBalance()).toBe(before - 300);
    ok(await call("POST", `/me/cashouts/${a.id}/cancel`, customer));
    expect(await walletBalance()).toBe(before);
    expect((await call("POST", `/me/cashouts/${a.id}/cancel`, customer)).status).toBe(409);

    const b = ok(await call("POST", "/me/cashouts", customer, { amountMinor: 200, method: "ecocash", toPhone: "0770000010" }), 201);
    expect((await call("POST", `/admin/cashouts/${b.id}/paid`, support, { ref: "X" })).status).toBe(403);
    const paid = ok(await call("POST", `/admin/cashouts/${b.id}/paid`, admin, { ref: "ECO-OUT-1" }));
    expect(paid.status).toBe("APPROVED");
    expect(await walletBalance()).toBe(before - 200);
    expect((await call("POST", `/admin/cashouts/${b.id}/reject`, admin, { reason: "late" })).status).toBe(409);

    const c = ok(await call("POST", "/me/cashouts", customer, { amountMinor: 100, method: "innbucks", toPhone: "0770000010" }), 201);
    ok(await call("POST", `/admin/cashouts/${c.id}/reject`, admin, { reason: "Number not registered" }));
    expect(await walletBalance()).toBe(before - 200);
  });
});

describe("money dashboard", () => {
  it("is admin-only and the ledger always balances", async () => {
    expect((await call("GET", "/admin/money", support)).status).toBe(403);
    const m = ok(await call("GET", "/admin/money", admin));
    expect(m.ledgerBalanced).toBe(true);
    expect(m.businessCashMinor).toBe(
      m.depositsHeldMinor + m.customerCreditMinor + m.cashoutsPendingMinor + m.feeRevenueMinor - m.floatsOutstandingMinor - m.goodwillMinor,
    );
  });
});
