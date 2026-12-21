import {
  CSI_QUALITY_TIERS,
  LOW_SATISFACTION_THRESHOLD,
  SURVEY_CATEGORIES,
  type IndicatorCode,
  type SurveyCategoryCode,
} from "@kawan-lrs/shared";

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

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
  readonly filter: {
    readonly projectId: string | null;
    readonly category: SurveyCategoryCode | null;
    readonly fromYear: number | null;
    readonly fromMonth: number | null;
    readonly toYear: number | null;
    readonly toMonth: number | null;
  };
  readonly matrix: CsiMatrixResult;
  readonly byCategory: readonly CsiCategorySummary[];
  readonly byProject: readonly CsiProjectSummary[];
}

function safeNum(val: number, fallback = 0): number {
  return Number.isNaN(val) || !Number.isFinite(val) ? fallback : val;
}

/**
 * Mengekstrak tahun & bulan (`1..12`) dalam zona waktu WIB (`Asia/Jakarta`, UTC+7).
 */
export function toWibPeriod(dateInput: Date | string): { year: number; month: number } | null {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
  };
}

export function resolveSurveyWibPeriod(survey: CsiSurveyInput): { year: number; month: number } | null {
  if (
    typeof survey.periodYear === "number" &&
    Number.isInteger(survey.periodYear) &&
    typeof survey.periodMonth === "number" &&
    Number.isInteger(survey.periodMonth) &&
    survey.periodMonth >= 1 &&
    survey.periodMonth <= 12
  ) {
    return { year: survey.periodYear, month: survey.periodMonth };
  }
  if (survey.submittedAt) {
    return toWibPeriod(survey.submittedAt);
  }
  return null;
}

export interface NormalizedCsiFilter {
  readonly projectId: string | null;
  readonly category: SurveyCategoryCode | null;
  readonly fromYear: number | null;
  readonly fromMonth: number | null;
  readonly toYear: number | null;
  readonly toMonth: number | null;
}

export function normalizeCsiFilter(filter: CsiFilterParams = {}): NormalizedCsiFilter {
  const rawProj = (filter.projectId ?? "").trim();
  const projectId =
    !rawProj || rawProj.toLowerCase() === "all"
      ? null
      : rawProj.toUpperCase() === "GENERAL"
        ? "GENERAL"
        : rawProj;

  const rawCat = (filter.category ?? "").trim().toUpperCase();
  const category: SurveyCategoryCode | null =
    rawCat === "A" || rawCat === "B" || rawCat === "C" ? rawCat : null;

  let fromYear = typeof filter.fromYear === "number" && Number.isInteger(filter.fromYear) ? filter.fromYear : null;
  let toYear = typeof filter.toYear === "number" && Number.isInteger(filter.toYear) ? filter.toYear : null;

  // Jika hanya satu tahun yang diisi, pakai tahun yang sama sebagai batas pasangan
  if (fromYear !== null && toYear === null) {
    toYear = fromYear;
  } else if (toYear !== null && fromYear === null) {
    fromYear = toYear;
  }

  let fromMonth =
    fromYear !== null
      ? Math.min(12, Math.max(1, typeof filter.fromMonth === "number" ? Math.trunc(filter.fromMonth) : 1))
      : null;
  let toMonth =
    toYear !== null
      ? Math.min(12, Math.max(1, typeof filter.toMonth === "number" ? Math.trunc(filter.toMonth) : 12))
      : null;

  // Normalisasi bila batas awal > batas akhir
  if (fromYear !== null && toYear !== null && fromMonth !== null && toMonth !== null) {
    const startKey = fromYear * 100 + fromMonth;
    const endKey = toYear * 100 + toMonth;
    if (startKey > endKey) {
      const tmpY = fromYear;
      const tmpM = fromMonth;
      fromYear = toYear;
      fromMonth = toMonth;
      toYear = tmpY;
      toMonth = tmpM;
    }
  }

  return {
    projectId,
    category,
    fromYear,
    fromMonth,
    toYear,
    toMonth,
  };
}

/**
 * Menentukan apakah suatu survei masuk ke rentang periode WIB (mendukung lintas tahun).
 */
export function matchesWibPeriod(survey: CsiSurveyInput, filter: NormalizedCsiFilter): boolean {
  if (filter.fromYear === null || filter.toYear === null) {
    return true;
  }
  const period = resolveSurveyWibPeriod(survey);
  if (!period) {
    return false;
  }

  const surveyKey = period.year * 100 + period.month;
  const fromKey = filter.fromYear * 100 + (filter.fromMonth ?? 1);
  const toKey = filter.toYear * 100 + (filter.toMonth ?? 12);

  return surveyKey >= fromKey && surveyKey <= toKey;
}

