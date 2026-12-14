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

## Logging in (development seed)

| Who | Phone | Password |
| --- | --- | --- |
| Admin | value of `SEED_ADMIN_PHONE` in `apps/api/.env` | `SEED_ADMIN_PASSWORD` |
| Customer / Merchant / Shopper / Driver / Shopper+Driver / Support | 0770000010 … 0770000015 | `demo-pass-123` |

Demo users are never created when `NODE_ENV=production`. Change the admin password before anything is deployed.

## How access control works

* Every API route requires a session unless marked `@Public()`; `@Roles(...)` narrows it. Deny by default.
* Sessions are random tokens in an `HttpOnly` cookie; only their SHA-256 hash is stored, so a database leak can't be replayed.
* Staff roles are granted only by an admin (`/admin/users`) and every grant, revoke, suspension, fee, zone and rate change is written to the audit log.
* The web app hides what a role can't use, but the API is what enforces it.

## Fees

All fees are rows in `fee_rules`, edited at `/admin/fees`. Percentages are stored in basis points (8% = 800) and money in cents, so there's no floating-point rounding. The same `quote()` function in `packages/shared` is used for customer quotes and the admin preview.

## Tests

```powershell
npm run test        # shared unit tests + API end-to-end tests (needs the seeded dev database)
npm run typecheck
npm run lint
```

CI (`.github/workflows/ci.yml`) runs all of these against a fresh Postgres on every push.

## Phase 1 so far: Shop Anywhere & Deliver for Me

* **Customer** (`/account`): start a Shop Anywhere list or a Deliver for Me request, see the up-front total, pay and enter the reference, accept or decline swaps, follow progress live, and get unspent money back as Groceryy credit.
* **Admin** (`/admin/orders`): confirm payments, assign a shopper (recording the float sent to them, within their limit) and a driver, close floats when the shopper returns the change, cancel with a full credit. The overview shows money held and checks that the ledger balances.
* **Shopper / driver** (`/work`): mark items found, not available or suggest a swap; enter the receipt; collect; mark delivered.
* **Payments** go through a provider adapter (`apps/api/src/payments/providers.ts`). Today only the **manual** provider exists: the customer pays our EcoCash/InnBucks/bank and an admin confirms. Pesepay (or another provider) is added as a new adapter once chosen; capability flags stay `false` until confirmed with the provider.
* **Money** is recorded in a double-entry ledger (`ledger_*` tables). Balances are always calculated from entries, and each business event can only be posted once.
