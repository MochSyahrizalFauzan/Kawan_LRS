import { LOW_SATISFACTION_THRESHOLD, SURVEY_CATEGORIES, type SurveyCategoryCode } from "@kawan-lrs/shared";
import { toWibPeriod } from "../../csi-engine/index.js";
import { parseFlexibleDate } from "./date-parser.js";
import { parseScoreHeader, type ScoreColumnRef, type ScorePair } from "./score-normalizer.js";
import {
  FALLBACK_TEXT,
  getCell,
  normalizeHeaderKey,
  SURVEY_HEADER_ALIASES,
  type AutoAdjustmentItem,
  type ParsedSurveyAnswer,
} from "./types.js";

export interface SurveyColumnMap {
  readonly tanggal: number;
  readonly waktu: number;
  readonly tahun: number;
  readonly kode_proyek: number;
  readonly nama_proyek: number;
  readonly nama_responden: number;
  readonly instansi: number;
  readonly bagian: number;
  readonly jabatan: number;
  readonly personel_pendamping: number;
  readonly kategori: number;
  readonly alasan_rendah: number;
  readonly saran: number;
}

export interface SurveyParseCounters {
  totalSourceRows: number;
  splitRowCount: number;
  countDToB: number;
  countC6ToC5: number;
  countAutoCat: number;
  countOverriddenCat: number;
  countScoreClamped: number;
  countDefaultLowReason: number;
  countAnonymous: number;
  countDateFallback: number;
  readonly clampedExamples: string[];
}

export function resolveSurveyHeaderMeta(headerRow: readonly unknown[]): {
  readonly colIdx: SurveyColumnMap;
  readonly scoreCols: ScoreColumnRef[];
  readonly hasLegacyC6: boolean;
} {
  const normHeaders = headerRow.map(normalizeHeaderKey);
  const findCol = (aliases: readonly string[]): number => normHeaders.findIndex((h) => aliases.includes(h));
  const scoreCols: ScoreColumnRef[] = [];
  let hasLegacyC6 = false;

  headerRow.forEach((cell, idx) => {
    const parsed = parseScoreHeader(cell);
    if (!parsed) return;
    scoreCols.push({ idx, ...parsed });
    if (parsed.code === "C6") hasLegacyC6 = true;
  });

  return {
    scoreCols,
    hasLegacyC6,
    colIdx: {
      tanggal: findCol(SURVEY_HEADER_ALIASES.tanggal),
      waktu: findCol(SURVEY_HEADER_ALIASES.waktu),
      tahun: findCol(SURVEY_HEADER_ALIASES.tahun),
      kode_proyek: findCol(SURVEY_HEADER_ALIASES.kode_proyek),
      nama_proyek: findCol(SURVEY_HEADER_ALIASES.nama_proyek),
      nama_responden: findCol(SURVEY_HEADER_ALIASES.nama_responden),
      instansi: findCol(SURVEY_HEADER_ALIASES.instansi),
      bagian: findCol(SURVEY_HEADER_ALIASES.bagian),
      jabatan: findCol(SURVEY_HEADER_ALIASES.jabatan),
      personel_pendamping: findCol(SURVEY_HEADER_ALIASES.personel_pendamping),
      kategori: findCol(SURVEY_HEADER_ALIASES.kategori),
      alasan_rendah: findCol(SURVEY_HEADER_ALIASES.alasan_rendah),
      saran: findCol(SURVEY_HEADER_ALIASES.saran),
    },
  };
}

export function detectDominantYear(aoa: readonly unknown[][], headerIdx: number, colIdx: SurveyColumnMap): number {
  const yearFreq = new Map<number, number>();
  for (let r = headerIdx + 1; r < aoa.length; r++) {
    const row = aoa[r] ?? [];
    const dt = parseFlexibleDate(getCell(row, colIdx.tanggal), getCell(row, colIdx.waktu), getCell(row, colIdx.tahun));
    if (dt) yearFreq.set(dt.year, (yearFreq.get(dt.year) ?? 0) + 1);
  }

  let dominantYear = toWibPeriod(new Date())?.year ?? new Date().getFullYear();
  let maxFreq = 0;
  for (const [yr, freq] of yearFreq.entries()) {
    if (freq > maxFreq) {
      maxFreq = freq;
      dominantYear = yr;
    }
  }
  return dominantYear;
}