export function isGeneralSurvey(survey: CsiSurveyInput): boolean {
  if (survey.projectId) {
    return false;
  }
  const code = (survey.projectCode ?? "").trim().toUpperCase();
  return !code || code === "GENERAL";
}

/**
 * Mengembalikan predikat mutu CSI (identik dengan `getQualityTier` prototipe & `CSI_QUALITY_TIERS` shared).
 */
export function getCsiQualityPredicate(csiPct: number, hasData: boolean): CsiQualityPredicate {
  if (!hasData) {
    return {
      code: "NO_DATA",
      labelId: "Belum Ada Data",
      labelEn: "No Data Yet",
    };
  }

  const score = safeNum(csiPct, 0);
  for (const tier of CSI_QUALITY_TIERS) {
    if (score >= tier.minPct) {
      return {
        code: tier.code,
        labelId: tier.labelId,
        labelEn: tier.labelEn,
      };
    }
  }

  return {
    code: "KURANG",
    labelId: "Kurang",
    labelEn: "Poor",
  };
}

// Peta cepat kode indikator -> kode kategori (A1-A5 -> A, B1-B11 -> B, C1-C5 -> C)
const INDICATOR_TO_CATEGORY = new Map<string, SurveyCategoryCode>();
for (const cat of SURVEY_CATEGORIES) {
  for (const ind of cat.indicators) {
    INDICATOR_TO_CATEGORY.set(ind.code, cat.code);
  }
}

interface MutableBucket {
  imp: Record<ScoreValue, number> & { count: number };
  sat: Record<ScoreValue, number> & { count: number };
  lowScoreCount: number;
}

function createEmptyBucket(): MutableBucket {
  return {
    imp: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, count: 0 },
    sat: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, count: 0 },
    lowScoreCount: 0,
  };
}

function isValidScore(val: number): val is ScoreValue {
  return Number.isInteger(val) && val >= 1 && val <= 5;
}

function matchesProjectFilter(survey: CsiSurveyInput, projectFilter: string | null): boolean {
  if (!projectFilter) {
    return true;
  }
  if (projectFilter === "GENERAL") {
    return isGeneralSurvey(survey);
  }
  if (survey.projectId && survey.projectId === projectFilter) {
    return true;
  }
  if (survey.projectCode && survey.projectCode.trim().toLowerCase() === projectFilter.toLowerCase()) {
    return true;
  }
  if (survey.projectName && survey.projectName.trim().toLowerCase() === projectFilter.toLowerCase()) {
    return true;
  }
  return false;
}

function filterSurveys(surveys: readonly CsiSurveyInput[], filter: NormalizedCsiFilter): CsiSurveyInput[] {
  const projectAndPeriodMatched = surveys.filter(
    (s) => matchesWibPeriod(s, filter) && matchesProjectFilter(s, filter.projectId),
  );

  if (!filter.category) {
    return projectAndPeriodMatched;
  }

  const targetCat = filter.category;
  return projectAndPeriodMatched.filter((s) => {
    const answerPhases = s.answers
      .map((a) => INDICATOR_TO_CATEGORY.get(a.indicatorCode.trim().toUpperCase()))
      .filter((c): c is SurveyCategoryCode => c !== undefined);

    if (answerPhases.length > 0) {
      return answerPhases.includes(targetCat);
    }
    return s.category === targetCat;
  });
}

/**
 * Fungsi murni perhitungan Matriks CSI (100% paritas dengan `legacy-laravel/.../csi-engine.js`):
 * - Distribusi skor 1–5 (%)
 * - Indeks Kepentingan I = (Σ score * p_score) / 5  (skala 0–100)
 * - Indeks Kepuasan S    = (Σ score * s_score) / 5  (skala 0–100)
 * - GAP = S - I
 * - I x S = indexI * indexS
 * - CSI per Kategori (%) = Σ(I x S) / Σ(I)
 * - CSI Total (%) = Σ(I x S) / Σ(I) lintas seluruh kategori aktif
 */
