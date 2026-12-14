/**
 * End-to-end checks against a real Postgres (the docker-compose one locally, a service container in CI).
 * Requires: migrated + seeded database (npm run db:deploy && npm run db:seed).
 * Imports the compiled app from dist/ so Nest's decorator metadata is exactly what production runs.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createApp } = require("../dist/bootstrap") as typeof import("../src/bootstrap");

let app: INestApplication;
let base = "";
const DEMO_PASSWORD = "demo-pass-123";

async function call(method: string, path: string, opts: { cookie?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
      ...(opts.cookie ? { cookie: opts.cookie } : {}),
      ...opts.headers,
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, setCookie: res.headers.get("set-cookie") };
}

async function login(phone: string, password = DEMO_PASSWORD) {
  const r = await call("POST", "/auth/login", { body: { phone, password } });
  expect(r.status, `login ${phone}: ${JSON.stringify(r.body)}`).toBe(200);
  const cookie = r.setCookie!.split(";")[0];
  return { cookie, home: r.body.home as string, roles: r.body.user.roles as string[] };
}

beforeAll(async () => {
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
});

afterAll(async () => {
  await app?.close();
});

describe("health & public", () => {
  it("reports the database is up", async () => {
    const r = await call("GET", "/health");
    expect(r.status).toBe(200);
    expect(r.body.db).toBe("up");
  });

  it("quotes Shop Anywhere with buffer and shopping fee from the seeded rules", async () => {
    const r = await call("POST", "/pricing/quote", { body: { service: "ANYWHERE", suburb: "borrowdale", goodsMinor: 4000 } });
    expect(r.status).toBe(200);
    expect(r.body.zoneName).toBe("Zone B");
    const types = r.body.fees.map((f: { type: string }) => f.type);
    expect(types).toEqual(expect.arrayContaining(["SERVICE", "SHOPPING", "DELIVERY"]));
    expect(r.body.bufferMinor).toBeGreaterThan(0);
  });
});

describe("authentication", () => {
  it("rejects a wrong password with a generic message", async () => {
    const r = await call("POST", "/auth/login", { body: { phone: "0770000010", password: "wrong-password" } });
    expect(r.status).toBe(401);
    expect(r.body.message).toMatch(/wrong phone number or password/i);
  });

  it("requires login for private routes", async () => {
    expect((await call("GET", "/auth/me")).status).toBe(401);
    expect((await call("GET", "/me/addresses")).status).toBe(401);
    expect((await call("GET", "/admin/overview")).status).toBe(401);
  });

  it("registers a new customer who gets only the customer role", async () => {
    const phone = "078" + String(Date.now()).slice(-7);
    const r = await call("POST", "/auth/register", { body: { name: "Test Person", phone, password: "a-good-password" } });
    expect(r.status).toBe(201);
    expect(r.body.user.roles).toEqual(["customer"]);
    expect(r.body.home).toBe("/account");
    expect(r.setCookie).toMatch(/HttpOnly/i);
  });

  it("logout revokes the session", async () => {
    const { cookie } = await login("0770000010");
    expect((await call("GET", "/auth/me", { cookie })).status).toBe(200);
    await call("POST", "/auth/logout", { cookie });
    expect((await call("GET", "/auth/me", { cookie })).status).toBe(401);
  });

  it("blocks cross-site and non-JSON writes", async () => {
    const evil = await call("POST", "/auth/login", { body: { phone: "0770000010", password: DEMO_PASSWORD }, headers: { origin: "https://evil.example" } });
    expect(evil.status).toBe(403);
    const form = await fetch(base + "/auth/login", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "phone=0770000010" });
    expect(form.status).toBe(415);
  });
});

describe("role-based access", () => {
  const cases: [string, string, string][] = [
    ["customer", "0770000010", "/account"],
    ["merchant", "0770000011", "/merchant"],
    ["shopper", "0770000012", "/work"],
    ["driver", "0770000013", "/work"],
    ["support", "0770000015", "/support"],
  ];

  it.each(cases)("%s lands on their own home and cannot use admin endpoints", async (_role, phone, home) => {
    const s = await login(phone);
    expect(s.home).toBe(home);
    expect((await call("GET", "/admin/overview", { cookie: s.cookie })).status).toBe(403);
    expect((await call("GET", "/admin/users", { cookie: s.cookie })).status).toBe(403);
    expect((await call("GET", "/admin/pricing/fee-rules", { cookie: s.cookie })).status).toBe(403);
  });

  it("only support and admin can search customers", async () => {
    const support = await login("0770000015");
    const customer = await login("0770000010");
    const shopper = await login("0770000012");
    expect((await call("GET", "/support/customers?q=demo", { cookie: support.cookie })).status).toBe(200);
    expect((await call("GET", "/support/customers?q=demo", { cookie: customer.cookie })).status).toBe(403);
    expect((await call("GET", "/support/customers?q=demo", { cookie: shopper.cookie })).status).toBe(403);
  });

  it("a person can hold shopper and driver roles together", async () => {
    const s = await login("0770000014");
    expect(s.roles.sort()).toEqual(["driver", "shopper"]);
    expect(s.home).toBe("/work");
  });

  it("customers only see their own addresses", async () => {
    const a = await login("0770000010");
    const b = await login(process.env.SEED_ADMIN_PHONE ?? "0770000001", process.env.SEED_ADMIN_PASSWORD ?? "change-me-admin-123");
    const created = await call("POST", "/me/addresses", {
      cookie: a.cookie,
      body: { label: "Home", recipientName: "Demo", recipientPhone: "0770000010", line1: "1 Test Rd", suburb: "Avondale" },
    });
    expect(created.status).toBe(201);
    expect(created.body.zoneId).toBeTruthy();
    const theirs = await call("GET", "/me/addresses", { cookie: b.cookie });
    expect(theirs.body.find((x: { id: string }) => x.id === created.body.id)).toBeUndefined();
    expect((await call("DELETE", `/me/addresses/${created.body.id}`, { cookie: b.cookie })).status).toBe(404);
    expect((await call("DELETE", `/me/addresses/${created.body.id}`, { cookie: a.cookie })).status).toBe(200);
  });
});

describe("admin configuration", () => {
  it("admin can edit a fee, the quote changes, and the change is audited", async () => {
    const admin = await login(process.env.SEED_ADMIN_PHONE ?? "0770000001", process.env.SEED_ADMIN_PASSWORD ?? "change-me-admin-123");
    expect(admin.home).toBe("/admin");
    const rules = await call("GET", "/admin/pricing/fee-rules", { cookie: admin.cookie });
    const priority = rules.body.find((r: { feeType: string; service: string; zoneId: string | null }) => r.feeType === "PRIORITY" && r.service === "ALL" && !r.zoneId);
    expect(priority).toBeTruthy();

    const original = priority.value;
    const payload = (value: number) => ({
      feeType: priority.feeType, service: priority.service, zoneId: null, calc: priority.calc,
      value, minMinor: priority.minMinor, maxMinor: priority.maxMinor, currency: priority.currency, active: true,
    });
    try {
      const upd = await call("PUT", `/admin/pricing/fee-rules/${priority.id}`, { cookie: admin.cookie, body: payload(450) });
      expect(upd.status).toBe(200);
      const q = await call("POST", "/pricing/quote", { body: { service: "DELIVER", suburb: "Avondale", goodsMinor: 0, priority: true } });
      expect(q.body.fees.find((f: { type: string }) => f.type === "PRIORITY").amountMinor).toBe(450);

      const audit = await call("GET", "/admin/audit?entityType=fee_rule", { cookie: admin.cookie });
      expect(audit.body[0].action).toBe("fee.update");
      expect(audit.body[0].after.value).toBe(450);
    } finally {
      await call("PUT", `/admin/pricing/fee-rules/${priority.id}`, { cookie: admin.cookie, body: payload(original) });
    }
  });

  it("rejects invalid fee rules", async () => {
    const admin = await login(process.env.SEED_ADMIN_PHONE ?? "0770000001", process.env.SEED_ADMIN_PASSWORD ?? "change-me-admin-123");
    const bad = await call("POST", "/admin/pricing/fee-rules", {
      cookie: admin.cookie,
      body: { feeType: "SERVICE", service: "ALL", zoneId: null, calc: "PERCENT", value: 20000, minMinor: null, maxMinor: null, currency: "USD", active: true },
    });
    expect(bad.status).toBe(400);
  });

  it("admin grants and revokes a role; the user's access follows immediately", async () => {
    const admin = await login(process.env.SEED_ADMIN_PHONE ?? "0770000001", process.env.SEED_ADMIN_PASSWORD ?? "change-me-admin-123");
    const customer = await login("0770000010");
    const me = await call("GET", "/auth/me", { cookie: customer.cookie });
    const id = me.body.user.id;
    try {
      expect((await call("POST", `/admin/users/${id}/roles`, { cookie: admin.cookie, body: { role: "support" } })).status).toBe(201);
      expect((await call("GET", "/support/customers?q=demo", { cookie: customer.cookie })).status).toBe(200);
    } finally {
      await call("DELETE", `/admin/users/${id}/roles/support`, { cookie: admin.cookie });
    }
    expect((await call("GET", "/support/customers?q=demo", { cookie: customer.cookie })).status).toBe(403);
  });

  it("admin cannot remove their own admin role", async () => {
    const admin = await login(process.env.SEED_ADMIN_PHONE ?? "0770000001", process.env.SEED_ADMIN_PASSWORD ?? "change-me-admin-123");
    const me = await call("GET", "/auth/me", { cookie: admin.cookie });
    expect((await call("DELETE", `/admin/users/${me.body.user.id}/roles/admin`, { cookie: admin.cookie })).status).toBe(400);
  });
});
