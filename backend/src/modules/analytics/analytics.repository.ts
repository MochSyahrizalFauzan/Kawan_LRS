import type { Prisma, PrismaClient } from "@prisma/client";
import {
  buildSurveyCsiWhereClause,
  normalizeCsiFilter,
  type CsiFilterParams,
} from "../../core/csi-engine/index.js";
import { prisma as defaultPrisma } from "../../core/prisma.js";

function buildComplaintFilterWhere(rawFilter: CsiFilterParams): Prisma.ComplaintWhereInput {
  const filter = normalizeCsiFilter(rawFilter);
  const andClauses: Prisma.ComplaintWhereInput[] = [];

  if (filter.projectId === "GENERAL") {
    andClauses.push({ projectId: null });
  } else if (filter.projectId) {
    andClauses.push({ projectId: filter.projectId });
  }

  if (filter.fromYear !== null && filter.toYear !== null) {
    const fromMonth = filter.fromMonth ?? 1;
    const toMonth = filter.toMonth ?? 12;

    if (filter.fromYear === filter.toYear) {
      andClauses.push({
        periodYear: filter.fromYear,
        periodMonth: { gte: fromMonth, lte: toMonth },
      });
    } else {
      const branches: Prisma.ComplaintWhereInput[] = [
        { periodYear: filter.fromYear, periodMonth: { gte: fromMonth } },
        { periodYear: filter.toYear, periodMonth: { lte: toMonth } },
      ];
      if (filter.toYear - filter.fromYear > 1) {
        branches.push({ periodYear: { gt: filter.fromYear, lt: filter.toYear } });
      }
      andClauses.push({ OR: branches });
    }
  }

  return andClauses.length > 0 ? { AND: andClauses } : {};
}

/**
 * MOD-02 Repository — Read-Only Aggregate untuk Dashboard Eksekutif, Tren CSI,
 * Progres Proyek, Ringkasan Keluhan/SLA, dan Ekspor Laporan.
 */
export class AnalyticsRepository {
  readonly moduleCode = "MOD-02";

  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  async getTargetCsiPct(): Promise<number> {
    const setting = await this.db.systemSetting.findUnique({
      where: { key: "csi.target_pct" },
      select: { value: true },
    });
    const parsed = setting ? Number.parseFloat(setting.value) : 80.0;
    return Number.isFinite(parsed) && parsed > 0 && parsed <= 100 ? parsed : 80.0;
  }

  async getComplaintSlaBrief(filter: CsiFilterParams) {
    const where = buildComplaintFilterWhere(filter);
    const now = new Date();

    const [total, open, inProgress, resolved, slaBreached] = await Promise.all([
      this.db.complaint.count({ where }),
      this.db.complaint.count({ where: { AND: [where, { status: "OPEN" }] } }),
      this.db.complaint.count({ where: { AND: [where, { status: "IN_PROGRESS" }] } }),
      this.db.complaint.count({ where: { AND: [where, { status: "RESOLVED" }] } }),
      this.db.complaint.count({
        where: {
          AND: [
            where,
            { status: { in: ["OPEN", "IN_PROGRESS"] } },
            { slaDueAt: { lt: now } },
          ],
        },
      }),
    ]);

    return { total, open, inProgress, resolved, slaBreached };
  }

  async listSurveysForMonthlyTrend(filter: CsiFilterParams) {
    const where = buildSurveyCsiWhereClause(filter);
    return this.db.surveyResponse.findMany({
      where,
      select: {
        periodYear: true,
        periodMonth: true,
        answers: {
          select: {
            indicatorCode: true,
            importanceScore: true,
            satisfactionScore: true,
          },
        },
      },
      orderBy: [{ periodYear: "asc" }, { periodMonth: "asc" }],
    });
  }

  async listProjectProgressRaw(filter: CsiFilterParams) {
    const norm = normalizeCsiFilter(filter);
    const surveyWhere = buildSurveyCsiWhereClause({
      category: norm.category,
      fromYear: norm.fromYear,
      fromMonth: norm.fromMonth,
      toYear: norm.toYear,
      toMonth: norm.toMonth,
    });

    const projectWhere: Prisma.ProjectWhereInput =
      norm.projectId && norm.projectId !== "GENERAL"
        ? { id: norm.projectId }
        : { status: { in: ["ACTIVE", "COMPLETED"] } };

    return this.db.project.findMany({
      where: projectWhere,
      orderBy: [{ status: "asc" }, { name: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        clientName: true,
        status: true,
        targetRespondentCount: true,
        surveyResponses: {
          where: surveyWhere,
          select: {
            id: true,
            hasLowScore: true,
            answers: {
              select: {
                indicatorCode: true,
                importanceScore: true,
                satisfactionScore: true,
              },
            },
          },
        },
      },
    });
  }

  async findProjectLabelById(projectId: string): Promise<string | null> {
    const p = await this.db.project.findUnique({
      where: { id: projectId },
      select: { code: true, name: true },
    });
    return p ? `[${p.code}] ${p.name}` : null;
  }

  async listSurveysForExport(filter: CsiFilterParams) {
    const where = buildSurveyCsiWhereClause(filter);
    return this.db.surveyResponse.findMany({
      where,
      orderBy: [{ submittedAt: "desc" }],
      include: {
        answers: {
          orderBy: { indicatorCode: "asc" },
        },
      },
    });
  }

  async listComplaintsForExport(filter: CsiFilterParams) {
    const where = buildComplaintFilterWhere(filter);
    return this.db.complaint.findMany({
      where,
      orderBy: [{ submittedAt: "desc" }],
    });
  }
}