export function calculateCsiMatrix(
  surveys: readonly CsiSurveyInput[],
  rawFilter: CsiFilterParams = {},
): CsiMatrixResult {
  const filter = normalizeCsiFilter(rawFilter);
  const filteredSurveys = filterSurveys(surveys, filter);

  const buckets = new Map<string, MutableBucket>();
  let lowScoreResponseCount = 0;
  let lowScoreAnswerCount = 0;

  for (const survey of filteredSurveys) {
    let surveyHasLowScore = false;
    for (const answer of survey.answers) {
      const qCode = answer.indicatorCode.trim().toUpperCase();
      const actualPhase = INDICATOR_TO_CATEGORY.get(qCode);
      if (!actualPhase) {
        continue;
      }
      if (filter.category && actualPhase !== filter.category) {
        continue;
      }

      let bucket = buckets.get(qCode);
      if (!bucket) {
        bucket = createEmptyBucket();
        buckets.set(qCode, bucket);
      }

      if (isValidScore(answer.importanceScore)) {
        bucket.imp[answer.importanceScore] += 1;
        bucket.imp.count += 1;
      }
      if (isValidScore(answer.satisfactionScore)) {
        bucket.sat[answer.satisfactionScore] += 1;
        bucket.sat.count += 1;
        if (answer.satisfactionScore < LOW_SATISFACTION_THRESHOLD) {
          bucket.lowScoreCount += 1;
          lowScoreAnswerCount += 1;
          surveyHasLowScore = true;
        }
      }
    }
    if (surveyHasLowScore) {
      lowScoreResponseCount += 1;
    }
  }

  const selectedCategories = filter.category
    ? SURVEY_CATEGORIES.filter((c) => c.code === filter.category)
    : SURVEY_CATEGORIES;

  const rows: CsiIndicatorRow[] = [];
  const byCategory: Partial<Record<SurveyCategoryCode, CsiCategorySummary>> = {};
  let globalNo = 0;

  for (const cat of selectedCategories) {
    let phaseSumI = 0;
    let phaseSumIxS = 0;
    let phaseRatedCount = 0;

    for (const ind of cat.indicators) {
      globalNo += 1;
      const bucket = buckets.get(ind.code) ?? createEmptyBucket();

      const impDistMutable: Record<ScoreValue, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      const satDistMutable: Record<ScoreValue, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      let weightedImp = 0;
      let weightedSat = 0;

      for (const score of [1, 2, 3, 4, 5] as const) {
        const p = safeNum(bucket.imp.count > 0 ? (bucket.imp[score] / bucket.imp.count) * 100 : 0);
        const s = safeNum(bucket.sat.count > 0 ? (bucket.sat[score] / bucket.sat.count) * 100 : 0);
        impDistMutable[score] = p;
        satDistMutable[score] = s;
        weightedImp = safeNum(weightedImp + score * p);
        weightedSat = safeNum(weightedSat + score * s);
      }

      const indexI = safeNum(bucket.imp.count > 0 ? weightedImp / 5 : 0);
      const indexS = safeNum(bucket.sat.count > 0 ? weightedSat / 5 : 0);
      const hasRatings = bucket.imp.count > 0 || bucket.sat.count > 0;
      const gap = hasRatings ? safeNum(indexS - indexI) : 0;
      const impSatisf = safeNum(indexI * indexS);

      if (hasRatings) {
        phaseSumI = safeNum(phaseSumI + indexI);
        phaseSumIxS = safeNum(phaseSumIxS + impSatisf);
        phaseRatedCount += 1;
      }

      rows.push({
        no: globalNo,
        code: ind.code,
        textId: ind.textId,
        textEn: ind.textEn,
        categoryCode: cat.code,
        categoryNameId: cat.nameId,
        categoryNameEn: cat.nameEn,
        impCount: bucket.imp.count,
        satCount: bucket.sat.count,
        lowScoreCount: bucket.lowScoreCount,
        hasRatings,
        impCounts: {
          1: bucket.imp[1],
          2: bucket.imp[2],
          3: bucket.imp[3],
          4: bucket.imp[4],
          5: bucket.imp[5],
        },
        satCounts: {
          1: bucket.sat[1],
          2: bucket.sat[2],
          3: bucket.sat[3],
          4: bucket.sat[4],
          5: bucket.sat[5],
        },
        impDist: impDistMutable,
        satDist: satDistMutable,
        indexI,
        indexS,
        gap,
        impSatisf,
      });
    }

    const phaseHasData = phaseRatedCount > 0 && phaseSumI > 0;
    const csiPct = safeNum(phaseSumI > 0 ? phaseSumIxS / phaseSumI : 0);
    byCategory[cat.code] = {
      code: cat.code,
      nameId: cat.nameId,
      nameEn: cat.nameEn,
      sumI: phaseSumI,
      sumIxS: phaseSumIxS,
      ratedCount: phaseRatedCount,
      csiPct,
      hasData: phaseHasData,
      predicate: getCsiQualityPredicate(csiPct, phaseHasData),
    };
  }

  let totalSumI = 0;
  let totalSumS = 0;
  let totalSumIxS = 0;
  let ratedIndicatorCount = 0;
  let worstGapRow: CsiIndicatorRow | null = null;

  for (const catSummary of Object.values(byCategory)) {
    if (!catSummary) continue;
    totalSumI = safeNum(totalSumI + catSummary.sumI);
    totalSumIxS = safeNum(totalSumIxS + catSummary.sumIxS);
  }

  for (const row of rows) {
    if (row.hasRatings) {
      totalSumS = safeNum(totalSumS + row.indexS);
      ratedIndicatorCount += 1;
      if (!worstGapRow || row.gap < worstGapRow.gap) {
        worstGapRow = row;
      }
    }
  }

  const hasData = filteredSurveys.length > 0 && ratedIndicatorCount > 0;
  const csiTotal = safeNum(totalSumI > 0 ? totalSumIxS / totalSumI : 0);
  const avgI = safeNum(ratedIndicatorCount > 0 ? totalSumI / ratedIndicatorCount : 0);
  const avgS = safeNum(ratedIndicatorCount > 0 ? totalSumS / ratedIndicatorCount : 0);

  return {
    respondentCount: filteredSurveys.length,
    lowScoreResponseCount,
    lowScoreAnswerCount,
    hasData,
    rows,
    byCategory,
    totalSumI,
    totalSumIxS,
    avgI,
    avgS,
    csiTotal,
    predicate: getCsiQualityPredicate(csiTotal, hasData),
    worstGapRow,
    ratedIndicatorCount,
  };
}

