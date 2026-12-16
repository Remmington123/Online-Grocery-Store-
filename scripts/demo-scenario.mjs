// Sets up a demo story so every demo account has something to do. Development only.
// It drives the real API with the demo logins (like a person would), so payments, floats and
// the money ledger all stay correct.
//
//   node scripts/demo-scenario.mjs            (the API must be running on port 4000)
//
// Run it on a freshly seeded database. Running it twice just adds a second copy of the story.

const API = process.env.API_URL ?? "http://127.0.0.1:4000";
const ADMIN = [process.env.SEED_ADMIN_PHONE ?? "0770000001", process.env.SEED_ADMIN_PASSWORD ?? "change-me-admin-123"];
const DEMO_PASSWORD = "demo-pass-123";

async function login(phone, password = DEMO_PASSWORD) {
  const res = await fetch(`${API}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone, password }) });
  if (!res.ok) throw new Error(`Login failed for ${phone}: ${res.status} ${await res.text()}`);
  return res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}

async function call(method, path, who, body) {
  const res = await fetch(API + path, {
    method,
    headers: { cookie: who, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

const step = (msg) => console.log("  - " + msg);

async function main() {
  const health = await fetch(`${API}/health`).catch(() => null);
  if (!health?.ok) throw new Error(`The API isn't running at ${API}. Start Groceryy first (desktop icon).`);

  const [customer, admin, merchant, shopper, driver, support] = await Promise.all([
    login("0770000010"), login(...ADMIN), login("0770000011"), login("0770000012"), login("0770000013"), login("0770000015"),
  ]);
  const id = async (who) => (await call("GET", "/auth/me", who)).user.id;
  const [customerId, shopperId, driverId] = await Promise.all([id(customer), id(shopper), id(driver)]);

  console.log("Setting up the Groceryy demo story...");

  // Customer's home address (Borrowdale, Harare Zone B).
  const existing = await call("GET", "/me/addresses", customer);
  const home =
    existing.find((a) => a.zone) ??
    (await call("POST", "/me/addresses", customer, {
      label: "Home", recipientName: "Demo Customer", recipientPhone: "0770000010", line1: "24 Kingsmead Road", suburb: "Borrowdale", city: "Harare", landmark: "Green gate",
    }));
  const addressId = home.id;

  const anywhere = (storeName, storeArea, budgetMinor, items) =>
    call("POST", "/orders", customer, { service: "ANYWHERE", storeName, storeArea, addressId, budgetMinor, substitutionPref: "CONTACT_ME", items });
  const pay = async (orderId, ref) => {
    const o = await call("POST", `/orders/${orderId}/payments`, customer, { method: "ecocash", payerPhone: "0770000010", customerRef: ref });
    return o.payments.find((p) => p.status === "PENDING");
  };
  const payAndConfirm = async (orderId, ref) => {
    const p = await pay(orderId, ref);
    await call("POST", `/admin/payments/${p.id}/confirm`, admin, { ref: "CONF-" + ref });
  };
  const stores = await call("GET", "/stores?city=Harare", "");
  const catalogue = async (name) => {
    const s = stores.find((x) => x.name === name);
    return { store: s, products: (await call("GET", `/stores/${s.slug}`, "")).products };
  };

  // 1. Delivered order with change credited: the customer can rate it and has credit.
  {
    const { id: oid } = await anywhere("Bon Marché", "Borrowdale Village", 3000, [
      { name: "Fresh milk 2L", quantity: "2" }, { name: "Brown bread", quantity: "1" }, { name: "Peanut butter", quantity: "1", note: "Crunchy" },
    ]);
    await payAndConfirm(oid, "MP-DEMO-1");
    await call("POST", `/admin/orders/${oid}/assign`, admin, { shopperId, driverId, floatRef: "ECO-FLOAT-D1" });
    const o = await call("POST", `/work/jobs/${oid}/start`, shopper);
    for (const it of o.items) await call("POST", `/work/jobs/${oid}/items/${it.id}`, shopper, { status: "FOUND", actualPriceMinor: 800 });
    await call("POST", `/work/jobs/${oid}/receipt`, shopper, { actualGoodsMinor: 2400, receiptRef: "TILL-1021" });
    await call("POST", `/work/jobs/${oid}/pickup`, driver);
    await call("POST", `/work/jobs/${oid}/deliver`, driver, { receivedBy: "Demo Customer" });
    await call("POST", `/admin/orders/${oid}/float-returned`, admin, { ref: "ECO-RET-D1" });
    step("Customer: a delivered order to rate, with the unspent money credited to their wallet");

    // Support story on that order.
    const t = await call("POST", "/me/tickets", customer, { orderId: oid, category: "DAMAGED", subject: "Milk carton leaking", body: "One of the milk cartons was leaking when it arrived." });
    const c = await call("POST", "/desk/credits", support, { customerId, ticketId: t.id, amountMinor: 150, reason: "Leaking milk carton" });
    void c;
    step("Support: an open ticket about leaking milk, with a $1.50 goodwill credit waiting for admin approval");
  }

  // 2. Cash-out request: admin approvals.
  await call("POST", "/me/cashouts", customer, { amountMinor: 200, method: "ecocash", toPhone: "0770000010" });
  step("Admin approvals: the customer asked to cash out $2.00 of credit");

  // 3. Payment submitted, waiting for admin to check it.
  {
    const { id: oid } = await anywhere("OK Mart", "Borrowdale Village", 2500, [{ name: "Roller meal 10kg", quantity: "1" }, { name: "Cooking oil 2L", quantity: "1" }]);
    await pay(oid, "MP-DEMO-3");
    step("Admin: a Shop Anywhere payment (EcoCash) to check and confirm");
  }

  // 4. Paid and confirmed: admin needs to assign a shopper.
  {
    const { id: oid } = await anywhere("TM Pick n Pay", "Sam Levy's Village", 4000, [
      { name: "Chicken pieces 2kg", quantity: "1" }, { name: "Rice 2kg", quantity: "1" }, { name: "Tomatoes", quantity: "1 kg" },
    ]);
    await payAndConfirm(oid, "MP-DEMO-4");
    step("Admin: a paid order waiting for a shopper to be assigned (suggestions shown first)");
  }

  // 5. Shopper has a list to shop, one item already proposed as a swap: the customer decides.
  {
    const { id: oid } = await anywhere("Spar", "Highland Park", 3500, [
      { name: "Eggs", quantity: "Tray of 30" }, { name: "Mazoe orange crush 2L", quantity: "1" }, { name: "Sunlight dishwashing liquid", quantity: "1" },
    ]);
    await payAndConfirm(oid, "MP-DEMO-5");
    await call("POST", `/admin/orders/${oid}/assign`, admin, { shopperId, driverId, floatRef: "ECO-FLOAT-D5" });
    const o = await call("POST", `/work/jobs/${oid}/start`, shopper);
    await call("POST", `/work/jobs/${oid}/items/${o.items[0].id}`, shopper, { status: "FOUND", actualPriceMinor: 450 });
    await call("POST", `/work/jobs/${oid}/items/${o.items[1].id}`, shopper, { status: "SUB_PROPOSED", subName: "Mazoe raspberry 2L", subPriceMinor: 420 });
    step("Shopper: a list being shopped at Spar; Customer: a swap (Mazoe raspberry) to approve or decline");
  }

  // 6. Deliver for Me ready for the driver to collect.
  {
    const { id: oid } = await call("POST", "/orders", customer, {
      service: "DELIVER", pickupName: "Gogo's house", pickupAddress: "14 Lomagundi Road, Avondale", pickupContact: "0771234567", packageDesc: "A box of vegetables from the garden", addressId,
    });
    await payAndConfirm(oid, "MP-DEMO-6");
    await call("POST", `/admin/orders/${oid}/assign`, admin, { driverId });
    step("Driver: a Deliver for Me pickup in Avondale");
  }

  // 7. Shop Online order waiting for the store to accept.
  {
    const { store, products } = await catalogue("Demo Fresh Mart");
    const pick = (n) => products.find((p) => p.name === n);
    const { id: oid } = await call("POST", "/orders", customer, {
      service: "ONLINE", storeId: store.id, addressId, items: [{ productId: pick("Tomatoes").id, qty: 2 }, { productId: pick("Eggs").id, qty: 1 }, { productId: pick("Fresh milk").id, qty: 2 }],
    });
    await payAndConfirm(oid, "MP-DEMO-7");
    step("Merchant: a new Shop Online order at Demo Fresh Mart to accept or reject");
  }

  // 8. Shop Online order being packed at the merchant's second store.
  {
    const { store, products } = await catalogue("Avondale Butchery & Deli");
    const pick = (n) => products.find((p) => p.name === n);
    const { id: oid } = await call("POST", "/orders", customer, {
      service: "ONLINE", storeId: store.id, addressId, items: [{ productId: pick("Beef stewing steak").id, qty: 1 }, { productId: pick("Whole chicken").id, qty: 1 }],
    });
    await payAndConfirm(oid, "MP-DEMO-8");
    await call("POST", `/merchant/stores/${store.id}/orders/${oid}/accept`, merchant);
    step("Merchant: an order being packed at Avondale Butchery & Deli (switch stores at the top of the merchant page)");
  }

  // 9. A store suggestion for admins to work through.
  await call("POST", "/me/store-requests", customer, { name: "Chisipite Fresh Foods", area: "Chisipite" });
  step("Admin: a customer store suggestion (Chisipite Fresh Foods)");

  // Staff say they're available, so assignment suggestions have something to rank.
  await call("POST", "/work/status", shopper, { availability: "ONLINE" });
  await call("POST", "/work/status", driver, { availability: "ONLINE" });

  console.log("Done. Log in at http://localhost:3000/login with any demo account (password demo-pass-123).");
}

main().catch((e) => {
  console.error("Demo setup failed:", e.message);
  process.exit(1);
});
