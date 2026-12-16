import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { formatMoney, hasAnyRole, normaliseStoreName, slugify } from "@groceryy/shared";
import type { z } from "zod";
import type { productSchema, storeRequestSchema, storeRequestUpdateSchema, storeSchema } from "@groceryy/shared";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { LedgerService, acct } from "../ledger/ledger.service";
import { NotificationsService } from "../notifications/notifications.service";
import type { AuthUser } from "../common/request";
import type { Prisma } from "../generated/prisma/client";

const publicStore = { id: true, name: true, slug: true, description: true, address: true, suburb: true, city: true, hours: true, phone: true } satisfies Prisma.StoreSelect;

@Injectable()
export class StoresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly notes: NotificationsService,
  ) {}

  // ------------------------------------------------------------------ customers browsing

  /** Active stores in live cities; with a city, only that city's stores. */
  async listActive(search?: string, city?: string) {
    const stores = await this.prisma.store.findMany({
      where: {
        status: "ACTIVE",
        cityRef: { active: true },
        ...(city ? { city: { equals: city, mode: "insensitive" } } : {}),
        // Search matches the store's name, suburb, description, or a product it sells.
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { suburb: { contains: search, mode: "insensitive" } },
                { description: { contains: search, mode: "insensitive" } },
                { products: { some: { active: true, OR: [{ name: { contains: search, mode: "insensitive" } }, { brand: { contains: search, mode: "insensitive" } }] } } },
              ],
            }
          : {}),
      },
      orderBy: { name: "asc" },
      select: { ...publicStore, _count: { select: { products: { where: { active: true } } } } },
    });
    const ratings = await this.prisma.rating.groupBy({ by: ["targetId"], where: { target: "STORE", targetId: { in: stores.map((s) => s.id) } }, _avg: { stars: true }, _count: true });
    const byStore = new Map(ratings.map((r) => [r.targetId, r]));
    return stores.map(({ _count, ...s }) => {
      const r = byStore.get(s.id);
      return { ...s, productCount: _count.products, ratingAvg: r?._avg.stars ?? null, ratingCount: r?._count ?? 0 };
    });
  }

  async catalogue(slug: string, q?: string, category?: string) {
    const store = await this.prisma.store.findFirst({ where: { slug, status: "ACTIVE" }, select: publicStore });
    if (!store) throw new NotFoundException("Store not found");
    const where: Prisma.ProductWhereInput = { storeId: store.id, active: true };
    const [products, categories] = await Promise.all([
      this.prisma.product.findMany({
        where: {
          ...where,
          ...(category ? { category } : {}),
          ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { brand: { contains: q, mode: "insensitive" } }] } : {}),
        },
        orderBy: [{ category: "asc" }, { name: "asc" }],
        select: { id: true, name: true, brand: true, size: true, category: true, description: true, priceMinor: true, currency: true, stockQty: true },
        take: 500,
      }),
      this.prisma.product.groupBy({ by: ["category"], where, _count: true, orderBy: { category: "asc" } }),
    ]);
    return {
      store,
      categories: categories.map((c) => ({ name: c.category, count: c._count })),
      // Customers see "in stock / only N left", not exact stock levels above 10.
      products: products.map(({ stockQty, ...p }) => ({ ...p, stock: stockQty === null ? "in_stock" : stockQty === 0 ? "out" : stockQty <= 10 ? `only ${stockQty} left` : "in_stock" })),
    };
  }

  // ------------------------------------------------------------------ merchants

  myStores(user: AuthUser) {
    return this.prisma.store.findMany({
      where: { members: { some: { userId: user.id } } },
      orderBy: { name: "asc" },
      select: { ...publicStore, status: true, commissionBp: true },
    });
  }

  /** Merchant users may only touch stores they belong to. Admins may act for any store. */
  async assertMember(user: AuthUser, storeId: string) {
    if (hasAnyRole(user.roles, ["admin"])) {
      const exists = await this.prisma.store.count({ where: { id: storeId } });
      if (!exists) throw new NotFoundException("Store not found");
      return;
    }
    const m = await this.prisma.storeMember.findUnique({ where: { storeId_userId: { storeId, userId: user.id } } });
    if (!m) throw new NotFoundException("Store not found");
  }

  products(storeId: string) {
    return this.prisma.product.findMany({ where: { storeId }, orderBy: [{ active: "desc" }, { category: "asc" }, { name: "asc" }], take: 2000 });
  }

  createProduct(storeId: string, input: z.output<typeof productSchema>) {
    return this.prisma.product.create({ data: { ...input, storeId } });
  }

  async updateProduct(storeId: string, productId: string, input: z.output<typeof productSchema>) {
    const r = await this.prisma.product.updateMany({ where: { id: productId, storeId }, data: input });
    if (r.count !== 1) throw new NotFoundException("Product not found");
    return this.prisma.product.findUnique({ where: { id: productId } });
  }

  /** Sales, what the store is owed and what has been paid out. */
  async statement(storeId: string) {
    const [payable, payouts, delivered, open] = await Promise.all([
      this.ledger.balance(acct.storePayable(storeId, "USD")).then((b) => -b),
      this.prisma.merchantPayout.findMany({ where: { storeId }, orderBy: { createdAt: "desc" }, take: 50 }),
      this.prisma.order.aggregate({ where: { storeId, status: { in: ["OUT_FOR_DELIVERY", "DELIVERED"] } }, _sum: { actualGoodsMinor: true }, _count: true }),
      this.prisma.order.count({ where: { storeId, status: { in: ["STORE_REVIEW", "PREPARING", "AWAITING_PICKUP"] } } }),
    ]);
    return { currency: "USD", payableMinor: payable, salesMinor: delivered._sum.actualGoodsMinor ?? 0, ordersFulfilled: delivered._count, openOrders: open, payouts };
  }

  // ------------------------------------------------------------------ admins

  listAll() {
    return this.prisma.store.findMany({
      orderBy: [{ status: "asc" }, { name: "asc" }],
      include: { members: { include: { user: { select: { id: true, name: true, phone: true } } } }, _count: { select: { products: true, orders: true } } },
    });
  }

  async create(admin: AuthUser, input: z.output<typeof storeSchema>, ip?: string) {
    input = { ...input, city: await this.knownCity(input.city) };
    const zone = await this.zoneFor(input.suburb, input.city);
    let slug = slugify(input.name) || "store";
    if (await this.prisma.store.count({ where: { slug } })) slug = `${slug}-${slugify(input.suburb)}`;
    if (await this.prisma.store.count({ where: { slug } })) throw new ConflictException("A store with this name already exists in that suburb.");
    // Default commission comes from the admin's "Store commission" fee rule.
    const rule = await this.prisma.feeRule.findFirst({ where: { feeType: "COMMISSION", active: true, calc: "PERCENT", currency: "USD", service: { in: ["ONLINE", "ALL"] } }, orderBy: { service: "asc" } });
    const commissionBp = input.commissionBp ?? rule?.value ?? 1000;
    const store = await this.prisma.store.create({ data: { ...input, commissionBp, slug, zoneId: zone } });
    await this.audit.log({ actorId: admin.id, action: "store.create", entityType: "store", entityId: store.id, after: input, ip });
    return store;
  }

  async update(admin: AuthUser, id: string, input: z.output<typeof storeSchema>, ip?: string) {
    const before = await this.prisma.store.findUnique({ where: { id } });
    if (!before) throw new NotFoundException();
    input = { ...input, city: await this.knownCity(input.city) };
    const store = await this.prisma.store.update({ where: { id }, data: { ...input, zoneId: await this.zoneFor(input.suburb, input.city) } });
    await this.audit.log({
      actorId: admin.id, action: "store.update", entityType: "store", entityId: id,
      before: { status: before.status, commissionBp: before.commissionBp, name: before.name }, after: { status: store.status, commissionBp: store.commissionBp, name: store.name }, ip,
    });
    return store;
  }

  private async zoneFor(suburb: string, city: string) {
    const zones = await this.prisma.zone.findMany({ where: { active: true, city } });
    const s = suburb.trim().toLowerCase();
    return zones.find((z) => z.suburbs.some((x) => x.toLowerCase() === s))?.id ?? null;
  }

  private async knownCity(city: string) {
    const c = await this.prisma.city.findFirst({ where: { name: { equals: city.trim(), mode: "insensitive" } } });
    if (!c) throw new BadRequestException(`Add ${city} on the Cities list first.`);
    return c.name;
  }

  /** Give a merchant user access to a store. They must already hold the merchant role (granted under Users & roles). */
  async addMember(admin: AuthUser, storeId: string, phone: string, ip?: string) {
    const user = await this.prisma.user.findFirst({ where: { phone, status: "ACTIVE" }, include: { roles: { where: { active: true }, include: { role: true } } } });
    if (!user) throw new NotFoundException("No active account with that phone number.");
    if (!user.roles.some((r) => r.role.code === "merchant")) throw new BadRequestException(`${user.name} doesn't have the merchant role yet. Grant it under Users & roles first.`);
    await this.prisma.storeMember.upsert({ where: { storeId_userId: { storeId, userId: user.id } }, create: { storeId, userId: user.id }, update: {} });
    await this.audit.log({ actorId: admin.id, action: "store.member.add", entityType: "store", entityId: storeId, after: { userId: user.id, phone }, ip });
    return { ok: true };
  }

  async removeMember(admin: AuthUser, storeId: string, userId: string, ip?: string) {
    await this.prisma.storeMember.deleteMany({ where: { storeId, userId } });
    await this.audit.log({ actorId: admin.id, action: "store.member.remove", entityType: "store", entityId: storeId, after: { userId }, ip });
    return { ok: true };
  }

  /** Record money sent to the store for goods it has sold. Can't pay more than it is owed. */
  async payout(admin: AuthUser, storeId: string, amountMinor: number, ref: string, ip?: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"store:" + storeId}))`;
      const owed = -(await this.ledger.balance(acct.storePayable(storeId, "USD"), tx));
      if (amountMinor > owed) throw new BadRequestException(`The store is owed ${formatMoney(owed, "USD")}.`);
      const p = await tx.merchantPayout.create({ data: { storeId, amountMinor, ref, paidBy: admin.id } });
      await this.ledger.post(tx, {
        type: "STORE_PAYOUT", memo: `Payout to store (ref ${ref})`, createdBy: admin.id, idemKey: `store-payout:${p.id}`, currency: "USD",
        lines: [
          { account: acct.storePayable(storeId, "USD"), amountMinor },
          { account: acct.cash("USD"), amountMinor: -amountMinor },
        ],
      });
      const members = await tx.storeMember.findMany({ where: { storeId }, select: { userId: true } });
      for (const m of members) await this.notes.notify(tx, m.userId, { title: "Payout sent", body: `${formatMoney(amountMinor, "USD")} sent (ref ${ref}).`, link: "/merchant" });
      await this.audit.log({ actorId: admin.id, action: "store.payout", entityType: "store", entityId: storeId, after: { amountMinor, ref }, ip }, tx);
      return p;
    });
  }

  // ------------------------------------------------------------------ store requests

  async requestStore(user: AuthUser, input: z.output<typeof storeRequestSchema>) {
    const key = normaliseStoreName(input.name);
    const existingStore = (await this.prisma.store.findMany({ where: { status: "ACTIVE" }, select: { name: true, slug: true } })).find(
      (s) => normaliseStoreName(s.name) === key,
    );
    if (existingStore) return { duplicateOf: "store" as const, store: existingStore };
    // Merge with an open request for the same store so admins see demand, not duplicates.
    const open = await this.prisma.storeRequest.findMany({ where: { status: { notIn: ["REJECTED", "REGISTERED"] } }, select: { id: true, name: true } });
    const same = open.find((r) => normaliseStoreName(r.name) === key);
    if (same) {
      const r = await this.prisma.storeRequest.update({ where: { id: same.id }, data: { votes: { increment: 1 } } });
      return { duplicateOf: "request" as const, request: r };
    }
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.storeRequest.create({ data: { ...input, requestedBy: user.id } });
      await this.notes.notifyRole(tx, "admin", { title: "Store suggested", body: `${input.name} (${input.area})`, link: "/admin/store-requests" });
      return { request: r };
    });
  }

  myRequests(user: AuthUser) {
    return this.prisma.storeRequest.findMany({ where: { requestedBy: user.id }, orderBy: { createdAt: "desc" }, take: 20 });
  }

  listRequests() {
    return this.prisma.storeRequest.findMany({
      orderBy: [{ status: "asc" }, { votes: "desc" }, { createdAt: "desc" }],
      include: { requester: { select: { name: true, phone: true } }, store: { select: { name: true, slug: true } } },
      take: 200,
    });
  }

  async updateRequest(admin: AuthUser, id: string, input: z.output<typeof storeRequestUpdateSchema>, ip?: string) {
    if (input.status === "REGISTERED" && !input.storeId) throw new BadRequestException("Choose which store it became.");
    const r = await this.prisma.$transaction(async (tx) => {
      const req = await tx.storeRequest.update({ where: { id }, data: { status: input.status, adminNote: input.adminNote, storeId: input.storeId } }).catch(() => null);
      if (!req) throw new NotFoundException();
      if (input.status === "REGISTERED" || input.status === "REJECTED") {
        const store = input.storeId ? await tx.store.findUnique({ where: { id: input.storeId }, select: { slug: true } }) : null;
        await this.notes.notify(tx, req.requestedBy, {
          title: input.status === "REGISTERED" ? `${req.name} is now on Groceryy` : `About your store suggestion`,
          body: input.status === "REGISTERED" ? "The store you suggested has joined. You can now order from it directly." : `We can't add ${req.name} right now.${input.adminNote ? ` ${input.adminNote}` : ""} You can still use Shop Anywhere.`,
          link: store ? `/shop/${store.slug}` : "/account",
        });
      }
      return req;
    });
    await this.audit.log({ actorId: admin.id, action: "store_request.update", entityType: "store_request", entityId: id, after: input, ip });
    return r;
  }
}
