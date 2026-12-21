import type { ListSurveysQuery } from "@kawan-lrs/shared";
import { ImportBatchType, SurveySource, type Prisma, type PrismaClient } from "@prisma/client";
import { buildSurveyCsiWhereClause } from "../../core/csi-engine/index.js";
import { prisma as defaultPrisma } from "../../core/prisma.js";

/**
 * MOD-03 Repository — Data Survei Kepuasan, Progres Proyek, dan Riwayat Batch Impor Survei.
 */
export class SurveysRepository {
  readonly moduleCode = "MOD-03";

  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  async listSurveys(query: ListSurveysQuery) {
    const periodAndProjectWhere = buildSurveyCsiWhereClause({
      projectId: query.projectId,
      category: query.category,
      fromYear: query.fromYear,
      fromMonth: query.fromMonth,
      toYear: query.toYear,
      toMonth: query.toMonth,
    });

    const andClauses: Prisma.SurveyResponseWhereInput[] = [];
    if (Object.keys(periodAndProjectWhere).length > 0) {
      andClauses.push(periodAndProjectWhere);
    }

    if (query.source) {
      andClauses.push({ source: query.source as SurveySource });
    }

    if (query.onlyLowScore) {
      andClauses.push({ hasLowScore: true });
    }

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      andClauses.push({
        OR: [
          { referenceNo: { contains: q } },
          { clientName: { contains: q } },
          { clientInstitution: { contains: q } },
          { projectNameSnapshot: { contains: q } },
          { projectCodeSnapshot: { contains: q } },
          { accompanyingPersonnelName: { contains: q } },
        ],
      });
    }

    const where: Prisma.SurveyResponseWhereInput = andClauses.length > 0 ? { AND: andClauses } : {};
    const skip = (query.page - 1) * query.pageSize;

    const [total, lowScoreTotal, items] = await Promise.all([
      this.db.surveyResponse.count({ where }),
      this.db.surveyResponse.count({
        where: {
          AND: [...andClauses, { hasLowScore: true }],
        },
      }),
      this.db.surveyResponse.findMany({
        where,
        orderBy: [{ submittedAt: "desc" }],
        skip,
        take: query.pageSize,
        include: {
          answers: {
            select: {
              indicatorCode: true,
              importanceScore: true,
              satisfactionScore: true,
              lowScoreReason: true,
            },
            orderBy: { indicatorCode: "asc" },
          },
          importBatch: {
            select: { batchCode: true },
          },
        },
      }),
    ]);

    return { total, lowScoreTotal, items };
  }

  async findSurveyById(id: string) {
    return this.db.surveyResponse.findUnique({
      where: { id },
      include: {
        answers: {
          orderBy: { indicatorCode: "asc" },
        },
        qrLink: {
          select: {
            qrCodeLabel: true,
            shortCode: true,
          },
        },
        importBatch: {
          select: {
            batchCode: true,
          },
        },
      },
    });
  }

  async updateSurveyMetadata(id: string, data: Prisma.SurveyResponseUncheckedUpdateInput) {
    return this.db.surveyResponse.update({
      where: { id },
      data,
      include: {
        answers: {
          orderBy: { indicatorCode: "asc" },
        },
        qrLink: {
          select: {
            qrCodeLabel: true,
            shortCode: true,
          },
        },
        importBatch: {
          select: {
            batchCode: true,
          },
        },
      },
    });
  }

  async listActiveProjectProgressRaw() {
    return this.db.project.findMany({
      where: { status: { in: ["ACTIVE", "COMPLETED"] } },
      orderBy: [{ status: "asc" }, { name: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        clientName: true,
        status: true,
        targetRespondentCount: true,
        surveyResponses: {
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

  async listExistingSurveysForDedup(excludeExcelImport: boolean) {
    return this.db.surveyResponse.findMany({
      where: excludeExcelImport
        ? {
            source: { not: SurveySource.EXCEL_IMPORT },
          }
        : undefined,
      select: {
        clientName: true,
        projectNameSnapshot: true,
        category: true,
        submittedAt: true,
        periodYear: true,
        periodMonth: true,
        datePrecision: true,
      },
    });
  }

  async listSurveyImportBatches() {
    return this.db.importBatch.findMany({
      where: { type: ImportBatchType.SURVEY },
      orderBy: [{ createdAt: "desc" }],
      take: 50,
      include: {
        createdBy: {
          select: { fullName: true },
        },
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
      this.db.surveyResponse.count({ where: { isRead: false } }),
      this.db.surveyResponse.findMany({
        where: { isRead: false },
        orderBy: [{ submittedAt: "desc" }],
        take: Math.max(1, Math.min(50, limit)),
        select: {
          id: true,
          referenceNo: true,
          category: true,
          clientName: true,
          projectNameSnapshot: true,
          hasLowScore: true,
          submittedAt: true,
        },
      }),
    ]);

    return { unreadCount, rows };
  }

  async markAsRead(surveyId?: string): Promise<number> {
    const res = await this.db.surveyResponse.updateMany({
      where: surveyId ? { id: surveyId, isRead: false } : { isRead: false },
      data: { isRead: true },
    });
    return res.count;
  }
}
