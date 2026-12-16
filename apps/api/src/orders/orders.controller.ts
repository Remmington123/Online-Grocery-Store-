import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req } from "@nestjs/common";
import { z } from "zod";
import { assignSchema, createOrderSchema, formatMoney, itemUpdateSchema, rateOrderSchema, receiptSchema, submitPaymentSchema } from "@groceryy/shared";
import { Roles } from "../auth/decorators";
import { clientIp, CurrentUser, type AppRequest, type AuthUser } from "../common/request";
import { parse } from "../common/zod";
import { PrismaService } from "../prisma/prisma.service";
import { LedgerService, acct } from "../ledger/ledger.service";
import { OrdersService, type FullOrder } from "./orders.service";

const reasonSchema = z.object({ reason: z.string().trim().min(1, "Give a short reason").max(200) });
const refSchema = z.object({ ref: z.string().trim().min(1, "Enter the reference").max(80) });
const decisionSchema = z.object({ approve: z.boolean() });
const deliverSchema = z.object({ receivedBy: z.string().trim().min(1, "Who received the order?").max(80) });

/**
 * Suggest who to assign: available beats offline, fewer jobs in hand beats more, local beats far, and
 * better-rated beats worse. A suggestion only; the admin still chooses.
 */
function staffScore(
  s: { availability: string; activeJobs: number; homeZone: { id: string; city: string } | null; ratingAvg: number | null; ratingCount: number },
  zoneId?: string,
  city?: string,
) {
  // Someone based in another city can't realistically take the job: always list them last.
  const elsewhere = city && s.homeZone && s.homeZone.city !== city ? -1000 : 0;
  const availability = s.availability === "ONLINE" ? 30 : s.availability === "BUSY" ? 10 : 0;
  const workload = Math.max(0, 20 - s.activeJobs * 7);
  const local = zoneId && s.homeZone?.id === zoneId ? 15 : 0;
  const rating = s.ratingCount >= 3 && s.ratingAvg ? (s.ratingAvg - 3) * 5 : 0;
  return elsewhere + availability + workload + local + rating;
}

/** Shape an order for whoever is looking at it. Customers don't see staff phone numbers or internal float details. */
function view(o: FullOrder, audience: "customer" | "staff", instructions?: unknown) {
  const base = { ...o, fxRate: o.fxRate?.toString() ?? null };
  if (audience === "staff") return { ...base, paymentInstructions: instructions };
  return {
    ...base,
    floatMinor: undefined,
    floatRef: undefined,
    receiptFlagged: undefined,
    shopper: o.shopper ? { name: o.shopper.name.split(" ")[0] } : null,
    driver: o.driver ? { name: o.driver.name.split(" ")[0], phone: o.driver.phone } : null,
    store: o.store ? { name: o.store.name, slug: o.store.slug, phone: o.store.phone } : null,
    paymentInstructions: instructions,
  };
}

// ------------------------------------------------------------------ customer

@Controller("orders")
@Roles("customer")
export class CustomerOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly prisma: PrismaService,
  ) {}

  private async instructions(o: FullOrder) {
    const due = await this.orders.due(this.prisma, o);
    if (!due || due.remainingMinor === 0) return null;
    return {
      ...this.orders.provider.instructions({ orderCode: o.code, amountMinor: due.remainingMinor, currency: o.currency, method: "ecocash" }),
      ...due,
    };
  }

  @Post()
  async create(@Body() body: unknown, @CurrentUser() me: AuthUser) {
    const o = await this.orders.create(me, parse(createOrderSchema, body));
    return { id: o.id, code: o.code };
  }

  @Get()
  list(@CurrentUser() me: AuthUser) {
    return this.orders.listForCustomer(me.id);
  }

  @Get(":id")
  async get(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() me: AuthUser) {
    const o = await this.orders.loadFor(me, id);
    return view(o, o.customerId === me.id ? "customer" : "staff", await this.instructions(o));
  }

  @Post(":id/payments")
  async pay(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser) {
    const o = await this.orders.submitPayment(me, id, parse(submitPaymentSchema, body));
    return view(o, "customer", await this.instructions(o));
  }

  @Post(":id/ratings")
  async rate(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser) {
    const o = await this.orders.rate(me, id, parse(rateOrderSchema, body));
    return view(o, "customer", null);
  }

  @Post(":id/pay-with-credit")
  @HttpCode(200)
  async payWithCredit(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() me: AuthUser) {
    const o = await this.orders.payWithCredit(me, id);
    return view(o, "customer", await this.instructions(o));
  }

  @Post(":id/items/:itemId/decision")
  @HttpCode(200)
  async decide(@Param("id", ParseUUIDPipe) id: string, @Param("itemId", ParseUUIDPipe) itemId: string, @Body() body: unknown, @CurrentUser() me: AuthUser) {
    const o = await this.orders.decideSubstitution(me, id, itemId, parse(decisionSchema, body).approve);
    return view(o, "customer");
  }

  @Post(":id/cancel")
  @HttpCode(200)
  async cancel(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser) {
    const o = await this.orders.cancel(me, id, parse(reasonSchema, body).reason);
    return view(o, "customer");
  }
}

