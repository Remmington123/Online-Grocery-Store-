# Groceryy Marketplace — Architecture & Delivery Plan

Status: **proposal, awaiting approval** · Written 14 Dec 2026 · Market: Harare first, then other Zimbabwean cities.

This document turns the product brief into a buildable system. It covers the recommended stack (and where it differs from the preferred one), the module layout, roles, the money and payment design, the main workflows, the database model and a phased roadmap. Nothing here is implemented yet. The current `web/` app is a single-store prototype that stays running as a demo until Phase 1 replaces it.

---

## 1. Key decisions at a glance

| Area | Recommendation | Changed from brief? |
|---|---|---|
| Frontend | Next.js + React + TypeScript + Tailwind, **one web app** with route groups for customer, merchant, shopper/driver, admin and support | Same |
| Shopper & driver app | **Installable PWA** (mobile web) inside the same Next.js app, with camera for receipts and GPS. Native app later, if needed | Clarification |
| Backend | **NestJS** API (modular monolith) | Same |
| Database / ORM | PostgreSQL + Prisma | Same |
| Background jobs | **Add Redis + BullMQ** for payment polling, assignment timeouts, reminders and notification sending | **Added** (see 1.1) |
| Real-time | Socket.IO gateway in NestJS (Redis adapter when we scale past one server) | Same |
| Maps | Google Maps: Places autocomplete and pin-drop, plus a free-text "landmark" field. Zone-based delivery fees first, distance-based later | Same, with a fallback |
| Payments | Provider **adapter layer with capability flags**. Pesepay first, Paynow second. A "manual" adapter (cash or EcoCash confirmed by an admin) until a merchant account and sandbox keys exist | Same, but verified first (section 5) |
| Notifications | Channel adapters: in-app and email first, then SMS, then WhatsApp once Meta business verification and template approval are done | Same, staged |
| Images | Cloudinary (receipts, product images, store photos), with signed uploads | Same |
| Repo | pnpm monorepo (Turborepo): `apps/web`, `apps/api`, `packages/shared`. Docker Compose for Postgres, Redis and a local mail catcher | Same |
| Location of code | **Move the project out of OneDrive** (e.g. `C:\Projects\Groceryy`) and put it on GitHub | **Required** (OneDrive broke npm installs twice) |

### 1.1 Why the changes

- **Redis + BullMQ.** Pesepay's result callback fires only once, and only when a payment reaches a final status (SUCCESS, FAILED, CANCELLED or REVERSED); pending states are not pushed. Paynow also recommends polling the poll URL to confirm a status. So we need reliable scheduled polling. The same job system handles "shopper didn't accept in 5 minutes → reassign", "customer hasn't approved the substitution in 10 minutes → apply their default preference", and sending notifications without slowing down requests.
- **PWA for shoppers and drivers.** It ships with the web app, so there's nothing to publish to an app store. It can use the camera and location, and installs to the home screen. For the first 10–50 shoppers that's enough.
- **One Next.js app for all portals.** It shares one design system and one login, and each role only sees its own section (enforced by the API, not just the UI).
- **This PC has 7.8 GB RAM.** Postgres, Redis, the API and the web app together will run, but expect it to be tight. Close heavy apps while developing.

---

## 2. System overview

```mermaid
flowchart LR
  subgraph Clients
    C[Customer web / mobile web]
    M[Merchant portal]
    S[Shopper & driver PWA]
    A[Admin & support portal]
  end
  C & M & S & A -->|HTTPS + WebSocket| WEB[Next.js app]
  WEB -->|REST / JSON| API[NestJS API]
  WEB <-->|Socket.IO| API
  API --> PG[(PostgreSQL)]
  API --> RD[(Redis)]
  RD --> JOBS[BullMQ workers]
  JOBS --> API
  API --> PAY[Payment adapters: Pesepay, Paynow, Manual]
  API --> NOTIF[Notification adapters: email, SMS, WhatsApp]
  API --> MEDIA[Cloudinary]
  API --> MAPS[Google Maps APIs]
  PAY -->|result callbacks| API
```

### 2.1 API modules (NestJS)

