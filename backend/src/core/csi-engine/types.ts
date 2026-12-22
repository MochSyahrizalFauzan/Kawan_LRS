import type { IndicatorCode, SurveyCategoryCode } from "@kawan-lrs/shared";

export type ScoreValue = 1 | 2 | 3 | 4 | 5;
export type ScoreDistribution = Readonly<Record<ScoreValue, number>>;
export type ScoreCounts = Readonly<Record<ScoreValue, number>>;

export interface CsiAnswerInput {
  readonly indicatorCode: string;
  readonly importanceScore: number;
  readonly satisfactionScore: number;
  readonly lowScoreReason?: string | null;
}

export interface CsiSurveyInput {
  readonly id?: string;
  readonly projectId?: string | null;
  readonly projectCode?: string | null;
  readonly projectName?: string | null;
  readonly category?: SurveyCategoryCode | null;
  readonly submittedAt?: Date | string | null;
  readonly periodYear?: number | null;
  readonly periodMonth?: number | null;
  readonly answers: readonly CsiAnswerInput[];
}

export interface CsiFilterParams {
  /** Filter proyek spesifik: UUID proyek, `"GENERAL"` (non-kontrak), atau `"all"` / undefined */
  readonly projectId?: string | null;
  /** Filter kategori spesifik: `"A" | "B" | "C"`, atau `"all"` / undefined */
  readonly category?: SurveyCategoryCode | "all" | null;
  readonly fromYear?: number | null;
  readonly fromMonth?: number | null;
  readonly toYear?: number | null;
  readonly toMonth?: number | null;
}

export interface NormalizedCsiFilter {
  readonly projectId: string | null;
  readonly category: SurveyCategoryCode | null;
  readonly fromYear: number | null;
  readonly fromMonth: number | null;
  readonly toYear: number | null;
  readonly toMonth: number | null;
}

export type CsiPredicateCode = "SANGAT_PUAS" | "PUAS" | "CUKUP" | "KURANG" | "NO_DATA";

export interface CsiQualityPredicate {
  readonly code: CsiPredicateCode;
  readonly labelId: string;
  readonly labelEn: string;
}

export interface CsiIndicatorRow {
  readonly no: number;
  readonly code: IndicatorCode;
  readonly textId: string;
  readonly textEn: string;
  readonly categoryCode: SurveyCategoryCode;
  readonly categoryNameId: string;
  readonly categoryNameEn: string;
  readonly impCount: number;
  readonly satCount: number;
  readonly lowScoreCount: number;
  readonly hasRatings: boolean;
  readonly impCounts: ScoreCounts;
  readonly satCounts: ScoreCounts;
  /** Distribusi persentase skor 1–5 (skala 0–100%) */
  readonly impDist: ScoreDistribution;
  readonly satDist: ScoreDistribution;
  /** Indeks Kepentingan (I), skala 0–100 (identik dengan legacy csi-engine.js) */
  readonly indexI: number;
  /** Indeks Kepuasan (S), skala 0–100 (identik dengan legacy csi-engine.js) */
  readonly indexS: number;
  /** GAP = S - I (0 bila indikator belum memiliki penilaian) */
  readonly gap: number;
  /** Perkalian I x S */
  readonly impSatisf: number;
}

export interface CsiCategorySummary {
  readonly code: SurveyCategoryCode;
  readonly nameId: string;
  readonly nameEn: string;
  readonly sumI: number;
  readonly sumIxS: number;
  readonly ratedCount: number;
  readonly csiPct: number;
  readonly hasData: boolean;
  readonly predicate: CsiQualityPredicate;
}

export interface CsiMatrixResult {
  readonly respondentCount: number;
  readonly lowScoreResponseCount: number;
  readonly lowScoreAnswerCount: number;
  readonly hasData: boolean;
  readonly rows: readonly CsiIndicatorRow[];
  readonly byCategory: Readonly<Partial<Record<SurveyCategoryCode, CsiCategorySummary>>>;
  readonly totalSumI: number;
  readonly totalSumIxS: number;
  readonly avgI: number;
  readonly avgS: number;
  readonly csiTotal: number;
  readonly predicate: CsiQualityPredicate;
  readonly worstGapRow: CsiIndicatorRow | null;
  readonly ratedIndicatorCount: number;
}

export interface CsiProjectSummary {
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
  readonly predicate: CsiQualityPredicate;
  readonly byCategory: Readonly<Partial<Record<SurveyCategoryCode, CsiCategorySummary>>>;
}

export interface CsiSummaryResult {
  readonly filter: NormalizedCsiFilter;
  readonly matrix: CsiMatrixResult;
  readonly byCategory: readonly CsiCategorySummary[];
  readonly byProject: readonly CsiProjectSummary[];
}

export function safeNum(val: number, fallback = 0): number {
  return Number.isNaN(val) || !Number.isFinite(val) ? fallback : val;
}