@Controller("me/wallet")
@Roles("customer")
export class WalletController {
  constructor(private readonly ledger: LedgerService) {}

  @Get()
  async wallet(@CurrentUser() me: AuthUser) {
    const code = acct.wallet(me.id, "USD");
    const balance = -(await this.ledger.balance(code)); // wallet is a liability: credits are what we owe the customer
    const history = await this.ledger.walletHistory(me.id, "USD");
    return {
      currency: "USD",
      balanceMinor: balance,
      history: history.map((e) => ({ amountMinor: -e.amountMinor, memo: e.transaction.memo, at: e.transaction.createdAt, orderId: e.transaction.orderId })),
    };
  }
}

// ------------------------------------------------------------------ shopper & driver

@Controller("work")
@Roles("shopper", "driver")
export class WorkController {
  constructor(
    private readonly orders: OrdersService,
    private readonly prisma: PrismaService,
  ) {}

  @Get("jobs")
  jobs(@CurrentUser() me: AuthUser) {
    return this.orders.jobsFor(me.id);
  }

  /** Shoppers and drivers say whether they can take work right now (used to suggest who to assign). */
  @Get("status")
  async status(@CurrentUser() me: AuthUser) {
    const p = await this.prisma.staffProfile.findUnique({ where: { userId: me.id }, select: { availability: true, ratingAvg: true, ratingCount: true } });
    return { availability: p?.availability ?? "OFFLINE", ratingAvg: p?.ratingAvg ? Number(p.ratingAvg) : null, ratingCount: p?.ratingCount ?? 0 };
  }

  @Post("status")
  @HttpCode(200)
  async setStatus(@Body() body: unknown, @CurrentUser() me: AuthUser) {
    const { availability } = parse(z.object({ availability: z.enum(["OFFLINE", "ONLINE", "BUSY"]) }), body);
    await this.prisma.staffProfile.updateMany({ where: { userId: me.id }, data: { availability, lastSeenAt: new Date() } });
    return this.status(me);
  }

  @Get("jobs/:id")
  async job(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() me: AuthUser) {
    const o = await this.orders.load(id);
    if (o.shopperId !== me.id && o.driverId !== me.id) return this.orders.loadFor(me, id); // 404 unless staff
    return view(o, "staff");
  }

  @Post("jobs/:id/start")
  @HttpCode(200)
  async start(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() me: AuthUser) {
    return view(await this.orders.startShopping(me, id), "staff");
  }

  @Post("jobs/:id/items/:itemId")
  @HttpCode(200)
  async item(@Param("id", ParseUUIDPipe) id: string, @Param("itemId", ParseUUIDPipe) itemId: string, @Body() body: unknown, @CurrentUser() me: AuthUser) {
    return view(await this.orders.updateItem(me, id, itemId, parse(itemUpdateSchema, body)), "staff");
  }

  @Post("jobs/:id/receipt")
  @HttpCode(200)
  async receipt(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser) {
    return view(await this.orders.submitReceipt(me, id, parse(receiptSchema, body)), "staff");
  }

  @Post("jobs/:id/pickup")
  @HttpCode(200)
  async pickup(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() me: AuthUser) {
    return view(await this.orders.pickUp(me, id), "staff");
  }

  @Post("jobs/:id/deliver")
  @HttpCode(200)
  async deliver(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser) {
    return view(await this.orders.deliver(me, id, parse(deliverSchema, body).receivedBy), "staff");
  }
}

// ------------------------------------------------------------------ operations

