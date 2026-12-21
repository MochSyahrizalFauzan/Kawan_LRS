import type {
  AnalyticsExportQuery,
  AnalyticsFilterQuery,
  CsiMatrixResponse,
  ExecutiveDashboardResponse,
  MonthlyCsiTrendPoint,
  ProjectSurveyProgressItem,
} from "@kawan-lrs/shared";
import type { PrismaClient } from "@prisma/client";
import { getWibTimestampParts, writeAuditLog } from "../../core/auth-security/index.js";
import {
  calculateCsiMatrix,
  getCsiAnalytics,
  type CsiFilterParams,
} from "../../core/csi-engine/index.js";
import {
  exportCombinedReportXlsx,
  exportCsiMatrixToCsv,
  exportCsiMatrixToXlsx,
  exportExecutiveReportToPdf,
  exportSurveysToCsv,
  exportSurveysToXlsx,
} from "../../core/excel-report/index.js";
import { prisma as defaultPrisma } from "../../core/prisma.js";
import { AnalyticsRepository } from "./analytics.repository.js";

const MONTH_SHORT_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

export class AnalyticsError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "AnalyticsError";
    this.status = status;
    this.code = code;
  }
}

export interface AnalyticsActorContext {
  readonly userId: string | null;
  readonly fullName: string;
  readonly email: string | null;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
}

function toCsiFilter(query: AnalyticsFilterQuery): CsiFilterParams {
  return {
    projectId: query.projectId ?? null,
    category: query.category ?? null,
    fromYear: query.fromYear ?? null,
    fromMonth: query.fromMonth ?? null,
    toYear: query.toYear ?? null,
    toMonth: query.toMonth ?? null,
  };
}

function formatPeriodLabel(filter: ExecutiveDashboardResponse["filter"]): string {
  if (!filter.fromYear || !filter.toYear) {
    return "Semua Periode (WIB)";
  }
  const fm = MONTH_SHORT_ID[(filter.fromMonth ?? 1) - 1] ?? "Jan";
  const tm = MONTH_SHORT_ID[(filter.toMonth ?? 12) - 1] ?? "Des";
  return `${fm} ${filter.fromYear} - ${tm} ${filter.toYear}`;
}

