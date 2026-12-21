import {
  COMPLAINT_SLA_HOURS,
  type ComplaintExportQuery,
  type ListComplaintsQuery,
} from "@kawan-lrs/shared";
import {
  ComplaintSource,
  ComplaintStatus,
  ImportBatchType,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
import { prisma as defaultPrisma } from "../../core/prisma.js";

const NEAR_BREACH_WINDOW_MS = 12 * 60 * 60 * 1000;

type BaseComplaintFilter = Pick<
  ListComplaintsQuery,
  | "search"
  | "projectId"
  | "complaintType"
  | "urgency"
  | "fromYear"
  | "fromMonth"
  | "toYear"
  | "toMonth"
>;

function buildBaseWhereClause(filter: BaseComplaintFilter): Prisma.ComplaintWhereInput {
  const andClauses: Prisma.ComplaintWhereInput[] = [];

  if (filter.projectId === "GENERAL") {
    andClauses.push({ projectId: null });
  } else if (filter.projectId) {
    andClauses.push({ projectId: filter.projectId });
  }

  if (filter.complaintType) {
    andClauses.push({ complaintType: filter.complaintType });
  }

  if (filter.urgency) {
    andClauses.push({ urgency: filter.urgency });
  }

  if (filter.search && filter.search.trim().length > 0) {
    const q = filter.search.trim();
    andClauses.push({
      OR: [
        { ticketNo: { contains: q } },
        { title: { contains: q } },
        { description: { contains: q } },
        { projectNameSnapshot: { contains: q } },
        { projectCodeSnapshot: { contains: q } },
        { reporterName: { contains: q } },
        { reporterCompany: { contains: q } },
        { picName: { contains: q } },
      ],
    });
  }

  const fromYear = filter.fromYear ?? filter.toYear;
  const toYear = filter.toYear ?? filter.fromYear;
  if (fromYear !== undefined && toYear !== undefined) {
    const fromMonth = filter.fromMonth ?? 1;
    const toMonth = filter.toMonth ?? 12;

    if (fromYear === toYear) {
      andClauses.push({
        periodYear: fromYear,
        periodMonth: { gte: fromMonth, lte: toMonth },
      });
    } else {
      const branches: Prisma.ComplaintWhereInput[] = [
        { periodYear: fromYear, periodMonth: { gte: fromMonth } },
        { periodYear: toYear, periodMonth: { lte: toMonth } },
      ];
      if (toYear - fromYear > 1) {
        branches.push({ periodYear: { gt: fromYear, lt: toYear } });
      }
      andClauses.push({ OR: branches });
    }
  }

  return andClauses.length > 0 ? { AND: andClauses } : {};
}

function buildFullWhereClause(
  filter: BaseComplaintFilter & {
    readonly status?: ListComplaintsQuery["status"];
    readonly slaState?: ListComplaintsQuery["slaState"];
  },
  now: Date,
): Prisma.ComplaintWhereInput {
  const andClauses: Prisma.ComplaintWhereInput[] = [];
  const base = buildBaseWhereClause(filter);
  if (Object.keys(base).length > 0) {
    andClauses.push(base);
  }

  if (filter.status) {
    andClauses.push({ status: filter.status });
  }

  const nearThreshold = new Date(now.getTime() + NEAR_BREACH_WINDOW_MS);
  if (filter.slaState === "BREACHED") {
    andClauses.push({
      status: { in: [ComplaintStatus.OPEN, ComplaintStatus.IN_PROGRESS] },
      slaDueAt: { lt: now },
    });
  } else if (filter.slaState === "NEAR_BREACH") {
    andClauses.push({
      status: { in: [ComplaintStatus.OPEN, ComplaintStatus.IN_PROGRESS] },
      slaDueAt: { gte: now, lte: nearThreshold },
    });
  } else if (filter.slaState === "ON_TRACK") {
    andClauses.push({
      status: { in: [ComplaintStatus.OPEN, ComplaintStatus.IN_PROGRESS] },
      slaDueAt: { gt: nearThreshold },
    });
  }

  return andClauses.length > 0 ? { AND: andClauses } : {};
}

/**
 * MOD-04 Repository — Akses data Prisma untuk Keluhan, Lampiran, SLA 48 Jam & Import Keluhan.
 */
export class ComplaintsRepository {
  readonly moduleCode = "MOD-04";

  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  async getConfiguredSlaHours(): Promise<number> {
    const setting = await this.db.systemSetting.findUnique({
      where: { key: "complaint.sla_hours" },
      select: { value: true },
    });
    const parsed = setting ? Number.parseInt(setting.value, 10) : COMPLAINT_SLA_HOURS;
    return Number.isInteger(parsed) && parsed >= 1 && parsed <= 720 ? parsed : COMPLAINT_SLA_HOURS;
  }

  async listComplaints(query: ListComplaintsQuery, now: Date = new Date()) {
    const baseWhere = buildBaseWhereClause(query);
    const fullWhere = buildFullWhereClause(query, now);
    const skip = (query.page - 1) * query.pageSize;
    const nearThreshold = new Date(now.getTime() + NEAR_BREACH_WINDOW_MS);

    const [
      total,
      rows,
      totalAll,
      openCount,
      inProgressCount,
      resolvedCount,
      slaBreached,
      slaNearBreach,
      slaOnTrack,
    ] = await Promise.all([
      this.db.complaint.count({ where: fullWhere }),
      this.db.complaint.findMany({
        where: fullWhere,
        orderBy: [{ submittedAt: "desc" }],
        skip,
        take: query.pageSize,
        include: {
          importBatch: { select: { batchCode: true } },
          _count: { select: { attachments: true } },
        },
      }),
      this.db.complaint.count({ where: baseWhere }),
      this.db.complaint.count({ where: { AND: [baseWhere, { status: ComplaintStatus.OPEN }] } }),
      this.db.complaint.count({ where: { AND: [baseWhere, { status: ComplaintStatus.IN_PROGRESS }] } }),
      this.db.complaint.count({ where: { AND: [baseWhere, { status: ComplaintStatus.RESOLVED }] } }),
      this.db.complaint.count({
        where: {
          AND: [
            baseWhere,
            { status: { in: [ComplaintStatus.OPEN, ComplaintStatus.IN_PROGRESS] } },
            { slaDueAt: { lt: now } },
          ],
        },
      }),
      this.db.complaint.count({
        where: {
          AND: [
            baseWhere,
            { status: { in: [ComplaintStatus.OPEN, ComplaintStatus.IN_PROGRESS] } },
            { slaDueAt: { gte: now, lte: nearThreshold } },
          ],
        },
      }),
      this.db.complaint.count({
        where: {
          AND: [
            baseWhere,
            { status: { in: [ComplaintStatus.OPEN, ComplaintStatus.IN_PROGRESS] } },
            { slaDueAt: { gt: nearThreshold } },
          ],
        },
      }),
    ]);

    return {
      total,
      rows,
      summary: {
        total: totalAll,
        open: openCount,
        inProgress: inProgressCount,
        resolved: resolvedCount,
        slaOnTrack,
        slaNearBreach,
        slaBreached,
      },
    };
  }

  async findComplaintById(id: string) {
    return this.db.complaint.findUnique({
      where: { id },
      include: {
        importBatch: { select: { batchCode: true } },
        attachments: {
          orderBy: [{ createdAt: "asc" }],
        },
        _count: { select: { attachments: true } },
      },
    });
  }

  async findAttachmentById(complaintId: string, attachmentId: string) {
    return this.db.complaintAttachment.findFirst({
      where: {
        id: attachmentId,
        complaintId,
      },
    });
  }

  async listComplaintsForExport(query: ComplaintExportQuery, now: Date = new Date()) {
    const where = buildFullWhereClause(query, now);
    return this.db.complaint.findMany({
      where,
      orderBy: [{ submittedAt: "desc" }],
      take: 10_000,
    });
  }

  async listExistingComplaintsForDedup(excludeExcelImport: boolean) {
    return this.db.complaint.findMany({
      where: excludeExcelImport
        ? {
            source: { not: ComplaintSource.EXCEL_IMPORT },
          }
        : undefined,
      select: {
        projectNameSnapshot: true,
        description: true,
        periodYear: true,
      },
    });
  }

  async listComplaintImportBatches() {
    return this.db.importBatch.findMany({
      where: { type: ImportBatchType.COMPLAINT },
      orderBy: [{ createdAt: "desc" }],
      take: 50,
      include: {
        createdBy: { select: { fullName: true } },
      },
    });
  }

  async findImportBatchById(id: string) {
    return this.db.importBatch.findUnique({
      where: { id },
      select: {
        id: true,
        batchCode: true,
        type: true,
        status: true,
      },
    });
  }

  async listUnreadForBell(limit: number = 15) {
    const [unreadCount, rows] = await Promise.all([
      this.db.complaint.count({ where: { isRead: false } }),
      this.db.complaint.findMany({
        where: { isRead: false },
        orderBy: [{ submittedAt: "desc" }],
        take: Math.max(1, Math.min(50, limit)),
        select: {
          id: true,
          ticketNo: true,
          title: true,
          projectNameSnapshot: true,
          complaintType: true,
          urgency: true,
          status: true,
          slaDueAt: true,
          submittedAt: true,
        },
      }),
    ]);

    return { unreadCount, rows };
  }

  async markAsRead(complaintId?: string): Promise<number> {
    const res = await this.db.complaint.updateMany({
      where: complaintId ? { id: complaintId, isRead: false } : { isRead: false },
      data: { isRead: true },
    });
    return res.count;
  }
}
