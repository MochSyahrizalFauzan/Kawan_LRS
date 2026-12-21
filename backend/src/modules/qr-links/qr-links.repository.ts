import type { QrComputedStatus } from "@kawan-lrs/shared";
import type {
  Prisma,
  PrismaClient,
  QrLinkType,
  QrVisitStatus,
} from "@prisma/client";
import { prisma as defaultPrisma } from "../../core/prisma.js";

export interface QrLinkListRepoParams {
  readonly search?: string;
  readonly type?: QrLinkType;
  readonly projectId?: string | null;
  readonly status?: QrComputedStatus;
  readonly page: number;
  readonly pageSize: number;
}

export interface QrScanLogListRepoParams {
  readonly qrLinkId: string;
  readonly status?: QrVisitStatus;
  readonly page: number;
  readonly pageSize: number;
}

const QR_LINK_INCLUDE = {
  project: {
    select: {
      id: true,
      code: true,
      name: true,
      clientName: true,
      status: true,
    },
  },
  personnel: {
    select: {
      id: true,
      name: true,
      division: true,
    },
  },
} satisfies Prisma.QrLinkInclude;

export type QrLinkWithRelations = Prisma.QrLinkGetPayload<{
  include: typeof QR_LINK_INCLUDE;
}>;

/**
 * MOD-05 Repository — Generator QR Code & Tracking Kunjungan (`qr_links`, `qr_scan_logs`).
 */
