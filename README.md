# Groceryy

Grocery shopping & doorstep delivery marketplace for Harare: **Shop Anywhere**, **Deliver for Me** and (later) **Shop Online**.
The full plan is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```
apps/api         NestJS + Prisma (PostgreSQL) — the only thing that touches the database
apps/web         Next.js — customer site and every portal (/account /work /merchant /support /admin)
packages/shared  Money, fee calculator, roles and validation shared by both
prototype/       The first single-app prototype (kept for reference; runs on :3100)
```

## First-time setup

Needs Node 22+, Docker Desktop.

```powershell
npm install
npm run services:up                      # Postgres :5433, Redis :6380, Mailpit :8025
Copy-Item apps/api/.env.example apps/api/.env
npm run build:shared
npm run db:migrate                       # creates tables
npm run db:seed                          # roles, Harare zones, starter fees, admin + demo users
npm run dev                              # API on :4000, web on http://localhost:3000
```

## Start with one click (Windows)

The **Groceryy** desktop shortcut runs `scripts/start-groceryy.ps1`. It starts Docker Desktop and the
database if needed, applies new migrations, rebuilds only what changed, starts the API (4000) and website
(3000) in the background and opens http://localhost:3000. Clicking it again while it's running just
opens the browser. Logs go to `logs/`.

To recreate the shortcut: target `powershell.exe -NoProfile -ExecutionPolicy Bypass -File
"C:\Projects\Groceryy\scripts\start-groceryy.ps1"`, icon `groceryy.ico`.

```powershell
.\scripts\stop-groceryy.ps1        # stop the API and website
.\scripts\stop-groceryy.ps1 -All   # also stop the database and email containers
```

The original clickable prototype has its own launcher: `prototype/launch-prototype.vbs` (port 3100).

## Logging in (development seed)

| Who | Phone | Password |
| --- | --- | --- |
| Admin | value of `SEED_ADMIN_PHONE` in `apps/api/.env` | `SEED_ADMIN_PASSWORD` |
| Customer / Merchant / Shopper / Driver / Shopper+Driver / Support | 0770000010 … 0770000015 | `demo-pass-123` |

Demo users are never created when `NODE_ENV=production`. Change the admin password before anything is deployed.

### Demo story

With Groceryy running, `npm run demo` sets up a story so every demo account has something to do: a delivered order to rate, a swap to approve, a payment for the admin to check, an order waiting for a shopper, a list being shopped, a pickup for the driver, new and packing orders for the merchant (two stores: switch at the top of the merchant page), an open support ticket, a goodwill credit and a cash-out awaiting approval, and a store suggestion. Run it on a freshly seeded database. The seed also adds eight demo stores (made-up names) in Harare and Bulawayo.

## How access control works

* Every API route requires a session unless marked `@Public()`; `@Roles(...)` narrows it. Deny by default.
* Sessions are random tokens in an `HttpOnly` cookie; only their SHA-256 hash is stored, so a database leak can't be replayed.
* Staff roles are granted only by an admin (`/admin/users`) and every grant, revoke, suspension, fee, zone and rate change is written to the audit log.
* The web app hides what a role can't use, but the API is what enforces it.

## Fees

All fees are rows in `fee_rules`, edited at `/admin/fees`. Percentages are stored in basis points (8% = 800) and money in cents, so there's no floating-point rounding. The same `quote()` function in `packages/shared` is used for customer quotes and the admin preview.

## Tests

```powershell
npm run test        # shared unit tests + API end-to-end tests
npm run typecheck
npm run lint
```

The API tests never touch your development database. They use their own database, named like
`DATABASE_URL`'s with `_test` added (`groceryy_test`), or `TEST_DATABASE_URL` if you set it. Before each run
`apps/api/test/global-setup.ts` creates it if needed, then wipes, migrates and seeds it, so every run starts
from the same state. It refuses to reset a database whose name doesn't end in `_test`. Test photos go to
`apps/api/storage-test/`.

