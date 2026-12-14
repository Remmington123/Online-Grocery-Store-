import { Injectable } from "@nestjs/common";
import type { Currency } from "@groceryy/shared";
import { PrismaService } from "../prisma/prisma.service";
import type { Prisma } from "../generated/prisma/client";

type Tx = Prisma.TransactionClient;

/** Ledger account codes. One account per purpose per currency (and per person where it matters). */
export const acct = {
  cash: (cur: Currency) => `business_cash:${cur}`, // money the business holds (provider balance / wallet)
  held: (cur: Currency) => `deposits_held:${cur}`, // customer money held for groceries (liability)
  fees: (cur: Currency) => `revenue:fees:${cur}`,
  float: (userId: string, cur: Currency) => `shopper_float:${userId}:${cur}`, // money in a shopper's hands (asset)
  wallet: (userId: string, cur: Currency) => `wallet:${userId}:${cur}`, // customer credit (liability)
  commission: (cur: Currency) => `revenue:commission:${cur}`, // platform share of Shop Online goods
  storePayable: (storeId: string, cur: Currency) => `merchant_payable:${storeId}:${cur}`, // owed to a store for goods sold (liability)
  goodwill: (cur: Currency) => `expense:goodwill:${cur}`, // credit given as an apology or correction
  cashoutsPending: (cur: Currency) => `cashouts_pending:${cur}`, // credit a customer asked to withdraw, not yet paid (liability)
};

export type Line = { account: string; amountMinor: number }; // + debit, - credit

@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Post a balanced transaction. Returns false (and writes nothing) if `idemKey` was already posted,
   * so retries and double taps can never move money twice.
   */
  async post(
    tx: Tx,
    p: { type: string; orderId?: string; memo: string; createdBy?: string | null; idemKey: string; currency: Currency; lines: Line[] },
  ): Promise<boolean> {
    const lines = p.lines.filter((l) => l.amountMinor !== 0);
    const sum = lines.reduce((s, l) => s + l.amountMinor, 0);
    if (sum !== 0) throw new Error(`Unbalanced ledger transaction ${p.type}: sums to ${sum}`);
    if (lines.some((l) => !Number.isInteger(l.amountMinor))) throw new Error("Ledger amounts must be integers");

    const existing = await tx.ledgerTransaction.findUnique({ where: { idemKey: p.idemKey }, select: { id: true } });
    if (existing) return false;

    const accounts = await Promise.all(
      [...new Set(lines.map((l) => l.account))].map((code) =>
        tx.ledgerAccount.upsert({ where: { code }, create: { code, currency: p.currency }, update: {} }),
      ),
    );
    const idOf = new Map(accounts.map((a) => [a.code, a.id]));
    await tx.ledgerTransaction.create({
      data: {
        type: p.type,
        orderId: p.orderId,
        memo: p.memo,
        createdBy: p.createdBy ?? null,
        idemKey: p.idemKey,
        entries: { create: lines.map((l) => ({ accountId: idOf.get(l.account)!, amountMinor: l.amountMinor })) },
      },
    });
    return true;
  }

  /** Debit-positive balance of one account. */
  async balance(code: string, db: Pick<Tx, "ledgerEntry"> = this.prisma): Promise<number> {
    const r = await db.ledgerEntry.aggregate({ where: { account: { code } }, _sum: { amountMinor: true } });
    return r._sum.amountMinor ?? 0;
  }

  /** Sum of balances of every account whose code starts with a prefix (e.g. all shopper floats). */
  async balanceByPrefix(prefix: string): Promise<number> {
    const r = await this.prisma.ledgerEntry.aggregate({ where: { account: { code: { startsWith: prefix } } }, _sum: { amountMinor: true } });
    return r._sum.amountMinor ?? 0;
  }

  /** Whole-ledger check: every entry ever written must sum to zero. */
  async totalImbalance(): Promise<number> {
    const r = await this.prisma.ledgerEntry.aggregate({ _sum: { amountMinor: true } });
    return r._sum.amountMinor ?? 0;
  }

  async walletHistory(userId: string, cur: Currency) {
    return this.prisma.ledgerEntry.findMany({
      where: { account: { code: acct.wallet(userId, cur) } },
      include: { transaction: { select: { type: true, memo: true, createdAt: true, orderId: true } } },
      orderBy: { transaction: { createdAt: "desc" } },
      take: 50,
    });
  }
}
