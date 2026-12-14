# Groceryy — customer web app (Phase 1)

Customers in Harare browse groceries, check out with a delivery slot, and track their order.
For now drivers and shoppers are assigned **by phone**. `/admin` is a small operator page you
use to move each order through its statuses, which the customer then sees on their tracking page.

## Open it from the desktop

Double-click the **Groceryy** icon on the desktop. It runs `launch-groceryy.vbs` (in the project root), which:
- opens http://localhost:3100 straight away if the app is already running;
- otherwise starts it hidden in the background (about 10 s), then opens it;
- rebuilds first, in a visible window, if you changed the code since the last build.

To stop the background app, run `stop-groceryy.ps1` in the project root (or restart the PC).

## Run it for development

```powershell
cd web
npm install
npm run dev
```

Open http://localhost:3000. The SQLite database is created automatically in `web/data/` with a starter catalogue.

- Operator page: http://localhost:3000/admin. The PIN is in `web/.env.local` (`ADMIN_PIN`).
- To reset all data, stop the server and delete the `web/data` folder.

## Where things live

| Path | What it is |
|---|---|
| `src/lib/pricing.ts` | **Business rules**: service fee %, minimum order, delivery zones and fees, time slots, payment methods, order statuses |
| `src/lib/catalogue.ts` | Starter product list (estimated prices) |
| `src/lib/db.ts` | Database schema (Node's built-in `node:sqlite`) |
| `src/lib/auth.ts` | Phone + password accounts and sessions (scrypt hashing, httpOnly cookie) |
| `src/app/actions.ts` | Server actions: register/login, place/cancel order, admin status updates |
| `src/components/cart.tsx` | Cart (stored in the browser, re-priced on the server at checkout) |
| `src/app/page.tsx` | Shop: search and categories |
| `src/app/checkout/` | Checkout: address, suburb zone, slot, substitutions, special requests, payment |
| `src/app/orders/` | Order history and live tracking timeline (refreshes every 20 s) |
| `src/app/admin/` | Minimal operator view |

## How an order flows

`placed → confirmed → shopping → on_the_way → delivered` (or `cancelled`).
Customers can cancel while an order is `placed` or `confirmed`. Notes you add in `/admin`
(e.g. "Driver: Tendai, ABC 1234") appear on the customer's tracking page.

## Not built yet (next phases)

1. **Real payments**: integrate a Zimbabwean gateway (e.g. Paynow) for EcoCash/InnBucks/card. Right now payment is recorded as *pending*.
2. **SMS/WhatsApp notifications** when the status changes.
3. **Shopper/driver app**: job list, item tick-off, out-of-stock and substitution calls, receipt and delivery photos, final bill adjustment.
4. **Full admin**: manage products and prices, partners, payouts, reports.
5. **Hosting**: move from SQLite to Postgres and deploy.