export function detectActiveCategories(mapped: ReadonlyMap<string, ScorePair>): SurveyCategoryCode[] {
  const active: SurveyCategoryCode[] = [];
  for (const catDef of SURVEY_CATEGORIES) {
    const hasCatScore = catDef.indicators.some((ind) => {
      const pair = mapped.get(ind.code);
      return pair !== undefined && pair.imp !== null && pair.sat !== null;
    });
    if (hasCatScore) active.push(catDef.code);
  }
  return active;
}

export function buildCategoryAnswers(params: {
  readonly catCode: SurveyCategoryCode;
  readonly mapped: ReadonlyMap<string, ScorePair>;
  readonly reasonsMap: ReadonlyMap<string, string>;
  readonly rawReasonText: string;
}): { readonly answers: ParsedSurveyAnswer[]; readonly hasLowScore: boolean; readonly defaultReasonCount: number } {
  const catDef = SURVEY_CATEGORIES.find((c) => c.code === params.catCode)!;
  const answers: ParsedSurveyAnswer[] = [];
  let hasLowScore = false;
  let defaultReasonCount = 0;

  for (const ind of catDef.indicators) {
    const pair = params.mapped.get(ind.code);
    if (!pair || pair.imp === null || pair.sat === null) continue;

    let lowScoreReason: string | null = null;
    if (pair.sat < LOW_SATISFACTION_THRESHOLD) {
      hasLowScore = true;
      const specific = params.reasonsMap.get(ind.code) ?? (params.reasonsMap.size === 0 ? params.rawReasonText : "");
      lowScoreReason = specific || FALLBACK_TEXT.HISTORICAL_LOW_SCORE_REASON;
      if (!specific) defaultReasonCount += 1;
    }

    answers.push({
      category: params.catCode,
      indicatorCode: ind.code,
      importanceScore: pair.imp,
      satisfactionScore: pair.sat,
      lowScoreReason,
    });
  }

  return { answers, hasLowScore, defaultReasonCount };
}

export function buildSurveyAdjustments(
  headerIdx: number,
  dominantYear: number,
  counters: SurveyParseCounters,
): AutoAdjustmentItem[] {
  const adjustments: AutoAdjustmentItem[] = [];
  const pushIf = (count: number, item: Omit<AutoAdjustmentItem, "count">) => {
    if (count > 0) adjustments.push({ ...item, count });
  };

  pushIf(headerIdx > 0 ? 1 : 0, {
    code: "header_row_detected",
    label: `Baris header tabel terdeteksi otomatis di Baris ${headerIdx + 1} (baris tabulasi di atasnya dilewati)`,
    severity: "info",
  });
  pushIf(counters.countDToB, {
    code: "legacy_d_to_b",
    label: "Pemetaan indikator K3L historis D1–D4 dipetakan otomatis ke B8–B11",
    severity: "info",
  });
  pushIf(counters.countC6ToC5, {
    code: "legacy_c6_to_c5",
    label: "Pemetaan skema historis C1–C6 disesuaikan ke C1–C5 (C6 -> C5)",
    severity: "info",
  });
  pushIf(counters.countAutoCat, {
    code: "auto_category_detected",
    label: "Kategori survei (A/B/C) dideteksi otomatis dari kolom skor Kpt/Kps",
    severity: "info",
  });
  pushIf(counters.countOverriddenCat, {
    code: "category_overridden",
    label: "Kategori kolom teks disesuaikan mengikuti skor indikator aktual",
    severity: "warning",
  });
  pushIf(counters.splitRowCount, {
    code: "multi_category_split",
    label: "Baris multi-kategori dipecah otomatis menjadi record survei per kategori",
    severity: "info",
  });
  pushIf(counters.countScoreClamped, {
    code: "score_clamped",
    label: "Skor di luar rentang 1–5 disesuaikan otomatis (clamp 1–5)",
    severity: "warning",
    examples: counters.clampedExamples,
  });
  pushIf(counters.countDefaultLowReason, {
    code: "default_low_score_reason",
    label: "Skor kepuasan < 4 tanpa alasan diberi catatan default data historis",
    severity: "info",
  });
  pushIf(counters.countAnonymous, {
    code: "anonymous_respondent",
    label: `Responden tanpa nama diberi label "${FALLBACK_TEXT.ANONYMOUS_RESPONDENT}"`,
    severity: "info",
  });
  pushIf(counters.countDateFallback, {
    code: "date_fallback",
    label: `Tanggal kosong memakai fallback tahun dominan (${dominantYear}-01-01 WIB)`,
    severity: "warning",
  });

  return adjustments;
}