@Controller("admin")
export class AdminOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
  ) {}

  @Get("orders")
  @Roles("admin", "support")
  list(@Query("status") status?: string, @Query("city") city?: string) {
    return this.orders.listAll(status || undefined, city || undefined);
  }

  @Get("orders/:id")
  @Roles("admin", "support")
  async get(@Param("id", ParseUUIDPipe) id: string) {
    return view(await this.orders.load(id), "staff");
  }

  @Post("orders/:id/assign")
  @HttpCode(200)
  @Roles("admin")
  async assign(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    return view(await this.orders.assign(me, id, parse(assignSchema, body), clientIp(req)), "staff");
  }

  @Post("orders/:id/float-returned")
  @HttpCode(200)
  @Roles("admin")
  async floatReturned(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    return view(await this.orders.floatReturned(me, id, parse(refSchema, body).ref, clientIp(req)), "staff");
  }

  @Post("orders/:id/cancel")
  @HttpCode(200)
  @Roles("admin")
  async cancel(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser) {
    return view(await this.orders.cancel(me, id, parse(reasonSchema, body).reason), "staff");
  }

  @Post("payments/:id/confirm")
  @HttpCode(200)
  @Roles("admin")
  async confirm(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    return view(await this.orders.confirmPayment(me, id, parse(refSchema, body).ref, clientIp(req)), "staff");
  }

  @Post("payments/:id/reject")
  @HttpCode(200)
  @Roles("admin")
  async reject(@Param("id", ParseUUIDPipe) id: string, @Body() body: unknown, @CurrentUser() me: AuthUser, @Req() req: AppRequest) {
    return view(await this.orders.rejectPayment(me, id, parse(reasonSchema, body).reason, clientIp(req)), "staff");
  }

  /** Shoppers and drivers who can be assigned, with how much company money each is holding. */
  @Get("staff")
  @Roles("admin")
  async staff(@Query("role") role: string, @Query("zoneId") zone?: string) {
    if (role !== "shopper" && role !== "driver") return [];
    const users = await this.prisma.user.findMany({
      where: { status: "ACTIVE", roles: { some: { active: true, role: { code: role } } } },
      select: { id: true, name: true, phone: true, staffProfile: { include: { homeZone: { select: { id: true, name: true, city: true } } } } },
      orderBy: { name: "asc" },
    });
    const active = ["SHOPPER_ASSIGNED", "SHOPPING", "TOP_UP_REQUIRED", "AWAITING_PICKUP", "OUT_FOR_DELIVERY"] as const;
    const rows = await Promise.all(
      users.map(async (u) => ({
        id: u.id, name: u.name, phone: u.phone,
        canShop: u.staffProfile?.canShop ?? false,
        canDrive: u.staffProfile?.canDrive ?? false,
        maxFloatMinor: u.staffProfile?.maxFloatMinor ?? 0,
        outstandingFloatMinor: role === "shopper" ? await this.orders.outstandingFloat(u.id) : 0,
        availability: u.staffProfile?.availability ?? "OFFLINE",
        homeZone: u.staffProfile?.homeZone ?? null,
        ratingAvg: u.staffProfile?.ratingAvg ? Number(u.staffProfile.ratingAvg) : null,
        ratingCount: u.staffProfile?.ratingCount ?? 0,
        activeJobs: await this.prisma.order.count({ where: { [role === "shopper" ? "shopperId" : "driverId"]: u.id, status: { in: [...active] } } }),
      })),
    );
    const orderCity = zone ? (await this.prisma.zone.findUnique({ where: { id: zone }, select: { city: true } }))?.city : undefined;
    return rows.sort((a, b) => staffScore(b, zone, orderCity) - staffScore(a, zone, orderCity));
  }

  /** Money dashboard: every figure is derived from the ledger. */
  @Get("money")
  @Roles("admin")
  async money() {
    const neg = async (code: string) => -(await this.ledger.balance(code));
    const [cash, held, fees, floats, wallets, pendingPayments, imbalance, goodwill, cashoutsPending, toApprove, commission, storePayables] = await Promise.all([
      this.ledger.balance(acct.cash("USD")),
      neg(acct.held("USD")),
      neg(acct.fees("USD")),
      this.ledger.balanceByPrefix("shopper_float:"),
      this.ledger.balanceByPrefix("wallet:").then((x) => -x),
      this.prisma.payment.aggregate({ where: { status: "PENDING" }, _sum: { amountMinor: true }, _count: true }),
      this.ledger.totalImbalance(),
      this.ledger.balance(acct.goodwill("USD")),
      neg(acct.cashoutsPending("USD")),
      Promise.all([
        this.prisma.creditRequest.count({ where: { status: "REQUESTED" } }),
        this.prisma.cashout.count({ where: { status: "REQUESTED" } }),
      ]),
      neg(acct.commission("USD")),
      this.ledger.balanceByPrefix("merchant_payable:").then((x) => -x),
    ]);
    return {
      currency: "USD",
      businessCashMinor: cash,
      depositsHeldMinor: held,
      feeRevenueMinor: fees,
      floatsOutstandingMinor: floats,
      customerCreditMinor: wallets,
      goodwillMinor: goodwill,
      commissionMinor: commission,
      storePayablesMinor: storePayables,
      cashoutsPendingMinor: cashoutsPending,
      approvals: { credits: toApprove[0], cashouts: toApprove[1] },
      pendingPayments: { count: pendingPayments._count, amountMinor: pendingPayments._sum.amountMinor ?? 0 },
      ledgerBalanced: imbalance === 0,
      summary: `Holding ${formatMoney(cash, "USD")}: ${formatMoney(held, "USD")} customer deposits, ${formatMoney(wallets, "USD")} customer credit, ${formatMoney(fees, "USD")} fees earned.`,
    };
  }
}
