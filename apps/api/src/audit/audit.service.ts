import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import type { Prisma } from "../generated/prisma/client";

export type AuditEntry = {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string;
};

const toJson = (v: unknown) =>
  v === undefined ? undefined : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue);

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(e: AuditEntry, tx: Pick<PrismaService, "auditLog"> = this.prisma) {
    await tx.auditLog.create({
      data: {
        actorId: e.actorId,
        action: e.action,
        entityType: e.entityType,
        entityId: e.entityId ?? null,
        before: toJson(e.before),
        after: toJson(e.after),
        ip: e.ip,
      },
    });
  }

  list(params: { entityType?: string; take?: number }) {
    return this.prisma.auditLog.findMany({
      where: params.entityType ? { entityType: params.entityType } : undefined,
      orderBy: { createdAt: "desc" },
      take: Math.min(params.take ?? 100, 500),
      include: { actor: { select: { id: true, name: true, phone: true } } },
    });
  }
}
