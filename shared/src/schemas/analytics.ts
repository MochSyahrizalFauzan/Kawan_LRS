import { z } from "zod";

const OptionalYearSchema = z
  .union([z.coerce.number().int().min(2000).max(2100), z.literal(""), z.undefined()])
  .transform((v) => (typeof v === "number" ? v : undefined));

const OptionalMonthSchema = z
  .union([z.coerce.number().int().min(1).max(12), z.literal(""), z.undefined()])
  .transform((v) => (typeof v === "number" ? v : undefined));

export const ANALYTICS_EXPORT_FORMATS = ["xlsx", "csv", "pdf"] as const;
export const AnalyticsExportFormatSchema = z.enum(ANALYTICS_EXPORT_FORMATS);
export type AnalyticsExportFormat = z.infer<typeof AnalyticsExportFormatSchema>;

export const ANALYTICS_EXPORT_SCOPES = ["summary", "surveys", "csi_matrix"] as const;
export const AnalyticsExportScopeSchema = z.enum(ANALYTICS_EXPORT_SCOPES);
export type AnalyticsExportScope = z.infer<typeof AnalyticsExportScopeSchema>;

function validatePeriodOrder(
  val: {
    readonly fromYear?: number;
    readonly fromMonth?: number;
    readonly toYear?: number;
    readonly toMonth?: number;
  },
  ctx: z.RefinementCtx,
): void {
  const fromYear = val.fromYear ?? val.toYear;
  const toYear = val.toYear ?? val.fromYear;
  if (fromYear === undefined || toYear === undefined) return;

  const fromMonth = val.fromMonth ?? 1;
  const toMonth = val.toMonth ?? 12;

  const fromKey = fromYear * 12 + fromMonth;
  const toKey = toYear * 12 + toMonth;
  if (fromKey > toKey) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["toYear"],
      message: "Rentang periode tidak valid: bulan/tahun awal tidak boleh lebih besar dari bulan/tahun akhir.",
    });
  }
}

const AnalyticsFilterBaseSchema = z.object({
  projectId: z
    .string()
    .trim()
    .max(64)
    .optional()
    .transform((v) => (!v || v.toLowerCase() === "all" ? undefined : v)),
  category: z
    .enum(["", "all", "A", "B", "C"])
    .optional()
    .transform((v) => (!v || v === "all" ? undefined : v)),
  fromYear: OptionalYearSchema,
  fromMonth: OptionalMonthSchema,
  toYear: OptionalYearSchema,
  toMonth: OptionalMonthSchema,
});

export const AnalyticsFilterQuerySchema = AnalyticsFilterBaseSchema.superRefine(validatePeriodOrder);
export type AnalyticsFilterQuery = z.infer<typeof AnalyticsFilterQuerySchema>;

export const AnalyticsExportQuerySchema = AnalyticsFilterBaseSchema.extend({
  format: AnalyticsExportFormatSchema.default("xlsx"),
  scope: AnalyticsExportScopeSchema.default("summary"),
}).superRefine(validatePeriodOrder);
export type AnalyticsExportQuery = z.infer<typeof AnalyticsExportQuerySchema>;

// =============================================================================
// DTO RESPONS ANALITIK & MATRIKS CSI (MOD-02)
// =============================================================================

export interface CsiQualityPredicateDto {
  readonly code: "SANGAT_PUAS" | "PUAS" | "CUKUP" | "KURANG" | "NO_DATA";
  readonly labelId: string;
  readonly labelEn: string;
}

export interface CsiIndicatorRowDto {
  readonly no: number;
  readonly code: string;
  readonly textId: string;
  readonly textEn: string;
  readonly categoryCode: "A" | "B" | "C";
  readonly categoryNameId: string;
  readonly categoryNameEn: string;
  readonly impCount: number;
  readonly satCount: number;
  readonly lowScoreCount: number;
  readonly hasRatings: boolean;
  readonly impDist: Readonly<Record<1 | 2 | 3 | 4 | 5, number>>;
  readonly satDist: Readonly<Record<1 | 2 | 3 | 4 | 5, number>>;
  readonly indexI: number;
  readonly indexS: number;
  readonly gap: number;
  readonly impSatisf: number;
}