/**
 * Menghitung ringkasan CSI lengkap termasuk matriks 21 indikator, agregasi per kategori A/B/C,
 * dan agregasi per proyek (termasuk kelompok Survei Umum / Non-Kontrak).
 */
export function calculateCsiSummary(
  surveys: readonly CsiSurveyInput[],
  rawFilter: CsiFilterParams = {},
): CsiSummaryResult {
  const filter = normalizeCsiFilter(rawFilter);
  const matrix = calculateCsiMatrix(surveys, filter);
  const filteredSurveys = filterSurveys(surveys, filter);

  // Kelompokkan survei per proyek untuk menghitung CSI per proyek (%)
  const projectGroups = new Map<
    string,
    {
      projectId: string | null;
      projectCode: string;
      projectName: string;
      isGeneral: boolean;
      surveys: CsiSurveyInput[];
    }
  >();

  for (const survey of filteredSurveys) {
    const general = isGeneralSurvey(survey);
    const key = general
      ? "GENERAL"
      : survey.projectId ?? (survey.projectCode?.trim() || survey.projectName?.trim() || "UNKNOWN");

    let group = projectGroups.get(key);
    if (!group) {
      group = {
        projectId: general ? null : (survey.projectId ?? null),
        projectCode: general ? "GENERAL" : (survey.projectCode?.trim() || "-"),
        projectName: general
          ? "Survei Umum (Non-Kontrak)"
          : (survey.projectName?.trim() || survey.projectCode?.trim() || "Proyek Tanpa Nama"),
        isGeneral: general,
        surveys: [],
      };
      projectGroups.set(key, group);
    }
    group.surveys.push(survey);
  }

  const byProject: CsiProjectSummary[] = [];
  for (const [projectKey, group] of projectGroups.entries()) {
    const projMatrix = calculateCsiMatrix(group.surveys, {
      category: filter.category,
    });
    byProject.push({
      projectKey,
      projectId: group.projectId,
      projectCode: group.projectCode,
      projectName: group.projectName,
      isGeneral: group.isGeneral,
      respondentCount: projMatrix.respondentCount,
      lowScoreResponseCount: projMatrix.lowScoreResponseCount,
      csiTotal: projMatrix.csiTotal,
      avgI: projMatrix.avgI,
      avgS: projMatrix.avgS,
      hasData: projMatrix.hasData,
      predicate: projMatrix.predicate,
      byCategory: projMatrix.byCategory,
    });
  }

  // Urutkan proyek berdasarkan jumlah responden terbanyak lalu nama proyek (General di akhir)
  byProject.sort((a, b) => {
    if (a.isGeneral !== b.isGeneral) return a.isGeneral ? 1 : -1;
    if (b.respondentCount !== a.respondentCount) return b.respondentCount - a.respondentCount;
    return a.projectName.localeCompare(b.projectName, "id");
  });

  const byCategoryList = SURVEY_CATEGORIES.map((c) => matrix.byCategory[c.code]).filter(
    (entry): entry is CsiCategorySummary => entry !== undefined,
  );

  return {
    filter,
    matrix,
    byCategory: byCategoryList,
    byProject,
  };
}
