import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { randomInt } from "node:crypto";
import {
  autoAcceptSub,
  formatMoney,
  hasAnyRole,
  receiptLooksWrong,
  reconcile,
  splitCommission,
  type CreateOrderInput,
  type OrderStatus,
  type SubstitutionPref,
} from "@groceryy/shared";
import type { z } from "zod";
import type { createOrderSchema, itemUpdateSchema, rateOrderSchema, receiptSchema, submitPaymentSchema, assignSchema } from "@groceryy/shared";
import { PrismaService } from "../prisma/prisma.service";
import { PricingService } from "../pricing/pricing.service";
import { AuditService } from "../audit/audit.service";
import { LedgerService, acct } from "../ledger/ledger.service";
import { activeProvider } from "../payments/providers";
import { NotificationsService } from "../notifications/notifications.service";
import type { AuthUser } from "../common/request";
import type { Prisma } from "../generated/prisma/client";

type Tx = Prisma.TransactionClient;
type CreateInput = z.output<typeof createOrderSchema>;

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L: easy to read out on the phone
const newCode = () => "GR-" + Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");

export const orderInclude = {
  items: { orderBy: { sort: "asc" } },
  events: { orderBy: { createdAt: "asc" } },
  payments: { orderBy: { createdAt: "asc" } },
  photos: { orderBy: { createdAt: "asc" }, select: { id: true, kind: true, itemId: true, createdAt: true } },
  customer: { select: { id: true, name: true, phone: true } },
  shopper: { select: { id: true, name: true, phone: true } },
  driver: { select: { id: true, name: true, phone: true } },
  store: { select: { id: true, name: true, slug: true, phone: true, commissionBp: true } },
  ratings: { select: { target: true, stars: true, comment: true } },
} satisfies Prisma.OrderInclude;

export type FullOrder = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