| Module | Responsibility |
|---|---|
| `auth` | Registration, login (phone + password; OTP later), sessions/JWT, password reset |
| `users` | Profiles, roles, addresses, staff approvals |
| `rbac` | Role and permission guards, store-scoped access for merchant staff |
| `stores` | Registered stores, opening hours, zones served, store members |
| `catalog` | Categories, products, prices per currency, images, inventory |
| `cart` / `checkout` | Carts per store, quotes, order creation |
| `orders` | Shop Online orders and merchant workflow (accept/reject/prepare) |
| `shop-anywhere` | Requests, shopping lists, sessions, item outcomes, substitutions, receipts, reconciliation |
| `deliveries` | Deliver for Me jobs **and** delivery legs of all other orders |
| `assignments` | Offering and accepting jobs, manual admin assignment, later auto-scoring |
| `payments` | Provider adapters, payment intents, callbacks, polling, refunds (where supported) |
| `ledger` | Double-entry money records: wallets, shopper floats, fees, merchant payables |
| `pricing` | Admin-configurable fees, zones, FX rate (USD↔ZWG), promos later |
| `notifications` | Templated messages, channel adapters, user preferences |
| `support` | Tickets, complaints, refunds workflow, internal notes |
| `reviews` | Ratings for shoppers, drivers, stores |
| `store-requests` | "Request a store" submissions and the admin verify/invite flow |
| `reports` | Admin dashboard metrics and exports |
| `audit` | Append-only log of sensitive actions (refunds, fee changes, manual assignments, role changes) |
| `realtime` | Socket.IO gateway: order rooms, job offers, live shopper/driver location |

---

## 3. Roles & access control

Users can hold **several roles** (`user_roles` table), so one person can be both a shopper and a driver if an admin enables it. Merchant access is **scoped to specific stores** through `store_members`.

| Capability | Customer | Merchant | Shopper | Driver | Support | Admin |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Browse, order, pay, track own orders | ✅ | | | | | |
| Manage own store's products, stock, orders | | ✅ (own store) | | | | ✅ |
| See shopping jobs offered / assigned to them | | | ✅ | | | ✅ |
| Mark items, request substitutions, upload receipts | | | ✅ (own job) | | | ✅ |
| See delivery jobs, update delivery status | | | | ✅ (own job) | | ✅ |
| View any order, contact parties, open tickets | | | | | ✅ | ✅ |
| Issue refunds / credits | | | | | ✅ (within limit) | ✅ |
| Change fees, zones, FX rate | | | | | | ✅ |
| Manage users, roles, store verification | | | | | | ✅ |

Rules:
- Every API route declares its permission. Data queries are always filtered by owner (customer), store (merchant) or assignment (shopper/driver).
- Customer phone numbers are only shown to the assigned shopper or driver while the job is active.
- Staff roles (shopper, driver, support, merchant) are **granted by an admin** after vetting, never self-assigned.

---

## 4. The three shopping services

### 4.1 Shop Online (registered stores)

`DRAFT cart → PLACED (paid) → ACCEPTED / REJECTED by store → PREPARING → READY_FOR_PICKUP → OUT_FOR_DELIVERY → DELIVERED`, with `CANCELLED` and `REFUND_PENDING` as side paths.

- Prices come from the merchant's catalogue. Stock is reserved when the order is placed and released if the store rejects it.
- If the store rejects the order, it is refunded or credited automatically.
- The platform earns a commission (percentage per store, configurable) plus service and delivery fees.

### 4.2 Shop Anywhere (core launch feature)

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> QUOTED: list + store + address entered
  QUOTED --> AWAITING_PAYMENT: customer confirms estimate
  AWAITING_PAYMENT --> FUNDED: deposit paid (verified)
  FUNDED --> ASSIGNING
  ASSIGNING --> ASSIGNED: shopper accepts
  ASSIGNED --> SHOPPING: shopper checks in at store
  SHOPPING --> AWAITING_CUSTOMER: substitution or over-budget
  AWAITING_CUSTOMER --> SHOPPING: approved / rejected / timed out
  SHOPPING --> RECEIPT_REVIEW: receipt uploaded + actual total entered
  RECEIPT_REVIEW --> TOP_UP_REQUIRED: actual > funds held
  TOP_UP_REQUIRED --> RECEIPT_REVIEW: top-up paid
  RECEIPT_REVIEW --> HANDED_TO_DELIVERY: reconciled
  HANDED_TO_DELIVERY --> DELIVERED
  DELIVERED --> SETTLED: change credited / refunded, shopper float closed
  DRAFT --> CANCELLED
  QUOTED --> CANCELLED
  AWAITING_PAYMENT --> CANCELLED
  FUNDED --> CANCELLED: before shopping starts (full credit)
