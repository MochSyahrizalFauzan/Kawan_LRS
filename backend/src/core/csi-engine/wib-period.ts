import { SURVEY_CATEGORIES, type SurveyCategoryCode } from "@kawan-lrs/shared";
import type { CsiFilterParams, CsiSurveyInput, NormalizedCsiFilter } from "./types.js";

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Peta cepat kode indikator -> kode kategori (A1-A5 -> A, B1-B11 -> B, C1-C5 -> C) */
export const INDICATOR_TO_CATEGORY = new Map<string, SurveyCategoryCode>();
for (const cat of SURVEY_CATEGORIES) {
  for (const ind of cat.indicators) {
    INDICATOR_TO_CATEGORY.set(ind.code, cat.code);
  }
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
      [fromYear, toYear] = [toYear, fromYear];
      [fromMonth, toMonth] = [toMonth, fromMonth];
    }
  }

  return { projectId, category, fromYear, fromMonth, toYear, toMonth };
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

function matchesProjectFilter(survey: CsiSurveyInput, projectFilter: string | null): boolean {
  if (!projectFilter) return true;
  if (projectFilter === "GENERAL") return isGeneralSurvey(survey);
  if (survey.projectId && survey.projectId === projectFilter) return true;
  if (survey.projectCode && survey.projectCode.trim().toLowerCase() === projectFilter.toLowerCase()) return true;
  if (survey.projectName && survey.projectName.trim().toLowerCase() === projectFilter.toLowerCase()) return true;
  return false;
}

export function filterSurveys(
  surveys: readonly CsiSurveyInput[],
  filter: NormalizedCsiFilter,
): CsiSurveyInput[] {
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