export interface CsiCategorySummaryDto {
  readonly code: "A" | "B" | "C";
  readonly nameId: string;
  readonly nameEn: string;
  readonly sumI: number;
  readonly sumIxS: number;
  readonly ratedCount: number;
  readonly csiPct: number;
  readonly hasData: boolean;
  readonly predicate: CsiQualityPredicateDto;
}

export interface CsiProjectSummaryDto {
  readonly projectKey: string;
  readonly projectId: string | null;
  readonly projectCode: string;
  readonly projectName: string;
  readonly isGeneral: boolean;
  readonly respondentCount: number;
  readonly lowScoreResponseCount: number;
  readonly csiTotal: number;
  readonly avgI: number;
  readonly avgS: number;
  readonly hasData: boolean;
  readonly predicate: CsiQualityPredicateDto;
}

export interface CsiMatrixDto {
  readonly respondentCount: number;
  readonly lowScoreResponseCount: number;
  readonly lowScoreAnswerCount: number;
  readonly hasData: boolean;
  readonly rows: readonly CsiIndicatorRowDto[];
  readonly totalSumI: number;
  readonly totalSumIxS: number;
  readonly avgI: number;
  readonly avgS: number;
  readonly csiTotal: number;
  readonly predicate: CsiQualityPredicateDto;
  readonly worstGapRow: CsiIndicatorRowDto | null;
  readonly ratedIndicatorCount: number;
}

export interface MonthlyCsiTrendPoint {
  readonly year: number;
  readonly month: number;
  readonly label: string;
  readonly respondentCount: number;
  readonly csiPct: number;
  readonly avgI: number;
  readonly avgS: number;
}

export interface ProjectSurveyProgressItem {
  readonly projectId: string;
  readonly code: string;
  readonly name: string;
  readonly clientName: string;
  readonly status: "ACTIVE" | "COMPLETED" | "ARCHIVED";
  readonly targetRespondentCount: number;
  readonly respondentCount: number;
  readonly progressPct: number;
  readonly lowScoreResponseCount: number;
  readonly csiTotal: number | null;
}

export interface ComplaintSlaBrief {
  readonly total: number;
  readonly open: number;
  readonly inProgress: number;
  readonly resolved: number;
  readonly slaBreached: number;
}

export interface ExecutiveDashboardResponse {
  readonly filter: {
    readonly projectId: string | null;
    readonly category: "A" | "B" | "C" | null;
    readonly fromYear: number | null;
    readonly fromMonth: number | null;
    readonly toYear: number | null;
    readonly toMonth: number | null;
  };
  readonly cacheStatus: "HIT" | "MISS" | "BYPASS";
  readonly targetCsiPct: number;
  readonly kpi: {
    readonly totalRespondents: number;
    readonly lowScoreResponseCount: number;
    readonly csiTotalPct: number;
    readonly predicate: CsiQualityPredicateDto;
    readonly avgI: number;
    readonly avgS: number;
    readonly ratedProjectCount: number;
    readonly complaints: ComplaintSlaBrief;
  };
  readonly byCategory: readonly CsiCategorySummaryDto[];
  readonly byProject: readonly CsiProjectSummaryDto[];
  readonly monthlyTrend: readonly MonthlyCsiTrendPoint[];
  readonly projectProgress: readonly ProjectSurveyProgressItem[];
  readonly matrix: CsiMatrixDto;
  readonly generatedAtWib: string;
}

export interface CsiMatrixResponse {
  readonly filter: ExecutiveDashboardResponse["filter"];
  readonly cacheStatus: "HIT" | "MISS" | "BYPASS";
  readonly targetCsiPct: number;
  readonly matrix: CsiMatrixDto;
  readonly byCategory: readonly CsiCategorySummaryDto[];
  readonly byProject: readonly CsiProjectSummaryDto[];
}
