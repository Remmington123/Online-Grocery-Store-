import { BadRequestException, Controller, Get, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import { Roles } from "../auth/decorators";
import { PrismaService } from "../prisma/prisma.service";
import { Prisma } from "../generated/prisma/client";

const DAY = 86_400_000;

/** Parse ?from=YYYY-MM-DD&to=YYYY-MM-DD (Harare dates, inclusive). Defaults to the last 30 days. */
function range(from?: string, to?: string) {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if ((from && !iso.test(from)) || (to && !iso.test(to))) throw new BadRequestException("Dates must look like 2026-12-31");
  const end = to ? new Date(`${to}T23:59:59.999+02:00`) : new Date();
  const start = from ? new Date(`${from}T00:00:00+02:00`) : new Date(end.getTime() - 29 * DAY);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new BadRequestException("That isn't a real date.");
  if (end < start) throw new BadRequestException("The start date is after the end date.");
  if (end.getTime() - start.getTime() > 366 * DAY) throw new BadRequestException("Choose a range of a year or less.");
  return { start, end };
}

/** CSV cell: quote everything, double inner quotes, and defuse spreadsheet formulas. */
function cell(v: unknown) {
  let s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
const csv = (rows: unknown[][]) => rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
const money = (minor: number | null | undefined) => (minor === null || minor === undefined ? "" : (minor / 100).toFixed(2));

@Controller("admin/reports")
@Roles("admin")
export class ReportsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async summary(@Query("from") from?: string, @Query("to") to?: string, @Query("city") city?: string) {
    const { start, end } = range(from, to);
    const zoneIds = await this.cityZones(city);
    const inCity = zoneIds ? { zoneId: { in: zoneIds } } : {};
    const where = { createdAt: { gte: start, lte: end }, ...inCity };
    // With a city chosen, money counts only postings tied to that city's orders (goodwill credit given
    // on a support ticket without an order isn't tied to a city).
    const cityOrderIds = zoneIds ? (await this.prisma.order.findMany({ where: inCity, select: { id: true } })).map((o) => o.id) : null;
    const zoneSql = zoneIds ? (zoneIds.length ? Prisma.sql`AND zone_id IN (${Prisma.join(zoneIds.map((z) => Prisma.sql`${z}::uuid`))})` : Prisma.sql`AND false`) : Prisma.empty;
    const [byService, byStatus, delivered, lines, ratings, topStores, daily] = await Promise.all([
      this.prisma.order.groupBy({ by: ["service"], where, _count: true, _sum: { totalMinor: true } }),
      this.prisma.order.groupBy({ by: ["status"], where, _count: true }),
      this.prisma.order.aggregate({ where: { ...where, status: "DELIVERED" }, _count: true, _sum: { goodsMinor: true, actualGoodsMinor: true, feesMinor: true, creditedMinor: true } }),
      this.prisma.ledgerEntry.groupBy({
        by: ["accountId"],
        where: { transaction: { createdAt: { gte: start, lte: end }, ...(cityOrderIds ? { orderId: { in: cityOrderIds } } : {}) }, account: { code: { in: ["revenue:fees:USD", "revenue:commission:USD", "expense:goodwill:USD"] } } },
        _sum: { amountMinor: true },
      }),
      this.prisma.rating.groupBy({ by: ["target"], where: { createdAt: where.createdAt, ...(zoneIds ? { order: inCity } : {}) }, _avg: { stars: true }, _count: true }),
      this.prisma.order.groupBy({ by: ["storeId"], where: { ...where, service: "ONLINE", status: "DELIVERED" }, _count: true, _sum: { actualGoodsMinor: true }, orderBy: { _sum: { actualGoodsMinor: "desc" } }, take: 10 }),
      this.prisma.$queryRaw<{ day: string; orders: bigint; delivered: bigint; total: bigint | null }[]>`
        SELECT to_char(created_at AT TIME ZONE 'Africa/Harare', 'YYYY-MM-DD') AS day,
               count(*) AS orders,
               count(*) FILTER (WHERE status = 'DELIVERED') AS delivered,
               sum(total_minor) FILTER (WHERE status <> 'CANCELLED' AND status <> 'AWAITING_PAYMENT') AS total
        FROM orders WHERE created_at >= ${start} AND created_at <= ${end} ${zoneSql}
        GROUP BY 1 ORDER BY 1`,
    ]);
    const accounts = await this.prisma.ledgerAccount.findMany({ where: { id: { in: lines.map((l) => l.accountId) } } });
    const sum = (code: string) => {
      const acc = accounts.find((a) => a.code === code);
      return acc ? lines.find((l) => l.accountId === acc.id)?._sum.amountMinor ?? 0 : 0;
    };
    const stores = await this.prisma.store.findMany({ where: { id: { in: topStores.map((t) => t.storeId!).filter(Boolean) } }, select: { id: true, name: true } });
    return {
      from: start, to: end, currency: "USD", city: city ?? null,
      byService: byService.map((s) => ({ service: s.service, orders: s._count, totalMinor: s._sum.totalMinor ?? 0 })),
      byStatus: byStatus.map((s) => ({ status: s.status, orders: s._count })),
      delivered: {
        orders: delivered._count,
        goodsMinor: delivered._sum.actualGoodsMinor ?? 0,
        feesMinor: delivered._sum.feesMinor ?? 0,
        creditedMinor: delivered._sum.creditedMinor ?? 0,
      },
      // Revenue accounts are credit-normal, so their movements are negated to read as positive income.
      revenue: { feesMinor: -sum("revenue:fees:USD"), commissionMinor: -sum("revenue:commission:USD"), goodwillMinor: sum("expense:goodwill:USD") },
      ratings: ratings.map((r) => ({ target: r.target, avg: r._avg.stars, count: r._count })),
      topStores: topStores.map((t) => ({ name: stores.find((s) => s.id === t.storeId)?.name ?? "?", orders: t._count, salesMinor: t._sum.actualGoodsMinor ?? 0 })),
      daily: daily.map((d) => ({ day: d.day, orders: Number(d.orders), delivered: Number(d.delivered), totalMinor: Number(d.total ?? 0) })),
    };
  }

  @Get("orders.csv")
  async ordersCsv(@Res() res: Response, @Query("from") from?: string, @Query("to") to?: string, @Query("city") city?: string) {
    const { start, end } = range(from, to);
    const zoneIds = await this.cityZones(city);
    const orders = await this.prisma.order.findMany({
      where: { createdAt: { gte: start, lte: end }, ...(zoneIds ? { zoneId: { in: zoneIds } } : {}) },
      orderBy: { createdAt: "asc" },
      include: { customer: { select: { name: true, phone: true } }, store: { select: { name: true } }, shopper: { select: { name: true } }, driver: { select: { name: true } } },
      take: 50_000,
    });
    const rows: unknown[][] = [["code", "created_at", "service", "status", "customer", "customer_phone", "store_or_pickup", "suburb", "shopper", "driver", "currency", "goods", "buffer", "fees", "total", "actual_goods", "credited", "delivered_at"]];
    for (const o of orders) {
      const drop = o.dropoff as { suburb?: string };
      rows.push([
        o.code, o.createdAt, o.service, o.status, o.customer.name, o.customer.phone, o.store?.name ?? o.pickupName, drop.suburb ?? "", o.shopper?.name ?? "", o.driver?.name ?? "",
        o.currency, money(o.goodsMinor), money(o.bufferMinor), money(o.feesMinor), money(o.totalMinor), money(o.actualGoodsMinor), money(o.creditedMinor), o.deliveredAt ?? "",
      ]);
    }
    this.send(res, `groceryy-orders-${from ?? "last30"}-${to ?? "today"}.csv`, csv(rows));
  }

  @Get("ledger.csv")
  async ledgerCsv(@Res() res: Response, @Query("from") from?: string, @Query("to") to?: string) {
    const { start, end } = range(from, to);
    const entries = await this.prisma.ledgerEntry.findMany({
      where: { transaction: { createdAt: { gte: start, lte: end } } },
      include: { account: { select: { code: true } }, transaction: { select: { type: true, memo: true, createdAt: true, orderId: true, idemKey: true } } },
      orderBy: [{ transaction: { createdAt: "asc" } }, { id: "asc" }],
      take: 200_000,
    });
    const rows: unknown[][] = [["date", "transaction", "type", "memo", "order_id", "account", "debit", "credit"]];
    for (const e of entries) {
      rows.push([e.transaction.createdAt, e.transaction.idemKey, e.transaction.type, e.transaction.memo, e.transaction.orderId ?? "", e.account.code, e.amountMinor > 0 ? money(e.amountMinor) : "", e.amountMinor < 0 ? money(-e.amountMinor) : ""]);
    }
    this.send(res, `groceryy-ledger-${from ?? "last30"}-${to ?? "today"}.csv`, csv(rows));
  }

  /** Zone ids for a city filter, or null for every city. */
  private async cityZones(city?: string) {
    if (!city) return null;
    return (await this.prisma.zone.findMany({ where: { city }, select: { id: true } })).map((z) => z.id);
  }

  private send(res: Response, filename: string, body: string) {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename.replace(/[^\w.-]/g, "")}"`);
    res.setHeader("Cache-Control", "no-store");
    res.send("﻿" + body); // BOM so Excel opens it as UTF-8
  }
}