export class QrLinksRepository {
  readonly moduleCode = "MOD-05";

  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  async listQrLinks(params: QrLinkListRepoParams) {
    const now = new Date();
    const andFilters: Prisma.QrLinkWhereInput[] = [];

    if (params.type) {
      andFilters.push({ type: params.type });
    }
    if (params.projectId) {
      andFilters.push({ projectId: params.projectId });
    }

    if (params.status === "REVOKED") {
      andFilters.push({ revokedAt: { not: null } });
    } else if (params.status === "EXPIRED") {
      andFilters.push({
        revokedAt: null,
        expiresAt: { not: null, lte: now },
      });
    } else if (params.status === "ACTIVE") {
      andFilters.push({
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      });
    }

    if (params.search && params.search.trim().length > 0) {
      const q = params.search.trim();
      andFilters.push({
        OR: [
          { shortCode: { contains: q } },
          { qrCodeLabel: { contains: q } },
          { title: { contains: q } },
          { project: { name: { contains: q } } },
          { project: { code: { contains: q } } },
          { personnel: { name: { contains: q } } },
        ],
      });
    }

    const where: Prisma.QrLinkWhereInput = andFilters.length > 0 ? { AND: andFilters } : {};
    const skip = (params.page - 1) * params.pageSize;

    const [total, items, aggregate, activeLinks] = await Promise.all([
      this.db.qrLink.count({ where }),
      this.db.qrLink.findMany({
        where,
        include: QR_LINK_INCLUDE,
        orderBy: [{ createdAt: "desc" }],
        skip,
        take: params.pageSize,
      }),
      this.db.qrLink.aggregate({
        _count: { _all: true },
        _sum: { openCount: true, submitCount: true },
      }),
      this.db.qrLink.count({
        where: {
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      }),
    ]);

    return {
      total,
      items,
      summary: {
        totalLinks: aggregate._count._all,
        activeLinks,
        totalOpened: aggregate._sum.openCount ?? 0,
        totalSubmitted: aggregate._sum.submitCount ?? 0,
      },
    };
  }

  async findById(id: string): Promise<QrLinkWithRelations | null> {
    return this.db.qrLink.findUnique({
      where: { id },
      include: QR_LINK_INCLUDE,
    });
  }

  async findByShortCode(shortCode: string): Promise<QrLinkWithRelations | null> {
    return this.db.qrLink.findUnique({
      where: { shortCode },
      include: QR_LINK_INCLUDE,
    });
  }

  async findByQrCodeLabel(qrCodeLabel: string) {
    return this.db.qrLink.findUnique({
      where: { qrCodeLabel },
      select: { id: true },
    });
  }

  async createQrLink(data: Prisma.QrLinkUncheckedCreateInput): Promise<QrLinkWithRelations> {
    return this.db.qrLink.create({
      data,
      include: QR_LINK_INCLUDE,
    });
  }

  async revokeQrLink(id: string, revokedAt: Date, revokedReason: string): Promise<QrLinkWithRelations> {
    return this.db.qrLink.update({
      where: { id },
      data: {
        revokedAt,
        revokedReason,
      },
      include: QR_LINK_INCLUDE,
    });
  }

  async deleteQrLink(id: string) {
    return this.db.qrLink.delete({ where: { id } });
  }

  async listScanLogs(params: QrScanLogListRepoParams) {
    const where: Prisma.QrScanLogWhereInput = {
      qrLinkId: params.qrLinkId,
      ...(params.status ? { status: params.status } : {}),
    };
    const skip = (params.page - 1) * params.pageSize;

    const [total, items] = await Promise.all([
      this.db.qrScanLog.count({ where }),
      this.db.qrScanLog.findMany({
        where,
        orderBy: [{ openedAt: "desc" }],
        skip,
        take: params.pageSize,
      }),
    ]);

    return { total, items };
  }

  async recordPublicVisitTransaction(input: {
    readonly qrLinkId: string;
    readonly visitCode: string;
    readonly deviceType: string;
    readonly userAgent: string | null;
    readonly ipHash: string | null;
    readonly openedAt: Date;
  }) {
    return this.db.$transaction(async (tx) => {
      const scanLog = await tx.qrScanLog.create({
        data: {
          visitCode: input.visitCode,
          qrLinkId: input.qrLinkId,
          status: "OPENED",
          deviceType: input.deviceType,
          userAgent: input.userAgent,
          ipHash: input.ipHash,
          openedAt: input.openedAt,
        },
      });

      const updatedQr = await tx.qrLink.update({
        where: { id: input.qrLinkId },
        data: {
          openCount: { increment: 1 },
          lastOpenedAt: input.openedAt,
          lastDevice: input.deviceType,
        },
        include: QR_LINK_INCLUDE,
      });

      return { scanLog, qrLink: updatedQr };
    });
  }

  async markVisitSubmittedTransaction(input: {
    readonly visitCode: string;
    readonly surveyResponseId?: string | null;
    readonly submittedAt: Date;
  }): Promise<{ updated: boolean; qrLinkId: string | null; durationSeconds: number | null }> {
    return this.db.$transaction(async (tx) => {
      const existing = await tx.qrScanLog.findUnique({
        where: { visitCode: input.visitCode },
      });

      if (!existing) {
        return { updated: false, qrLinkId: null, durationSeconds: null };
      }

      // Idempoten: jika sudah pernah ditandai SUBMITTED, jangan gandakan `submitCount`
      if (existing.status === "SUBMITTED") {
        return {
          updated: false,
          qrLinkId: existing.qrLinkId,
          durationSeconds: existing.durationSeconds,
        };
      }

      const durationSeconds = Math.max(
        0,
        Math.round((input.submittedAt.getTime() - existing.openedAt.getTime()) / 1000),
      );

      await tx.qrScanLog.update({
        where: { id: existing.id },
        data: {
          status: "SUBMITTED",
          submittedAt: input.submittedAt,
          durationSeconds,
          ...(input.surveyResponseId ? { surveyResponseId: input.surveyResponseId } : {}),
        },
      });

      await tx.qrLink.update({
        where: { id: existing.qrLinkId },
        data: {
          submitCount: { increment: 1 },
          lastSubmittedAt: input.submittedAt,
        },
      });

      return {
        updated: true,
        qrLinkId: existing.qrLinkId,
        durationSeconds,
      };
    });
  }
}
