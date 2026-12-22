import type { Prisma, PrismaClient } from "@prisma/client";

export class RbacAuditLogsRepository {
  constructor(private readonly client: PrismaClient) {}

  buildAuditLogWhere(params: {
    module?: string;
    action?: string;
    actor?: string;
    search?: string;
    dateFrom?: Date;
    dateTo?: Date;
  }): Prisma.AuditLogWhereInput {
    const andClauses: Prisma.AuditLogWhereInput[] = [];

    if (params.module) {
      andClauses.push({ module: params.module });
    }
    if (params.action) {
      andClauses.push({ action: { contains: params.action } });
    }
    if (params.actor) {
      andClauses.push({
        OR: [{ actorName: { contains: params.actor } }, { actorEmail: { contains: params.actor } }],
      });
    }
    if (params.search) {
      andClauses.push({
        OR: [
          { actorName: { contains: params.search } },
          { actorEmail: { contains: params.search } },
          { action: { contains: params.search } },
          { targetRef: { contains: params.search } },
          { reason: { contains: params.search } },
        ],
      });
    }
    if (params.dateFrom || params.dateTo) {
      andClauses.push({
        createdAt: {
          ...(params.dateFrom ? { gte: params.dateFrom } : {}),
          ...(params.dateTo ? { lte: params.dateTo } : {}),
        },
      });
    }

    return andClauses.length > 0 ? { AND: andClauses } : {};
  }

  async listAuditLogs(params: {
    where: Prisma.AuditLogWhereInput;
    skip: number;
    take: number;
  }) {
    const [items, total] = await this.client.$transaction([
      this.client.auditLog.findMany({
        where: params.where,
        orderBy: [{ createdAt: "desc" }],
        skip: params.skip,
        take: params.take,
      }),
      this.client.auditLog.count({ where: params.where }),
    ]);

    return { items, total };
  }

  async listAuditLogsForExport(where: Prisma.AuditLogWhereInput, limit = 5000) {
    return this.client.auditLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      take: limit,
    });
  }
}
