import {
  CSI_QUALITY_TIERS,
  SURVEY_CATEGORIES,
  type SurveyCategoryCode,
} from "@kawan-lrs/shared";
import {
  collectIndicatorBuckets,
  computeIndicatorRow,
  createEmptyBucket,
} from "./indicator-stats.js";
import {
  safeNum,
  type CsiCategorySummary,
  type CsiFilterParams,
  type CsiIndicatorRow,
  type CsiMatrixResult,
  type CsiProjectSummary,
  type CsiQualityPredicate,
  type CsiSummaryResult,
  type CsiSurveyInput,
} from "./types.js";
import { filterSurveys, isGeneralSurvey, normalizeCsiFilter } from "./wib-period.js";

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
  const { buckets, lowScoreResponseCount, lowScoreAnswerCount } = collectIndicatorBuckets(
    filteredSurveys,
    filter.category,
  );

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
      const row = computeIndicatorRow({
        no: globalNo,
        indicator: ind,
        category: cat,
        bucket: buckets.get(ind.code) ?? createEmptyBucket(),
      });
      if (row.hasRatings) {
        phaseSumI = safeNum(phaseSumI + row.indexI);
        phaseSumIxS = safeNum(phaseSumIxS + row.impSatisf);
        phaseRatedCount += 1;
      }
      rows.push(row);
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

  return aggregateMatrixTotals({
    respondentCount: filteredSurveys.length,
    lowScoreResponseCount,
    lowScoreAnswerCount,
    rows,
    byCategory,
  });
}

function aggregateMatrixTotals(params: {
  readonly respondentCount: number;
  readonly lowScoreResponseCount: number;
  readonly lowScoreAnswerCount: number;
  readonly rows: readonly CsiIndicatorRow[];
  readonly byCategory: Partial<Record<SurveyCategoryCode, CsiCategorySummary>>;
}): CsiMatrixResult {
  let totalSumI = 0;
  let totalSumS = 0;
  let totalSumIxS = 0;
  let ratedIndicatorCount = 0;
  let worstGapRow: CsiIndicatorRow | null = null;

  for (const catSummary of Object.values(params.byCategory)) {
    if (!catSummary) continue;
    totalSumI = safeNum(totalSumI + catSummary.sumI);
    totalSumIxS = safeNum(totalSumIxS + catSummary.sumIxS);
  }

  for (const row of params.rows) {
    if (!row.hasRatings) continue;
    totalSumS = safeNum(totalSumS + row.indexS);
    ratedIndicatorCount += 1;
    if (!worstGapRow || row.gap < worstGapRow.gap) {
      worstGapRow = row;
    }
  }

  const hasData = params.respondentCount > 0 && ratedIndicatorCount > 0;
  const csiTotal = safeNum(totalSumI > 0 ? totalSumIxS / totalSumI : 0);
  const avgI = safeNum(ratedIndicatorCount > 0 ? totalSumI / ratedIndicatorCount : 0);
  const avgS = safeNum(ratedIndicatorCount > 0 ? totalSumS / ratedIndicatorCount : 0);

  return {
    respondentCount: params.respondentCount,
    lowScoreResponseCount: params.lowScoreResponseCount,
    lowScoreAnswerCount: params.lowScoreAnswerCount,
    hasData,
    rows: params.rows,
    byCategory: params.byCategory,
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

interface ProjectGroup {
  readonly projectId: string | null;
  readonly projectCode: string;
  readonly projectName: string;
  readonly isGeneral: boolean;
  readonly surveys: CsiSurveyInput[];
}

function groupSurveysByProject(surveys: readonly CsiSurveyInput[]): Map<string, ProjectGroup> {
  const projectGroups = new Map<string, ProjectGroup>();

  for (const survey of surveys) {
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

  return projectGroups;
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
  const projectGroups = groupSurveysByProject(filteredSurveys);

  const byProject: CsiProjectSummary[] = [];
  for (const [projectKey, group] of projectGroups.entries()) {
    const projMatrix = calculateCsiMatrix(group.surveys, { category: filter.category });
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