function formatWibStamp(date: Date = new Date()): string {
  const p = getWibTimestampParts(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hours)}:${pad(p.minutes)} WIB`;
}

/**
 * MOD-02 Service — Dashboard Eksekutif, Gauge CSI, Tren Bulanan, Progres Proyek & Ekspor Laporan.
 */
export class AnalyticsService {
  constructor(
    private readonly repository: AnalyticsRepository = new AnalyticsRepository(),
    private readonly db: PrismaClient = defaultPrisma,
  ) {}

  getModuleMetadata(): { moduleCode: string; status: "active" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "active",
    };
  }

  async getExecutiveDashboard(query: AnalyticsFilterQuery): Promise<ExecutiveDashboardResponse> {
    const filter = toCsiFilter(query);

    const [csi, targetCsiPct, complaints, trendRaw, progressRaw] = await Promise.all([
      getCsiAnalytics(filter, { prismaClient: this.db }),
      this.repository.getTargetCsiPct(),
      this.repository.getComplaintSlaBrief(filter),
      this.repository.listSurveysForMonthlyTrend(filter),
      this.repository.listProjectProgressRaw(filter),
    ]);

    // Hitung tren CSI bulanan kronologis
    const monthBuckets = new Map<
      string,
      { year: number; month: number; rows: Array<{ answers: (typeof trendRaw)[number]["answers"] }> }
    >();

    for (const row of trendRaw) {
      const key = `${row.periodYear}-${String(row.periodMonth).padStart(2, "0")}`;
      const existing = monthBuckets.get(key) ?? {
        year: row.periodYear,
        month: row.periodMonth,
        rows: [],
      };
      existing.rows.push({ answers: row.answers });
      monthBuckets.set(key, existing);
    }

    const monthlyTrend: MonthlyCsiTrendPoint[] = [...monthBuckets.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, bucket]) => {
        const m = calculateCsiMatrix(bucket.rows);
        const mShort = MONTH_SHORT_ID[bucket.month - 1] ?? String(bucket.month);
        return {
          year: bucket.year,
          month: bucket.month,
          label: `${mShort} ${bucket.year}`,
          respondentCount: bucket.rows.length,
          csiPct: Number(m.csiTotal.toFixed(2)),
          avgI: Number(m.avgI.toFixed(2)),
          avgS: Number(m.avgS.toFixed(2)),
        };
      });

    // Progres survei per proyek
    const projectProgress: ProjectSurveyProgressItem[] = progressRaw.map((proj) => {
      const respondentCount = proj.surveyResponses.length;
      const lowScoreResponseCount = proj.surveyResponses.filter((r) => r.hasLowScore).length;
      const progressPct = Math.min(
        100,
        Number(((respondentCount / Math.max(1, proj.targetRespondentCount)) * 100).toFixed(1)),
      );
      let csiTotal: number | null = null;
      if (respondentCount > 0) {
        const m = calculateCsiMatrix(proj.surveyResponses.map((r) => ({ answers: r.answers })));
        csiTotal = m.hasData ? Number(m.csiTotal.toFixed(2)) : null;
      }
      return {
        projectId: proj.id,
        code: proj.code,
        name: proj.name,
        clientName: proj.clientName,
        status: proj.status,
        targetRespondentCount: proj.targetRespondentCount,
        respondentCount,
        progressPct,
        lowScoreResponseCount,
        csiTotal,
      };
    });

    return {
      filter: csi.filter,
      cacheStatus: csi.cacheStatus,
      targetCsiPct,
      kpi: {
        totalRespondents: csi.matrix.respondentCount,
        lowScoreResponseCount: csi.matrix.lowScoreResponseCount,
        csiTotalPct: Number(csi.matrix.csiTotal.toFixed(2)),
        predicate: csi.matrix.predicate,
        avgI: Number(csi.matrix.avgI.toFixed(2)),
        avgS: Number(csi.matrix.avgS.toFixed(2)),
        ratedProjectCount: csi.byProject.filter((p) => p.hasData).length,
        complaints,
      },
      byCategory: csi.byCategory,
      byProject: csi.byProject,
      monthlyTrend,
      projectProgress,
      matrix: csi.matrix,
      generatedAtWib: formatWibStamp(),
    };
  }

  async getCsiMatrix(query: AnalyticsFilterQuery): Promise<CsiMatrixResponse> {
    const filter = toCsiFilter(query);
    const [csi, targetCsiPct] = await Promise.all([
      getCsiAnalytics(filter, { prismaClient: this.db }),
      this.repository.getTargetCsiPct(),
    ]);

    return {
      filter: csi.filter,
      cacheStatus: csi.cacheStatus,
      targetCsiPct,
      matrix: csi.matrix,
      byCategory: csi.byCategory,
      byProject: csi.byProject,
    };
  }

  async exportReport(
    query: AnalyticsExportQuery,
    actor: AnalyticsActorContext,
  ): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
    const filter = toCsiFilter(query);
    const [csi, targetCsiPct, surveys, complaints, complaintBrief] = await Promise.all([
      getCsiAnalytics(filter, { prismaClient: this.db }),
      this.repository.getTargetCsiPct(),
      this.repository.listSurveysForExport(filter),
      query.scope === "summary" ? this.repository.listComplaintsForExport(filter) : Promise.resolve([]),
      this.repository.getComplaintSlaBrief(filter),
    ]);

    // Aturan SDLC Viewer Manajemen: blokir unduhan berkas kosong saat filter menghasilkan 0 data
    const isEmpty =
      query.scope === "summary"
        ? csi.matrix.respondentCount === 0 && complaints.length === 0
        : csi.matrix.respondentCount === 0;

    if (isEmpty) {
      throw new AnalyticsError(
        404,
        "EMPTY_EXPORT_DATA",
        "Tidak ada data pada filter proyek/periode aktif. Unduhan dibatalkan untuk mencegah berkas laporan kosong.",
      );
    }

    const wib = getWibTimestampParts(new Date());
    const pad = (n: number) => String(n).padStart(2, "0");
    const dateSlug = `${wib.year}${pad(wib.month)}${pad(wib.day)}`;

    let projectLabel = "Semua Proyek";
    if (csi.filter.projectId === "GENERAL") {
      projectLabel = "Survei Umum (Non-Kontrak)";
    } else if (csi.filter.projectId) {
      projectLabel = (await this.repository.findProjectLabelById(csi.filter.projectId)) ?? csi.filter.projectId;
    }
    const periodLabel = formatPeriodLabel(csi.filter);

    let buffer: Buffer;
    let contentType: string;
    let filename: string;

    if (query.format === "pdf") {
      buffer = exportExecutiveReportToPdf({
        csiSummary: csi,
        targetCsiPct,
        periodLabel,
        projectLabel,
        complaints: complaintBrief,
      });
      contentType = "application/pdf";
      filename = `KAWAN-LRS-Laporan-CSI-${dateSlug}.pdf`;
    } else if (query.format === "csv") {
      const csvString =
        query.scope === "surveys" ? exportSurveysToCsv(surveys) : exportCsiMatrixToCsv(csi);
      buffer = Buffer.from(csvString, "utf8");
      contentType = "text/csv; charset=utf-8";
      filename = `KAWAN-LRS-${query.scope === "surveys" ? "Survei" : "Matriks-CSI"}-${dateSlug}.csv`;
    } else {
      if (query.scope === "surveys") {
        buffer = await exportSurveysToXlsx(surveys);
        filename = `KAWAN-LRS-Data-Survei-${dateSlug}.xlsx`;
      } else if (query.scope === "csi_matrix") {
        buffer = await exportCsiMatrixToXlsx(csi);
        filename = `KAWAN-LRS-Matriks-CSI-${dateSlug}.xlsx`;
      } else {
        buffer = await exportCombinedReportXlsx({
          csiSummary: csi,
          surveys,
          complaints,
        });
        filename = `KAWAN-LRS-Laporan-Evaluasi-${dateSlug}.xlsx`;
      }
      contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    }

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "EXPORT",
        action: "ANALYTICS_EXPORT",
        targetType: "AnalyticsReport",
        targetRef: filename,
        afterPayload: {
          format: query.format,
          scope: query.scope,
          projectLabel,
          periodLabel,
          respondentCount: csi.matrix.respondentCount,
          complaintCount: complaints.length,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return { buffer, contentType, filename };
  }
}