```

**Customer inputs:** store name, location (Google Places search or a pin), shopping list (item, quantity, optional brand/size note, optional photo), substitution preference (default per request, override per item), budget, delivery address and time slot.

**Estimate and deposit (shown before payment, as separate lines):**
- Estimated groceries = the customer's budget, or the sum of item estimates (our price hints when we have them).
- Shopping buffer = estimated groceries × *buffer %* (admin-configurable, e.g. 15%). This covers price differences so we rarely need a top-up.
- Personal shopping fee, delivery fee (by zone), service fee, and a priority fee if chosen. All are configurable.
- **Deposit collected = estimated groceries + buffer + all fees.** The shopper does not start until the deposit is verified as paid.

**During shopping:** the shopper marks each item `FOUND`, `UNAVAILABLE` or `SUBSTITUTION_PROPOSED` (with a photo and price). Substitutions follow the customer's preference:
- **Contact me first:** the customer gets an approval request (in-app plus SMS/WhatsApp later) with a timeout. If they don't respond, the item is treated as "do not replace".
- **Auto-replace with similar:** the substitution is accepted if its price is within X% of the original (configurable). Otherwise the customer is asked.
- **Never replace:** the item is skipped.

**Spending control:** the shopper app shows the running total against the funds available. If adding an item would go over, it requires customer approval, and a top-up payment if it exceeds what is held.

**Receipts and reconciliation:** the shopper uploads one or more receipt photos and enters the actual total. Support reviews it, flagged automatically if the total differs from the sum of item prices by more than a tolerance, or if there's no receipt. Then the system calculates the outcome:
- Actual < groceries held → the **difference goes to the customer's wallet** as credit by default. The customer can request a cash refund, processed through the provider's refund API if it has one, or manually (see 5.3).
- Actual > groceries held → the order is put on hold and a **top-up payment request** is sent. The admin can allow small overruns (configurable cap, e.g. $2) to proceed and be collected with the top-up or written off.

### 4.3 Deliver for Me

`REQUESTED → PRICED → PAID → ASSIGNED → PICKED_UP → DELIVERED` (or `FAILED_ATTEMPT` / `CANCELLED`). Pickup and drop-off are addresses with pins and contact names. The item description includes size category (bag, box, bulky, needs a lorry), which drives the vehicle type and fee. Proof of delivery is a photo plus the recipient's name, with a delivery PIN later.

**All three services share the same delivery-assignment engine.** A delivery job is either standalone (Deliver for Me) or the last leg of a Shop Online or Shop Anywhere order.

### 4.4 Request a Store

Customers submit a store name, location or pin, contact details and an optional photo → `SUBMITTED → UNDER_REVIEW → VERIFIED → INVITED → REGISTERED` or `REJECTED`. Duplicate detection runs by name and distance. **Shop Anywhere never waits on this.** A request can be raised directly from the Shop Anywhere form ("Suggest this store for the platform").

---

## 5. Money & payments

### 5.1 Principles

1. **Money is stored as integers in minor units** (cents) with a currency code. Never floating point.
2. **Each order is in one currency** (USD or ZWG), chosen at checkout. ZWG prices are calculated from USD using an **admin-set exchange rate, saved on the order** at the time of quote, so later rate changes never alter past orders.
3. **Double-entry ledger.** Every money movement (payment received, shopper float issued, receipt spend, change returned, credit, refund, commission, payout) writes balanced entries. Balances are always derived from the ledger, never edited directly. This is what makes reconciliation, audits and the admin money dashboard trustworthy.
4. **We never assume a provider capability.** Each payment adapter declares what it supports. Workflows check those flags and fall back to manual, admin-approved steps.

```ts
interface PaymentProviderCapabilities {
  methods: ("ecocash" | "onemoney" | "innbucks" | "card" | "zimswitch" | "omari")[];
  currencies: ("USD" | "ZWG")[];
  limitsPerTxn: Record<string, { min: number; max: number }>; // minor units
  pushResultCallback: boolean;     // provider notifies us
  terminalStatusOnlyCallback: boolean;
  pollStatus: boolean;             // we can query status
  apiRefund: boolean;              // refunds via API (unverified → false)
  partialRefund: boolean;          // unverified → false
  preAuthorisation: boolean;       // hold then capture (unverified → false)
  partialCapture: boolean;         // unverified → false
}
```

### 5.2 What we've verified so far (from public docs, 14 Dec 2026)

| Provider | Confirmed in docs | Not found / must confirm with provider |
|---|---|---|
| **Pesepay** | EcoCash in USD and ZiG (method codes PZW211 / PZW201). Customer phone number is the only required field. The payment is approved on the customer's phone, with no redirect. EcoCash USD limits are $1–$500 per transaction; larger payments are split automatically, and if a later part fails, the earlier parts are reversed automatically. Result callback fires **once, on terminal status only**, with a `pollUrl` to query. | Refund API; partial refunds; pre-authorisation/capture; settlement timing and fees; card methods available to us; sandbox access process |
| **Paynow** | Status updates are pushed with a poll URL; polling to confirm is recommended; failed callbacks are retried up to 10 times; official SDKs expose status checks. EcoCash and OneMoney express checkout. | Refund API (one third-party developer says there isn't one; unconfirmed); partial payments; pre-auth |

Sources: [Pesepay EcoCash method](https://developers.pesepay.com/payment-methods/ecocash/), [Pesepay result callback](https://developers.pesepay.com/webhooks/result-callback/), [Paynow status update](https://developers.paynow.co.zw/docs/paynow/status_update/). The EcoCash Open API documents a refund endpoint for *direct* EcoCash integrations ([developers.ecocash.co.zw](https://developers.ecocash.co.zw/)), but that doesn't tell us how Pesepay or Paynow handle refunds.

**Implications for the design:**
- No pre-authorisation is assumed, so Shop Anywhere uses an **up-front deposit plus buffer**, not "hold then capture".
- No API refunds are assumed, so the default for overpayments is **wallet credit**. Cash refunds go through a `REFUND_REQUESTED → APPROVED → PAID_OUT (manual EcoCash send, reference recorded) → CONFIRMED` workflow in the support portal. If a provider later confirms API refunds, we switch that adapter's flag and the same workflow calls the API.
- The $500 EcoCash USD limit matters for bulk or business orders. Large orders may need card, bank transfer or split payments.

**Questions to put to the provider before we build the payment step:** sandbox credentials; refund API (full or partial, and timing); pre-auth/capture; settlement schedule and fees per method; which methods and currencies our merchant account can accept; how we verify callback authenticity; whether payouts (paying shoppers/drivers by API) are supported.

### 5.3 Funding the shopper (Shop Anywhere)

The shopper must pay at the till, so **the platform needs a controlled way to put money in the shopper's hands.** Options:

| Option | How it works | Risk | Recommendation |
|---|---|---|---|
| **A. Platform float** | When a job is funded, an admin (later automatically) sends the shopper a float up to the groceries + buffer amount, e.g. EcoCash from the business wallet or a business debit card. Recorded as `FLOAT_ISSUED`. After the receipt, unspent money is returned and recorded as `FLOAT_RETURNED`. | Shopper keeps the change. Mitigated by a per-shopper outstanding-float cap, receipts, vetting and deductions from earnings. | **Recommended for launch** |
| B. Shopper pre-funds | The shopper pays with their own money and is reimbursed after the receipt is approved. | Shoppers need capital, which slows recruitment, but the platform risk is low. | Optional for trusted shoppers |
| C. Prepaid card per shopper | A company card topped up per job. | Depends on bank products in Zimbabwe. | Later |

Controls: per-job float = funds held for groceries; per-shopper cap on total outstanding float; no new job while a float is unreconciled; receipts mandatory; every float movement recorded in the ledger with the provider reference; mismatches create a support ticket automatically.

### 5.4 Ledger accounts (examples)

`customer_wallet:{userId}:{cur}`, `customer_deposits_held:{cur}`, `provider_clearing:{provider}:{cur}`, `shopper_float:{shopperId}:{cur}`, `merchant_payable:{storeId}:{cur}`, `driver_payable:{driverId}:{cur}`, `revenue:service_fee`, `revenue:shopping_fee`, `revenue:delivery_fee`, `revenue:commission`, `refunds_payable:{cur}`, `write_offs`.

Example: a Shop Anywhere deposit of $50 (groceries $40 + buffer $6 + fees $4); the shopper spends $43:
1. Payment verified: provider_clearing +50 → customer_deposits_held +46, revenue (fees) +4 (fees can instead be recognised on delivery).
2. Float issued: shopper_float +46 ← business wallet −46.
3. Receipt approved: groceries cost 43 out of customer_deposits_held; shopper_float −43.
4. Change: shopper returns 3 (shopper_float −3 → business wallet +3); customer_deposits_held 3 → customer_wallet +3 (credit).

---

## 6. Data model

PostgreSQL via Prisma. All money columns are `*_minor BIGINT` plus `currency CHAR(3)`. Every table has `id` (UUID), `created_at`, and `updated_at` where it changes. Status columns are Postgres enums matching the state machines above.

### 6.1 Identity & access
| Table | Key columns |
|---|---|
| `users` | name, phone (unique, E.164), email (unique, optional), password_hash, status (active/suspended), phone_verified_at |
| `roles` | code (`customer`, `merchant`, `shopper`, `driver`, `support`, `admin`) |
| `user_roles` | user_id, role_id, granted_by, granted_at, active |
| `sessions` | user_id, refresh_token_hash, device, expires_at, revoked_at |
| `customer_profiles` | user_id, default_address_id, default_substitution_pref, marketing_opt_in |
| `staff_profiles` | user_id, national_id_verified, vehicle_type, vehicle_reg, home_zone_id, rating_avg, rating_count, max_float_minor, can_shop, can_drive, availability (offline/online/busy), last_location (lat,lng), last_seen_at |
| `addresses` | user_id, label, recipient_name, recipient_phone, line1, suburb, city, landmark, lat, lng, zone_id, instructions |

### 6.2 Stores & catalogue
| Table | Key columns |
|---|---|
| `merchants` | legal_name, trading_name, contact, commission_rate_bp, subscription_plan_id, status |
| `stores` | merchant_id (nullable for unregistered-but-known), name, address, lat, lng, zone_id, hours (JSON), status (pending/active/suspended), is_featured, featured_until |
| `store_members` | store_id, user_id, role (owner/manager/staff) |
| `product_categories` | parent_id, name, slug, sort |
| `products` | store_id, category_id, name, description, brand, size, unit, barcode, images (JSON), active |
| `product_prices` | product_id, currency, price_minor, valid_from |
| `inventory` | product_id, quantity, low_stock_threshold, track_stock (bool), updated_by |

### 6.3 Shop Online
| Table | Key columns |
|---|---|
| `carts` / `cart_items` | customer_id, store_id, currency · product_id, qty, unit_price_minor (snapshot) |
| `orders` | code, type (`SHOP_ONLINE`/`SHOP_ANYWHERE`/`DELIVER_FOR_ME`), customer_id, store_id, status, currency, fx_rate_snapshot, address snapshot (JSON), slot_start, slot_end, priority, subtotal, fees breakdown (JSON), total, payment_status |
| `order_items` | order_id, product_id, name, qty, unit_price_minor, status (ok/unavailable/substituted) |
| `order_events` | order_id, status, actor_id, note, created_at (timeline and audit) |

*Design note:* `orders` is the single customer-facing record for all three services, with a `type`, so tracking, history, support and reporting work the same everywhere. Service-specific details live in the tables below.

### 6.4 Shop Anywhere
| Table | Key columns |
|---|---|
| `shopping_requests` | order_id, store_name, store_id (nullable), store_lat, store_lng, store_place_id, budget_minor, buffer_rate_bp, substitution_pref, notes |
| `shopping_lists` / `shopping_list_items` | owner_id, name (saved lists) · list_id, name, qty, unit, brand_pref, note, est_price_minor, sort |
| `shopping_request_items` | request_id, name, qty, preferences, est_price_minor, status (`PENDING`/`FOUND`/`UNAVAILABLE`/`SUB_PROPOSED`/`SUB_APPROVED`/`SUB_REJECTED`), actual_price_minor, actual_qty, photo_url |
| `shopper_assignments` | request_id, shopper_id, offered_at, response (`ACCEPTED`/`DECLINED`/`TIMED_OUT`), assigned_by (system/admin), responded_at |
| `shopping_sessions` | request_id, shopper_id, checked_in_at, checked_in_location, completed_at, running_total_minor |
| `substitution_requests` | item_id, proposed_name, proposed_price_minor, photo_url, reason, status, expires_at |
| `customer_approvals` | subject_type (`SUBSTITUTION`/`OVER_BUDGET`/`TOP_UP`), subject_id, customer_id, decision, decided_at, channel |
| `shopping_expenses` | session_id, description, amount_minor, category (groceries/parking/other) |
| `purchase_receipts` | session_id, image_urls (JSON), total_minor, store_name_on_receipt, reviewed_by, review_status, review_note |
| `shopping_fund_transactions` | request_id, shopper_id, type (`FLOAT_ISSUED`/`FLOAT_RETURNED`/`SPEND`/`TOP_UP`/`REIMBURSE`), amount_minor, provider_ref, ledger_txn_id |

### 6.5 Delivery
| Table | Key columns |
|---|---|
| `delivery_jobs` | order_id, kind (`LAST_LEG`/`STANDALONE`), pickup (JSON + lat/lng), dropoff (JSON + lat/lng), package_desc, size_class, vehicle_type, slot, status, proof_photo_url, recipient_name_confirmed |
| `delivery_assignments` | job_id, driver_id, offered_at, response, assigned_by, responded_at |
| `driver_locations` | driver_id, job_id, lat, lng, recorded_at (short retention) |

### 6.6 Money
| Table | Key columns |
|---|---|
| `payments` | order_id, provider, method, currency, amount_minor, status, provider_ref, poll_url, raw_last_status (JSON), purpose (`DEPOSIT`/`TOP_UP`/`FULL`), initiated_by |
| `payment_events` | payment_id, source (`CALLBACK`/`POLL`/`ADMIN`), payload (JSON), received_at |
| `refunds` | payment_id, order_id, amount_minor, reason, method (`API`/`MANUAL`/`WALLET_CREDIT`), status, approved_by, provider_ref |
| `ledger_accounts` | code, owner_type, owner_id, currency |
| `ledger_transactions` | type, order_id, memo, created_by |
| `ledger_entries` | transaction_id, account_id, direction (debit/credit), amount_minor (sum of debits = sum of credits) |
| `payouts` | payee_type (shopper/driver/merchant), payee_id, amount_minor, period, status, provider_ref |
| `fx_rates` | base `USD`, quote `ZWG`, rate (decimal), effective_from, set_by |

### 6.7 Configuration, engagement & operations
| Table | Key columns |
|---|---|
| `zones` | name, city, polygon (GeoJSON) or suburb list, active |
| `fee_rules` | fee_type (`SERVICE`/`SHOPPING`/`DELIVERY`/`PRIORITY`/`COMMISSION`/`BUFFER`/`MIN_ORDER`), service (`ONLINE`/`ANYWHERE`/`DELIVER`/`ALL`), zone_id, vehicle_type, calc (`FLAT`/`PERCENT`/`PERCENT_MIN`), value, min, max, currency, active_from/to, set_by |
| `subscription_plans` / `merchant_subscriptions` | plan features, price · merchant, period, status |
| `store_requests` | requested_by, name, address, lat, lng, place_id, contact, photo_url, status, reviewed_by, notes |
| `reviews` | order_id, author_id, subject_type (shopper/driver/store), subject_id, rating 1–5, comment, visible |
| `support_tickets` / `ticket_messages` | order_id, opened_by, category, priority, status, assignee_id · author, body, internal (bool) |
| `notifications` | user_id, channel, template, payload, status, sent_at, read_at |
| `notification_preferences` | user_id, channel, enabled |
| `audit_logs` | actor_id, action, entity_type, entity_id, before (JSON), after (JSON), ip |

### 6.8 Ready for future features (no tables built yet)
Recurring orders (`order_schedules`), family accounts (`households`, `household_members`), diaspora payers (an `orders.payer_id` separate from `customer_id`, and multi-currency card payments), loyalty (`loyalty_ledger`), promotions (`promotions`, `promotion_redemptions`), price comparison (`product_price_observations` collected from receipts), and AI features that use the existing shopping-list and receipt data. The schema leaves room for these: payer is separate from recipient, money goes through the ledger, and fees are rules rather than code.

---

## 7. Notifications plan

| Event | Customer | Shopper/driver | Merchant | Admin/support |
|---|---|---|---|---|
| Order placed / paid | ✅ | | ✅ (Shop Online) | dashboard |
| Job offered | | ✅ (push in app + SMS fallback) | | |
| Substitution / over-budget approval | ✅ (urgent) | result | | |
| Top-up required | ✅ (urgent) | | | ✅ |
| Out for delivery / delivered | ✅ | | ✅ | |
| Receipt mismatch / unreconciled float | | | | ✅ |

Channels arrive in stages: **in-app + email** (Phase 1), **SMS** via a local gateway (Phase 1, if budget allows), and **WhatsApp Business** (Phase 3; needs Meta business verification and approved message templates, which can take weeks, so start the application early).

---

## 8. Roadmap

Delivery order is driven by one fact: **Shop Anywhere and Deliver for Me need no merchants to sign up.** So the business can launch with your transport partner and a few vetted shoppers while store partnerships are negotiated.

| Phase | Scope | Done when |
|---|---|---|
| **0. Foundations** | Move repo out of OneDrive, git + GitHub, pnpm monorepo, Docker Compose (Postgres, Redis, Mailpit), NestJS + Prisma core schema (identity, addresses, zones, fee rules, FX, audit), auth + RBAC, admin fee/zone settings, seed data, CI (lint, typecheck, tests) | Every role can log in and sees only its own area; fees are editable in admin |
| **1. Launch MVP** | Shop Anywhere end to end (list → estimate → deposit → manual/auto offer → shopper PWA with item states, substitutions, approvals, receipts → reconciliation → delivery → settlement), Deliver for Me, delivery engine, **manual admin assignment**, ledger + wallet credit, Manual payment adapter, then **Pesepay adapter once sandbox keys and answers are in hand**, live tracking (Socket.IO), in-app + email notifications, saved addresses, order history, basic support tickets, admin dashboard (orders, money held, floats outstanding, refunds, shopper and driver performance) | A real customer can order from any shop, approve a swap, pay, receive groceries and get their change as credit, with every cent traceable in the ledger |
| **2. Shop Online** | Merchant onboarding & portal (products, prices, stock, accept/reject/prepare, sales history), store discovery, search & filters, carts, checkout, commissions, merchant payables, Request a Store with admin verify/invite | A registered store can take and fulfil orders through its own dashboard |
| **3. Growth** | Ratings & reviews, saved shopping lists, reorder, priority delivery, featured listings, merchant subscriptions, business/bulk orders, reports & exports, SMS + WhatsApp notifications, auto-assignment scoring (distance, availability, workload, rating) | Most jobs assign themselves; repeat ordering takes two taps |
| **4. Future** | Recurring orders, family accounts, diaspora shopping, loyalty, promotions, price comparison, route optimisation, AI assistant, voice lists, photo-to-list | Prioritised by real customer demand |

### 8.1 Quality bar for every phase
- Unit tests for pricing, ledger and state machines (the parts where bugs cost money); API e2e tests for each workflow.
- Every money-changing endpoint is **idempotent** (idempotency keys), so a double tap or a provider retry never charges twice.
- Callbacks from providers are verified (signature or hash where available, plus confirmation by polling) before any status changes.
- Personal data: encrypted connections, least-privilege access, and receipts and ID photos in private storage with signed URLs. Follow Zimbabwe's Cyber and Data Protection Act; get legal advice before launch.

---

## 9. Risks & open questions

| # | Question / risk | Owner | Needed by |
|---|---|---|---|
| 1 | Payment provider merchant account, sandbox keys, and written answers to the questions in 5.2 | Business | Phase 1 (payments step) |
| 2 | Shopper funding model: platform float (recommended), pre-funding, or both | Business | Phase 1 design |
| 3 | Shopper & driver pay model (per job, per km, % of fee) and how they're paid out | Business + transport partner | Phase 1 |
| 4 | Agreement with the transport partner: vehicles, availability windows, insurance, fee split | Business | Before launch |
| 5 | Vetting process for shoppers/drivers (ID, police clearance, references) | Business | Before launch |
| 6 | ZWG support from day one, or USD-only at launch with ZWG enabled later | Business | Phase 0 |
| 7 | Google Maps billing account (needed for Places and maps) | Business | Phase 1 |
| 8 | Hosting choice and budget (managed Postgres, Redis, container host; ideally a region near Southern Africa) | Tech | Before launch |
| 9 | Terms of service, privacy policy, refund policy, liability for damaged or wrong items | Business + legal | Before launch |
| 10 | Brand: confirm "Groceryy" name and register the domain | Business | Phase 1 |