@Injectable()
export class OrdersService {
  readonly provider = activeProvider();

  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly notes: NotificationsService,
  ) {}

  // ------------------------------------------------------------------ helpers

  private async event(tx: Tx, orderId: string, type: string, message: string, actorId?: string | null) {
    await tx.orderEvent.create({ data: { orderId, type, message, actorId: actorId ?? null } });
    await this.notes.forOrderEvent(tx, orderId, type, message, actorId);
  }

  /** Move an order between states only if it is still in an expected state (safe against double taps and races). */
  private async transition(tx: Tx, orderId: string, from: OrderStatus[], to: OrderStatus, data: Prisma.OrderUncheckedUpdateManyInput = {}) {
    const r = await tx.order.updateMany({ where: { id: orderId, status: { in: from } }, data: { ...data, status: to } });
    if (r.count !== 1) throw new ConflictException("This order has changed. Refresh and try again.");
  }

  async load(id: string): Promise<FullOrder> {
    const o = await this.prisma.order.findUnique({ where: { id }, include: orderInclude });
    if (!o) throw new NotFoundException("Order not found");
    return o;
  }

  /** Who may see an order: its customer, its assigned shopper/driver, support and admin. */
  async loadFor(user: AuthUser, id: string): Promise<FullOrder> {
    const o = await this.load(id).catch(() => null);
    const allowed =
      o &&
      (o.customerId === user.id ||
        o.shopperId === user.id ||
        o.driverId === user.id ||
        hasAnyRole(user.roles, ["admin", "support"]));
    if (!o || !allowed) throw new NotFoundException("Order not found");
    return o;
  }

  // ------------------------------------------------------------------ customer

  /** Shop Online: price the cart from the store's catalogue (never trust prices from the browser). */
  private async priceCart(input: Extract<CreateInput, { service: "ONLINE" }>) {
    const store = await this.prisma.store.findFirst({ where: { id: input.storeId, status: "ACTIVE" } });
    if (!store) throw new BadRequestException("That store isn't taking orders right now.");
    const ids = [...new Set(input.items.map((i) => i.productId))];
    if (ids.length !== input.items.length) throw new BadRequestException("Each product should appear once in your cart.");
    const products = await this.prisma.product.findMany({ where: { id: { in: ids }, storeId: store.id, active: true } });
    if (products.length !== ids.length) throw new BadRequestException("Some items in your cart are no longer available. Refresh the store page.");
    const byId = new Map(products.map((p) => [p.id, p]));
    const lines = input.items.map((i, sort) => {
      const p = byId.get(i.productId)!;
      return { sort, productId: p.id, qty: i.qty, name: [p.brand, p.name, p.size].filter(Boolean).join(" "), quantity: String(i.qty), estPriceMinor: p.priceMinor * i.qty, stockQty: p.stockQty };
    });
    return { store, lines, goodsMinor: lines.reduce((s, l) => s + l.estPriceMinor, 0) };
  }

  /** Put reserved stock back (store rejected, order cancelled, item marked unavailable). */
  private async releaseStock(tx: Tx, items: { productId: string | null; qty: number | null; status?: string }[]) {
    for (const it of items) {
      if (!it.productId || !it.qty || it.status === "UNAVAILABLE") continue;
      await tx.product.updateMany({ where: { id: it.productId, stockQty: { not: null } }, data: { stockQty: { increment: it.qty } } });
    }
  }

  async create(user: AuthUser, input: CreateInput) {
    const address = await this.prisma.address.findFirst({ where: { id: input.addressId, userId: user.id }, include: { zone: { include: { cityRef: true } } } });
    if (!address) throw new BadRequestException("Choose one of your saved addresses");
    if (!address.zoneId || !address.zone?.active || !address.zone.cityRef.active)
      throw new BadRequestException(`We don't deliver to ${address.suburb}, ${address.city} yet.`);

    const cart = input.service === "ONLINE" ? await this.priceCart(input) : null;
    if (cart && cart.store.city !== address.zone.city)
      throw new BadRequestException(`${cart.store.name} delivers in ${cart.store.city} only. Choose an address in ${cart.store.city}.`);
    const goodsMinor = input.service === "ANYWHERE" ? input.budgetMinor : cart ? cart.goodsMinor : 0;
    const q = await this.pricing.quote({ service: input.service, zoneId: address.zoneId, currency: "USD", goodsMinor, priority: input.priority });
    if (q.belowMinimum) throw new BadRequestException(`The minimum ${cart ? "order" : "budget"} is ${formatMoney(q.minimumOrderMinor, "USD")}.`);

    const dropoff = {
      label: address.label,
      recipientName: address.recipientName,
      recipientPhone: address.recipientPhone,
      line1: address.line1,
      suburb: address.suburb,
      city: address.city,
      landmark: address.landmark,
      instructions: address.instructions,
      zoneName: address.zone.name,
    };

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          // Reserve tracked stock now; released if the order is cancelled or the store rejects it.
          for (const l of cart?.lines ?? []) {
            if (l.stockQty === null) continue;
            const r = await tx.product.updateMany({ where: { id: l.productId, stockQty: { gte: l.qty } }, data: { stockQty: { decrement: l.qty } } });
            if (r.count !== 1) throw new ConflictException(`Only ${l.stockQty} of ${l.name} left. Reduce the quantity and try again.`);
          }
          const order = await tx.order.create({
            data: {
              code: newCode(),
              service: input.service,
              customerId: user.id,
              currency: "USD",
              zoneId: address.zoneId,
              storeId: cart?.store.id,
              dropoff,
              pickupName: input.service === "ANYWHERE" ? input.storeName : input.service === "ONLINE" ? cart!.store.name : input.pickupName,
              pickupAddress:
                input.service === "ANYWHERE" ? input.storeArea : input.service === "ONLINE" ? `${cart!.store.address}, ${cart!.store.suburb}` : input.pickupAddress,
              pickupContact: input.service === "DELIVER" ? input.pickupContact : null,
              packageDesc: input.service === "DELIVER" ? input.packageDesc : null,
              substitutionPref: input.service === "ANYWHERE" ? input.substitutionPref : "NEVER",
              notes: input.notes,
              priority: input.priority,
              goodsMinor: q.goodsMinor,
              bufferMinor: q.bufferMinor,
              feesMinor: q.feesTotalMinor,
              totalMinor: q.totalMinor,
              feeLines: q.fees,
              items:
                input.service === "ANYWHERE"
                  ? { create: input.items.map((it, i) => ({ sort: i, name: it.name, quantity: it.quantity, note: it.note, estPriceMinor: it.estPriceMinor })) }
                  : cart
                    ? { create: cart.lines.map(({ stockQty: _s, ...l }) => l) }
                    : undefined,
            },
          });
          await this.event(tx, order.id, "CREATED", "Order placed. Waiting for payment.", user.id);
          return order;
        });
      } catch (e) {
        if ((e as { code?: string }).code === "P2002" && attempt < 4) continue; // order code collision: try another
        throw e;
      }
    }
    throw new Error("unreachable");
  }

  listForCustomer(userId: string) {
    return this.prisma.order.findMany({
      where: { customerId: userId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, code: true, service: true, status: true, pickupName: true, totalMinor: true, currency: true, createdAt: true },
    });
  }

  /** What the customer still owes right now, and for what. Payments can arrive in parts (credit + EcoCash). */
  async due(tx: Tx | PrismaService, order: { id: string; status: string; totalMinor: number; topUpMinor: number | null }) {
    const purpose = order.status === "AWAITING_PAYMENT" ? ("DEPOSIT" as const) : order.status === "TOP_UP_REQUIRED" ? ("TOP_UP" as const) : null;
    if (!purpose) return null;
    const required = purpose === "DEPOSIT" ? order.totalMinor : order.topUpMinor ?? 0;
    const paid = await tx.payment.aggregate({ where: { orderId: order.id, purpose, status: "CONFIRMED" }, _sum: { amountMinor: true } });
    return { purpose, requiredMinor: required, paidMinor: paid._sum.amountMinor ?? 0, remainingMinor: Math.max(0, required - (paid._sum.amountMinor ?? 0)) };
  }

  /** Customer says they've paid (manual provider) — or, with an online provider later, starts the payment. */
  async submitPayment(user: AuthUser, orderId: string, input: z.output<typeof submitPaymentSchema>) {
    const order = await this.loadFor(user, orderId);
    if (order.customerId !== user.id) throw new ForbiddenException();
    const due = await this.due(this.prisma, order);
    if (!due || due.remainingMinor === 0) throw new ConflictException("This order doesn't need a payment right now.");
    const { purpose, remainingMinor: amountMinor } = due;

    await this.prisma.$transaction(async (tx) => {
      const pending = await tx.payment.findFirst({ where: { orderId, purpose, status: "PENDING" } });
      const data = { method: input.method, payerPhone: input.payerPhone, customerRef: input.customerRef, amountMinor };
      const payment = pending
        ? await tx.payment.update({ where: { id: pending.id }, data }) // re-submitting just corrects the reference
        : await tx.payment.create({ data: { orderId, purpose, provider: this.provider.code, currency: order.currency, ...data } });
      await tx.paymentEvent.create({ data: { paymentId: payment.id, source: "CUSTOMER", payload: data } });
      if (!pending) await this.event(tx, orderId, "PAYMENT_SUBMITTED", `Payment of ${formatMoney(amountMinor, order.currency)} submitted (ref ${input.customerRef}). We're checking it.`, user.id);
    });
    return this.load(orderId);
  }

  /** Use Groceryy credit (wallet) for as much of the amount due as it covers. */
  async payWithCredit(user: AuthUser, orderId: string) {
    const order = await this.loadFor(user, orderId);
    if (order.customerId !== user.id) throw new ForbiddenException();
    await this.prisma.$transaction(async (tx) => {
      // Serialise wallet spending per customer so two taps can't spend the same credit twice.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"wallet:" + user.id}))`;
      const fresh = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
      const due = await this.due(tx, fresh);
      if (!due || due.remainingMinor === 0) throw new ConflictException("This order doesn't need a payment right now.");
      const balance = -(await this.ledger.balance(acct.wallet(user.id, fresh.currency), tx));
      const use = Math.min(balance, due.remainingMinor);
      if (use <= 0) throw new BadRequestException("You don't have any Groceryy credit.");
      const payment = await tx.payment.create({
        data: { orderId, purpose: due.purpose, provider: "wallet", method: "credit", currency: fresh.currency, amountMinor: use, status: "CONFIRMED", confirmedAt: new Date(), providerRef: "wallet" },
      });
      await tx.paymentEvent.create({ data: { paymentId: payment.id, source: "CUSTOMER", payload: { action: "credit", amountMinor: use } } });
      // A manual payment already submitted now only needs to cover what's left.
      await tx.payment.updateMany({ where: { orderId, purpose: due.purpose, status: "PENDING" }, data: { amountMinor: due.remainingMinor - use } });
      await tx.payment.updateMany({ where: { orderId, purpose: due.purpose, status: "PENDING", amountMinor: 0 }, data: { status: "CANCELLED" } });
      await this.event(tx, orderId, "CREDIT_USED", `${formatMoney(use, fresh.currency)} of your Groceryy credit used.`, user.id);
      await this.applyPayment(tx, fresh, payment, user.id);
    });
    return this.load(orderId);
  }

  /**
   * Record a confirmed payment in the ledger and move the order on once the amount due is fully paid.
   * Money first lands in "deposits held"; fees are recognised as revenue only when the deposit is complete.
   */
  private async applyPayment(
    tx: Tx,
    o: { id: string; code: string; service: string; status: string; currency: "USD" | "ZWG"; customerId: string; totalMinor: number; topUpMinor: number | null; feesMinor: number },
    payment: { id: string; purpose: "DEPOSIT" | "TOP_UP"; provider: string; amountMinor: number },
    actorId: string,
  ) {
    const source = payment.provider === "wallet" ? acct.wallet(o.customerId, o.currency) : acct.cash(o.currency);
    await this.ledger.post(tx, {
      type: "PAYMENT", orderId: o.id, memo: `${payment.purpose === "DEPOSIT" ? "Deposit" : "Top-up"} for ${o.code} (${payment.provider})`,
      createdBy: actorId, idemKey: `payment:${payment.id}`, currency: o.currency,
      lines: [
        { account: source, amountMinor: payment.amountMinor },
        { account: acct.held(o.currency), amountMinor: -payment.amountMinor },
      ],
    });
    const due = await this.due(tx, o);
    if (!due || due.remainingMinor > 0) {
      if (due) await this.event(tx, o.id, "PART_PAID", `${formatMoney(due.paidMinor, o.currency)} received. ${formatMoney(due.remainingMinor, o.currency)} still to pay.`, actorId);
      return;
    }
    if (payment.purpose === "DEPOSIT") {
      await this.ledger.post(tx, {
        type: "FEES", orderId: o.id, memo: `Fees for ${o.code}`, createdBy: actorId, idemKey: `fees:${o.id}`, currency: o.currency,
        lines: [
          { account: acct.held(o.currency), amountMinor: o.feesMinor },
          { account: acct.fees(o.currency), amountMinor: -o.feesMinor },
        ],
      });
      const next: OrderStatus = o.service === "DELIVER" ? "AWAITING_PICKUP" : o.service === "ONLINE" ? "STORE_REVIEW" : "FUNDED";
      await this.transition(tx, o.id, ["AWAITING_PAYMENT"], next);
      const msg = { DELIVER: "Payment confirmed. We're arranging a driver.", ONLINE: "Payment confirmed. Waiting for the store to accept your order.", ANYWHERE: "Payment confirmed. We're assigning your personal shopper." };
      await this.event(tx, o.id, "PAID", msg[o.service as keyof typeof msg], actorId);
    } else {
      await this.transition(tx, o.id, ["TOP_UP_REQUIRED"], "AWAITING_PICKUP");
      await this.event(tx, o.id, "TOP_UP_PAID", "Top-up received. Your groceries are ready to be delivered.", actorId);
    }
  }

  async decideSubstitution(user: AuthUser, orderId: string, itemId: string, approve: boolean) {
    const order = await this.loadFor(user, orderId);
    if (order.customerId !== user.id) throw new ForbiddenException();
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.orderItem.updateMany({
        where: { id: itemId, orderId, status: "SUB_PROPOSED", order: { status: "SHOPPING" } },
        data: approve ? { status: "SUB_APPROVED", decidedAt: new Date() } : { status: "SUB_REJECTED", decidedAt: new Date(), actualPriceMinor: null },
      });
      if (r.count !== 1) throw new ConflictException("That swap has already been decided.");
      if (approve) {
        const it = await tx.orderItem.findUniqueOrThrow({ where: { id: itemId } });
        await tx.orderItem.update({ where: { id: itemId }, data: { actualPriceMinor: it.subPriceMinor } });
      }
      const item = await tx.orderItem.findUniqueOrThrow({ where: { id: itemId } });
      await this.event(tx, orderId, approve ? "SUB_APPROVED" : "SUB_REJECTED", `${approve ? "Accepted" : "Declined"} swap: ${item.name} → ${item.subName}.`, user.id);
    });
    return this.load(orderId);
  }

  async cancel(user: AuthUser, orderId: string, reason: string) {
    const order = await this.loadFor(user, orderId);
    const staff = hasAnyRole(user.roles, ["admin"]);
    if (order.customerId !== user.id && !staff) throw new ForbiddenException();
    await this.prisma.$transaction(async (tx) => {
      if (order.status === "AWAITING_PAYMENT") {
        // Part-paid (e.g. some credit used): give back what was received.
        const paid = (await this.due(tx, order))?.paidMinor ?? 0;
        await this.transition(tx, orderId, ["AWAITING_PAYMENT"], "CANCELLED", { cancelReason: reason, creditedMinor: paid || null });
        await tx.payment.updateMany({ where: { orderId, status: "PENDING" }, data: { status: "CANCELLED" } });
        await this.releaseStock(tx, order.items);
        if (paid > 0) {
          await this.ledger.post(tx, {
            type: "CANCEL_CREDIT", orderId, memo: `Cancelled ${order.code}: part payment back to wallet`, createdBy: user.id,
            idemKey: `cancel:${orderId}`, currency: order.currency,
            lines: [
              { account: acct.held(order.currency), amountMinor: paid },
              { account: acct.wallet(order.customerId, order.currency), amountMinor: -paid },
            ],
          });
        }
        await this.event(tx, orderId, "CANCELLED", paid > 0 ? `Order cancelled. ${formatMoney(paid, order.currency)} returned to your Groceryy credit.` : "Order cancelled.", user.id);
        return;
      }
      if (order.status === "FUNDED" || (order.service === "DELIVER" && order.status === "AWAITING_PICKUP") || order.status === "STORE_REVIEW") {
        // Paid but nobody has spent anything yet: the full amount goes to the customer's wallet.
        await this.transition(tx, orderId, ["FUNDED", "AWAITING_PICKUP", "STORE_REVIEW"], "CANCELLED", { cancelReason: reason, creditedMinor: order.totalMinor });
        await this.releaseStock(tx, order.items);
        await this.ledger.post(tx, {
          type: "CANCEL_CREDIT", orderId, memo: `Cancelled ${order.code}: full refund to wallet`, createdBy: user.id,
          idemKey: `cancel:${orderId}`, currency: order.currency,
          lines: [
            { account: acct.held(order.currency), amountMinor: order.goodsMinor + order.bufferMinor },
            { account: acct.fees(order.currency), amountMinor: order.feesMinor },
            { account: acct.wallet(order.customerId, order.currency), amountMinor: -order.totalMinor },
          ],
        });
        await this.event(tx, orderId, "CANCELLED", `Order cancelled. ${formatMoney(order.totalMinor, order.currency)} added to your Groceryy credit.`, user.id);
        return;
      }
      throw new ConflictException("This order can't be cancelled any more. Contact support.");
    });
    return this.load(orderId);
  }

  /** After delivery the customer rates whoever served them, once each. Staff averages are kept on their profile. */
  async rate(user: AuthUser, orderId: string, input: z.output<typeof rateOrderSchema>) {
    const o = await this.loadFor(user, orderId);
    if (o.customerId !== user.id) throw new ForbiddenException();
    if (o.status !== "DELIVERED") throw new ConflictException("You can rate an order once it's delivered.");
    if (o.deliveredAt && Date.now() - o.deliveredAt.getTime() > 14 * 86_400_000) throw new ConflictException("Ratings close 14 days after delivery.");
    const targetId = { STORE: o.storeId, SHOPPER: o.shopperId, DRIVER: o.driverId };
    for (const r of input.ratings) if (!targetId[r.target]) throw new BadRequestException(`This order had no ${r.target.toLowerCase()} to rate.`);
    await this.prisma.$transaction(async (tx) => {
      for (const r of input.ratings) {
        const exists = await tx.rating.findUnique({ where: { orderId_target: { orderId, target: r.target } } });
        if (exists) throw new ConflictException("You've already rated this order.");
        await tx.rating.create({ data: { orderId, customerId: user.id, target: r.target, targetId: targetId[r.target]!, stars: r.stars, comment: r.comment } });
        if (r.target !== "STORE") {
          const agg = await tx.rating.aggregate({ where: { target: r.target, targetId: targetId[r.target]! }, _avg: { stars: true }, _count: true });
          await tx.staffProfile.updateMany({ where: { userId: targetId[r.target]! }, data: { ratingAvg: agg._avg.stars ?? null, ratingCount: agg._count } });
        }
      }
    });
    return this.load(orderId);
  }

  // ------------------------------------------------------------------ admin

  async confirmPayment(admin: AuthUser, paymentId: string, providerRef: string, ip?: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { order: true } });
    if (!payment) throw new NotFoundException();
    const o = payment.order;
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.payment.updateMany({
        where: { id: paymentId, status: "PENDING" },
        data: { status: "CONFIRMED", providerRef, confirmedBy: admin.id, confirmedAt: new Date() },
      });
      if (r.count !== 1) throw new ConflictException("This payment was already handled.");
      await tx.paymentEvent.create({ data: { paymentId, source: "ADMIN", payload: { action: "confirm", providerRef } } });
      await this.applyPayment(tx, o, payment, admin.id);
      await this.audit.log({ actorId: admin.id, action: "payment.confirm", entityType: "payment", entityId: paymentId, after: { providerRef, amountMinor: payment.amountMinor, order: o.code }, ip }, tx);
    });
    return this.load(o.id);
  }

  async rejectPayment(admin: AuthUser, paymentId: string, reason: string, ip?: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw new NotFoundException();
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.payment.updateMany({ where: { id: paymentId, status: "PENDING" }, data: { status: "FAILED" } });
      if (r.count !== 1) throw new ConflictException("This payment was already handled.");
      await tx.paymentEvent.create({ data: { paymentId, source: "ADMIN", payload: { action: "reject", reason } } });
      await this.event(tx, payment.orderId, "PAYMENT_FAILED", `We couldn't find that payment: ${reason}. Please check the reference and try again.`, admin.id);
      await this.audit.log({ actorId: admin.id, action: "payment.reject", entityType: "payment", entityId: paymentId, after: { reason }, ip }, tx);
    });
    return this.load(payment.orderId);
  }

  /** Outstanding float a shopper is carrying (issued and not yet returned). */
  async outstandingFloat(shopperId: string) {
    const r = await this.prisma.order.aggregate({ where: { shopperId, floatMinor: { not: null }, floatReturnedAt: null }, _sum: { floatMinor: true } });
    return r._sum.floatMinor ?? 0;
  }

  async assign(admin: AuthUser, orderId: string, input: z.output<typeof assignSchema>, ip?: string) {
    const order = await this.load(orderId);
    await this.prisma.$transaction(async (tx) => {
      if (input.shopperId) {
        if (order.service !== "ANYWHERE") throw new BadRequestException("Only Shop Anywhere orders need a shopper.");
        if (order.status !== "FUNDED") throw new ConflictException("A shopper can be assigned once the order is paid and before shopping starts.");
        const s = await this.staff(input.shopperId, "shopper");
        if (!s.staffProfile?.canShop) throw new BadRequestException(`${s.name} isn't enabled for shopping.`);
        if (!input.floatRef) throw new BadRequestException("Record how the shopping money was sent to the shopper (e.g. EcoCash reference).");
        const floatMinor = order.goodsMinor + order.bufferMinor;
        const outstanding = await this.outstandingFloat(s.id);
        const cap = s.staffProfile.maxFloatMinor;
        if (outstanding + floatMinor > cap) {
          throw new BadRequestException(
            `${s.name} would be holding ${formatMoney(outstanding + floatMinor, order.currency)} of company money; their limit is ${formatMoney(cap, order.currency)}. Raise the limit or choose someone else.`,
          );
        }
        await this.transition(tx, orderId, ["FUNDED"], "SHOPPER_ASSIGNED", { shopperId: s.id, floatMinor, floatRef: input.floatRef });
        await this.ledger.post(tx, {
          type: "FLOAT_ISSUED", orderId, memo: `Float to ${s.name} for ${order.code} (ref ${input.floatRef})`, createdBy: admin.id,
          idemKey: `float:${orderId}`, currency: order.currency,
          lines: [
            { account: acct.float(s.id, order.currency), amountMinor: floatMinor },
            { account: acct.cash(order.currency), amountMinor: -floatMinor },
          ],
        });
        await this.event(tx, orderId, "SHOPPER_ASSIGNED", `${s.name.split(" ")[0]} is your personal shopper.`, admin.id);
      }
      if (input.driverId !== undefined && input.driverId !== null) {
        if (["AWAITING_PAYMENT", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"].includes(order.status)) {
          throw new ConflictException("A driver can be assigned after payment and before pickup.");
        }
        const d = await this.staff(input.driverId, "driver");
        if (!d.staffProfile?.canDrive) throw new BadRequestException(`${d.name} isn't enabled for deliveries.`);
        await tx.order.update({ where: { id: orderId }, data: { driverId: d.id } });
        await this.event(tx, orderId, "DRIVER_ASSIGNED", `${d.name.split(" ")[0]} will deliver your order.`, admin.id);
      }
      await this.audit.log({ actorId: admin.id, action: "order.assign", entityType: "order", entityId: orderId, after: { ...input, order: order.code }, ip }, tx);
    });
    return this.load(orderId);
  }

  private async staff(userId: string, role: "shopper" | "driver") {
    const u = await this.prisma.user.findFirst({
      where: { id: userId, status: "ACTIVE", roles: { some: { active: true, role: { code: role } } } },
      include: { staffProfile: true },
    });
    if (!u) throw new BadRequestException(`That person isn't an active ${role}.`);
    return u;
  }

  /** Shopper brings back unspent float (or is reimbursed if they spent more). Closes their float for this order. */
  async floatReturned(admin: AuthUser, orderId: string, ref: string, ip?: string) {
    const o = await this.load(orderId);
    if (!o.shopperId || o.floatMinor === null) throw new BadRequestException("No float was issued for this order.");
    if (o.actualGoodsMinor === null) throw new ConflictException("Wait for the shopper's receipt first.");
    if (o.floatReturnedAt) throw new ConflictException("The float for this order is already closed.");
    const returned = o.floatMinor - o.actualGoodsMinor; // negative = we owe the shopper
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.order.updateMany({ where: { id: orderId, floatReturnedAt: null }, data: { floatReturnedAt: new Date() } });
      if (r.count !== 1) throw new ConflictException("The float for this order is already closed.");
      await this.ledger.post(tx, {
        type: "FLOAT_RETURNED", orderId,
        memo: returned >= 0 ? `Unspent float returned for ${o.code} (ref ${ref})` : `Shopper reimbursed for ${o.code} (ref ${ref})`,
        createdBy: admin.id, idemKey: `float-return:${orderId}`, currency: o.currency,
        lines: [
          { account: acct.cash(o.currency), amountMinor: returned },
          { account: acct.float(o.shopperId!, o.currency), amountMinor: -returned },
        ],
      });
      await this.audit.log({ actorId: admin.id, action: "float.close", entityType: "order", entityId: orderId, after: { returnedMinor: returned, ref, order: o.code }, ip }, tx);
    });
    return this.load(orderId);
  }

  async listAll(status?: string, city?: string) {
    const zoneIds = city ? (await this.prisma.zone.findMany({ where: { city }, select: { id: true } })).map((z) => z.id) : null;
    return this.prisma.order.findMany({
      where: { ...(status ? { status: status as OrderStatus } : {}), ...(zoneIds ? { zoneId: { in: zoneIds } } : {}) },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        customer: { select: { name: true, phone: true } },
        shopper: { select: { name: true } },
        driver: { select: { name: true } },
        payments: { where: { status: "PENDING" }, select: { id: true } },
      },
    });
  }

  // ------------------------------------------------------------------ shopper & driver

  jobsFor(userId: string) {
    return this.prisma.order.findMany({
      where: { OR: [{ shopperId: userId }, { driverId: userId }], status: { notIn: ["CANCELLED"] } },
      orderBy: [{ updatedAt: "desc" }],
      take: 50,
      include: { items: { select: { status: true } }, customer: { select: { name: true } } },
    });
  }

  private async asShopper(user: AuthUser, orderId: string) {
    const o = await this.load(orderId);
    if (o.shopperId !== user.id) throw new NotFoundException("Order not found");
    return o;
  }

  private async asDriver(user: AuthUser, orderId: string) {
    const o = await this.load(orderId);
    if (o.driverId !== user.id) throw new NotFoundException("Order not found");
    return o;
  }

  async startShopping(user: AuthUser, orderId: string) {
    await this.asShopper(user, orderId);
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, orderId, ["SHOPPER_ASSIGNED"], "SHOPPING");
      await this.event(tx, orderId, "SHOPPING", "Your shopper is at the shop and has started shopping.", user.id);
    });
    return this.load(orderId);
  }

  async updateItem(user: AuthUser, orderId: string, itemId: string, input: z.output<typeof itemUpdateSchema>) {
    const o = await this.asShopper(user, orderId);
    if (o.status !== "SHOPPING") throw new ConflictException("Start shopping first.");
    const item = o.items.find((i) => i.id === itemId);
    if (!item) throw new NotFoundException("Item not found");
    if (item.status === "SUB_APPROVED" || item.status === "SUB_REJECTED") throw new ConflictException("The customer already decided on this item.");

    await this.prisma.$transaction(async (tx) => {
      if (input.status === "FOUND") {
        await tx.orderItem.update({ where: { id: itemId }, data: { status: "FOUND", actualPriceMinor: input.actualPriceMinor, subName: null, subPriceMinor: null, subNote: null } });
      } else if (input.status === "UNAVAILABLE") {
        await tx.orderItem.update({ where: { id: itemId }, data: { status: "UNAVAILABLE", actualPriceMinor: null } });
        await this.event(tx, orderId, "ITEM_UNAVAILABLE", `${item.name} isn't available.`, user.id);
      } else {
        const pref = o.substitutionPref as SubstitutionPref;
        if (pref === "NEVER") throw new BadRequestException("The customer asked for no replacements. Mark it as not available.");
        const auto = autoAcceptSub(pref, item.estPriceMinor, input.subPriceMinor);
        await tx.orderItem.update({
          where: { id: itemId },
          data: {
            status: auto ? "SUB_APPROVED" : "SUB_PROPOSED",
            subName: input.subName, subPriceMinor: input.subPriceMinor, subNote: input.subNote,
            actualPriceMinor: auto ? input.subPriceMinor : null,
            decidedAt: auto ? new Date() : null,
          },
        });
        await this.event(
          tx, orderId, auto ? "SUB_AUTO" : "SUB_PROPOSED",
          auto
            ? `${item.name} replaced with ${input.subName} (${formatMoney(input.subPriceMinor, o.currency)}), as you allowed.`
            : `Your shopper suggests ${input.subName} (${formatMoney(input.subPriceMinor, o.currency)}) instead of ${item.name}. Please accept or decline.`,
          user.id,
        );
      }
    });
    return this.load(orderId);
  }

  async submitReceipt(user: AuthUser, orderId: string, input: z.output<typeof receiptSchema>) {
    const o = await this.asShopper(user, orderId);
    if (o.status !== "SHOPPING") throw new ConflictException("Start shopping first.");
    const open = o.items.filter((i) => i.status === "PENDING" || i.status === "SUB_PROPOSED");
    if (open.length) throw new ConflictException(`Still waiting on: ${open.map((i) => i.name).join(", ")}.`);

    const itemsMinor = o.items.reduce((s, i) => s + (["FOUND", "SUB_APPROVED"].includes(i.status) ? (i.actualPriceMinor ?? 0) : 0), 0);
    const flagged = receiptLooksWrong(input.actualGoodsMinor, itemsMinor);
    const { topUpMinor } = reconcile(o.goodsMinor + o.bufferMinor, input.actualGoodsMinor);

    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, orderId, ["SHOPPING"], topUpMinor > 0 ? "TOP_UP_REQUIRED" : "AWAITING_PICKUP", {
        actualGoodsMinor: input.actualGoodsMinor, receiptRef: input.receiptRef, receiptFlagged: flagged, topUpMinor: topUpMinor || null,
      });
      await this.ledger.post(tx, {
        type: "RECEIPT", orderId, memo: `Groceries bought for ${o.code}: receipt ${input.receiptRef}`, createdBy: user.id,
        idemKey: `receipt:${orderId}`, currency: o.currency,
        lines: [
          { account: acct.held(o.currency), amountMinor: input.actualGoodsMinor },
          { account: acct.float(user.id, o.currency), amountMinor: -input.actualGoodsMinor },
        ],
      });
      await this.event(
        tx, orderId, "RECEIPT",
        topUpMinor > 0
          ? `Shopping done: groceries cost ${formatMoney(input.actualGoodsMinor, o.currency)}, ${formatMoney(topUpMinor, o.currency)} more than you deposited. Please pay the top-up so we can deliver.`
          : `Shopping done: groceries cost ${formatMoney(input.actualGoodsMinor, o.currency)}. Waiting for the driver.`,
        user.id,
      );
    });
    return this.load(orderId);
  }

  async pickUp(user: AuthUser, orderId: string) {
    const o = await this.asDriver(user, orderId);
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, orderId, ["AWAITING_PICKUP"], "OUT_FOR_DELIVERY");
      if (o.service === "ONLINE" && o.storeId && o.store) {
        // The store has handed the goods over: pay the store (less commission) and credit anything it couldn't supply.
        const actual = o.actualGoodsMinor ?? o.goodsMinor;
        const change = o.goodsMinor - actual;
        const { commissionMinor, storeMinor } = splitCommission(actual, o.store.commissionBp);
        await this.ledger.post(tx, {
          type: "STORE_SETTLE", orderId, memo: `${o.code} collected from ${o.store.name}`, createdBy: user.id, idemKey: `store-settle:${orderId}`, currency: o.currency,
          lines: [
            { account: acct.held(o.currency), amountMinor: o.goodsMinor },
            { account: acct.wallet(o.customerId, o.currency), amountMinor: -change },
            { account: acct.storePayable(o.storeId, o.currency), amountMinor: -storeMinor },
            { account: acct.commission(o.currency), amountMinor: -commissionMinor },
          ],
        });
        if (change > 0) {
          await tx.order.update({ where: { id: orderId }, data: { creditedMinor: change } });
          await this.event(tx, orderId, "CREDITED", `${formatMoney(change, o.currency)} for items the store didn't have is now Groceryy credit.`, user.id);
        }
      }
      await this.event(tx, orderId, "PICKED_UP", "Your order has been collected and is on the way.", user.id);
    });
    return this.load(orderId);
  }

  async deliver(user: AuthUser, orderId: string, receivedBy: string) {
    const o = await this.asDriver(user, orderId);
    const change = o.service === "ANYWHERE" && o.actualGoodsMinor !== null ? reconcile(o.goodsMinor + o.bufferMinor, o.actualGoodsMinor).changeMinor : 0;
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, orderId, ["OUT_FOR_DELIVERY"], "DELIVERED", {
        deliveredTo: receivedBy,
        deliveredAt: new Date(),
        ...(o.service === "ANYWHERE" ? { creditedMinor: change || null } : {}),
      });
      if (change > 0) {
        await this.ledger.post(tx, {
          type: "SETTLE", orderId, memo: `Change from ${o.code}`, createdBy: user.id, idemKey: `settle:${orderId}`, currency: o.currency,
          lines: [
            { account: acct.held(o.currency), amountMinor: change },
            { account: acct.wallet(o.customerId, o.currency), amountMinor: -change },
          ],
        });
      }
      await this.event(
        tx, orderId, "DELIVERED",
        `Delivered to ${receivedBy}.` + (change > 0 ? ` ${formatMoney(change, o.currency)} you didn't spend is now Groceryy credit for your next order.` : ""),
        user.id,
      );
    });
    return this.load(orderId);
  }

  // ------------------------------------------------------------------ store (Shop Online)

  listForStore(storeId: string, status?: OrderStatus) {
    return this.prisma.order.findMany({
      where: { storeId, status: status ?? { notIn: ["AWAITING_PAYMENT"] } },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { items: { orderBy: { sort: "asc" } }, driver: { select: { name: true, phone: true } } },
    });
  }

  private async forStore(storeId: string, orderId: string) {
    const o = await this.load(orderId);
    if (o.storeId !== storeId) throw new NotFoundException("Order not found");
    return o;
  }

  async storeAccept(user: AuthUser, storeId: string, orderId: string) {
    await this.forStore(storeId, orderId);
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, orderId, ["STORE_REVIEW"], "PREPARING");
      await this.event(tx, orderId, "STORE_ACCEPTED", "The store accepted your order and is packing it.", user.id);
    });
    return this.load(orderId);
  }

  async storeReject(user: AuthUser, storeId: string, orderId: string, reason: string) {
    const o = await this.forStore(storeId, orderId);
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, orderId, ["STORE_REVIEW", "PREPARING"], "CANCELLED", { cancelReason: `Store: ${reason}`, creditedMinor: o.totalMinor });
      await this.releaseStock(tx, o.items);
      await this.ledger.post(tx, {
        type: "CANCEL_CREDIT", orderId, memo: `${o.code} rejected by store: full refund to wallet`, createdBy: user.id, idemKey: `cancel:${orderId}`, currency: o.currency,
        lines: [
          { account: acct.held(o.currency), amountMinor: o.goodsMinor + o.bufferMinor },
          { account: acct.fees(o.currency), amountMinor: o.feesMinor },
          { account: acct.wallet(o.customerId, o.currency), amountMinor: -o.totalMinor },
        ],
      });
      await this.event(tx, orderId, "STORE_REJECTED", `Sorry, the store couldn't take your order (${reason}). ${formatMoney(o.totalMinor, o.currency)} is now Groceryy credit.`, user.id);
    });
    return this.load(orderId);
  }

  /** While packing, the store marks lines it doesn't have; those are credited back when the driver collects. */
  async storeItem(user: AuthUser, storeId: string, orderId: string, itemId: string, available: boolean) {
    const o = await this.forStore(storeId, orderId);
    if (o.status !== "PREPARING") throw new ConflictException("Items can only be changed while packing.");
    const item = o.items.find((i) => i.id === itemId);
    if (!item) throw new NotFoundException("Item not found");
    const next = available ? "FOUND" : "UNAVAILABLE";
    if (item.status === next) return o;
    await this.prisma.$transaction(async (tx) => {
      await tx.orderItem.update({ where: { id: itemId }, data: { status: next, actualPriceMinor: available ? item.estPriceMinor : 0 } });
      if (item.productId && item.qty) {
        // Unavailable: put the reserved stock back (and the store should fix its stock count). Available again: reserve it.
        await tx.product.updateMany({ where: { id: item.productId, stockQty: { not: null } }, data: { stockQty: available ? { decrement: item.qty } : { increment: item.qty } } });
      }
      if (!available) await this.event(tx, orderId, "ITEM_UNAVAILABLE", `${item.name} is out of stock. You won't be charged for it.`, user.id);
    });
    return this.load(orderId);
  }

  async storeReady(user: AuthUser, storeId: string, orderId: string) {
    const o = await this.forStore(storeId, orderId);
    const available = o.items.filter((i) => i.status !== "UNAVAILABLE");
    if (available.length === 0) throw new BadRequestException("Nothing in this order is available. Reject it instead so the customer gets their money back.");
    const actual = available.reduce((s, i) => s + (i.estPriceMinor ?? 0), 0);
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, orderId, ["PREPARING"], "AWAITING_PICKUP", { actualGoodsMinor: actual });
      await tx.orderItem.updateMany({ where: { orderId, status: "PENDING" }, data: { status: "FOUND" } });
      for (const i of available) if (i.actualPriceMinor === null) await tx.orderItem.update({ where: { id: i.id }, data: { actualPriceMinor: i.estPriceMinor } });
      await this.event(tx, orderId, "READY", "Your order is packed and waiting for the driver.", user.id);
    });
    return this.load(orderId);
  }
}

export type { CreateOrderInput };