CI (`.github/workflows/ci.yml`) runs all of these against a fresh Postgres on every push.

## What's built

### Phase 1: Shop Anywhere & Deliver for Me

* **Customer** (`/account`): start a Shop Anywhere list or a Deliver for Me request, see the up-front total, pay and enter the reference, accept or decline swaps, follow progress live, and get unspent money back as Groceryy credit.
* **Admin** (`/admin/orders`): confirm payments, assign a shopper (recording the float sent to them, within their limit) and a driver, close floats when the shopper returns the change, cancel with a full credit. The overview shows money held and checks that the ledger balances.
* **Shopper / driver** (`/work`): mark items found, not available or suggest a swap; enter the receipt; collect; mark delivered.
* **Payments** go through a provider adapter (`apps/api/src/payments/providers.ts`). Today only the **manual** provider exists: the customer pays our EcoCash/InnBucks/bank and an admin confirms. Pesepay (or another provider) is added as a new adapter once chosen; capability flags stay `false` until confirmed with the provider.
* **Money** is recorded in a double-entry ledger (`ledger_*` tables). Balances are always calculated from entries, and each business event can only be posted once.
* **Credit**: customers can pay all or part of an order with their Groceryy credit, and ask to cash credit out (an admin approves and records the payout).
* **Photos**: shoppers attach receipts and swap photos, drivers attach pickup and proof-of-delivery photos. Photos are private to the order's people.
* **Notifications**: an in-app bell plus email through an outbox worker (Mailpit locally). SMS messages are queued but marked skipped until an SMS provider is chosen.
* **Support desk** (`/support`): customer tickets, internal notes, goodwill credit requests that need an admin's approval (`/admin/approvals`).

### Phase 2: Shop Online

* **Customers** (`/shop`) browse registered stores (no sign-in needed), fill a cart from one store, check out with a live quote and pay. If the store is out of something, that item comes back as credit.
* **Merchants** (`/merchant`) accept or reject orders, mark lines out of stock, mark the order packed, and manage products, prices and stock. Their statement shows sales less commission and payouts.
* **Admins** (`/admin/stores`) register stores, link merchant users, set each store's commission (default from the COMMISSION fee rule), and record payouts. Customers can suggest a store (`/account/suggest-store`); duplicates become votes, and everyone who asked is told when it joins.
* The store is settled in the ledger when the driver collects: the store is owed what was handed over less commission.

### Phase 3: Quality and insight

* **Ratings**: after delivery the customer rates the store, shopper and driver (once each, within 14 days). Staff see their average on `/work`; stores show theirs on `/shop`.
* **Order again**: one tap refills a Shop Online cart at today's prices, or pre-fills a Shop Anywhere / Deliver for Me form.
* **Availability and assignment suggestions**: shoppers and drivers say whether they're available. When assigning, the admin list puts the best suggestion first (available, fewest jobs in hand, same zone, well rated). The admin still chooses.
* **Reports** (`/admin/reports`): orders per day, by service and status, fees, commission, goodwill, ratings and top stores for any date range, with CSV downloads of orders and the ledger. Cells are protected against spreadsheet formula injection.

### Nationwide: one city at a time

* **Cities** (`/admin/zones`, "Cities & zones"): Zimbabwe's main cities and towns are listed, and admins can add more. Only **live** cities take orders; Harare starts live. A city can only go live once it has an active delivery zone and a delivery fee for every zone. Bulawayo comes with starter zones and fees, so it can be switched on as soon as local staff are ready.
* **Customers** pick their city when saving an address, see only the stores in their city on `/shop`, and can't send a store's order to an address in another city.
* **Admins** can filter orders and reports by city. Assignment suggestions list staff from another city last (staff belong to a city through their home zone), and the Fees page labels every zone with its city.

### Waiting on decisions

* **Online payments**: add a Pesepay (or other) adapter in `apps/api/src/payments/providers.ts` once the provider is chosen and its capabilities are confirmed.
* **SMS**: add a sender in `notifications.service.ts` (`send`) once an SMS provider is chosen.
