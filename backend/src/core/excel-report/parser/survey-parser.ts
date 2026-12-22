import type { SurveyCategoryCode } from "@kawan-lrs/shared";
import { buildWibDate, parseFlexibleDate } from "./date-parser.js";
import {
  detectSurveyHeaderRow,
  detectWorkbookFormat,
  isSummaryOrFormulaRow,
  loadSpreadsheetSheets,
} from "./header-detector.js";
import {
  buildSurveyDuplicateKey,
  extractRowRawScores,
  mapLegacyScoreCodes,
  parseLowScoreReasonsMap,
  type ScoreColumnRef,
  type ScorePair,
} from "./score-normalizer.js";
import {
  buildCategoryAnswers,
  buildSurveyAdjustments,
  detectActiveCategories,
  detectDominantYear,
  resolveSurveyHeaderMeta,
  type SurveyColumnMap,
  type SurveyParseCounters,
} from "./survey-helpers.js";
import {
  cleanStr,
  EMPTY_PLACEHOLDERS,
  FALLBACK_TEXT,
  getCell,
  type ImportRowIssue,
  type ParsedDateInfo,
  type ParsedSurveyRecord,
  type ParseSurveyOptions,
  type SurveyImportPreview,
} from "./types.js";

interface RowProcessContext {
  readonly colIdx: SurveyColumnMap;
  readonly scoreCols: readonly ScoreColumnRef[];
  readonly hasLegacyC6: boolean;
  readonly dominantYear: number;
  readonly existingKeys: ReadonlySet<string>;
  readonly seenInFile: Set<string>;
  readonly breakdown: Record<SurveyCategoryCode, number>;
  readonly validRecords: ParsedSurveyRecord[];
  readonly skippedDuplicates: { row: number; clientName: string; projectName: string; category: SurveyCategoryCode }[];
  readonly errors: ImportRowIssue[];
  readonly counters: SurveyParseCounters;
}

function resolveRowDateAndIdentity(
  row: readonly unknown[],
  rawName: string,
  rawProj: string,
  ctx: RowProcessContext,
): {
  readonly dateInfo: ParsedDateInfo;
  readonly clientName: string;
  readonly projectName: string;
  readonly projectCode: string | null;
} {
  let dateInfo = parseFlexibleDate(
    getCell(row, ctx.colIdx.tanggal),
    getCell(row, ctx.colIdx.waktu),
    getCell(row, ctx.colIdx.tahun),
  );
  if (!dateInfo) {
    dateInfo = buildWibDate({ year: ctx.dominantYear, month: 1, day: 1, precision: "year_only" })!;
    ctx.counters.countDateFallback += 1;
  }

  const isAnonymous = !rawName || EMPTY_PLACEHOLDERS.has(rawName.toLowerCase());
  const clientName = isAnonymous ? FALLBACK_TEXT.ANONYMOUS_RESPONDENT : rawName;
  if (isAnonymous) ctx.counters.countAnonymous += 1;

  const rawCode = cleanStr(getCell(row, ctx.colIdx.kode_proyek));
  const isGeneral =
    !rawProj ||
    rawCode.toUpperCase() === "GENERAL" ||
    rawProj.toLowerCase().includes("survei umum") ||
    rawProj.toLowerCase().includes("non-kontrak");
  const projectName = isGeneral ? FALLBACK_TEXT.GENERAL_PROJECT_NAME : rawProj;
  const projectCode = isGeneral ? "GENERAL" : rawCode || null;

  return { dateInfo, clientName, projectName, projectCode };
}

function emitSurveyCategoryRecords(params: {
  readonly row: readonly unknown[];
  readonly excelRowNum: number;
  readonly activeCategories: readonly SurveyCategoryCode[];
  readonly mapped: ReadonlyMap<string, ScorePair>;
  readonly identity: ReturnType<typeof resolveRowDateAndIdentity>;
  readonly ctx: RowProcessContext;
}): void {
  const { row, excelRowNum, activeCategories, mapped, identity, ctx } = params;
  const rawReasonText = cleanStr(getCell(row, ctx.colIdx.alasan_rendah));
  const reasonsMap = parseLowScoreReasonsMap(rawReasonText);
  const generalNotes = cleanStr(getCell(row, ctx.colIdx.saran)) || null;

  for (const catCode of activeCategories) {
    const built = buildCategoryAnswers({ catCode, mapped, reasonsMap, rawReasonText });
    ctx.counters.countDefaultLowReason += built.defaultReasonCount;

    const duplicateKey = buildSurveyDuplicateKey({
      clientName: identity.clientName,
      projectName: identity.projectName,
      category: catCode,
      submittedAt: identity.dateInfo.date,
    });

    if (ctx.existingKeys.has(duplicateKey) || ctx.seenInFile.has(duplicateKey)) {
      ctx.skippedDuplicates.push({
        row: excelRowNum,
        clientName: identity.clientName,
        projectName: identity.projectName,
        category: catCode,
      });
      continue;
    }

    ctx.seenInFile.add(duplicateKey);
    ctx.breakdown[catCode] += 1;
    ctx.validRecords.push({
      sourceRow: excelRowNum,
      category: catCode,
      projectCode: identity.projectCode,
      projectName: identity.projectName,
      clientName: identity.clientName,
      clientInstitution: cleanStr(getCell(row, ctx.colIdx.instansi)) || null,
      clientSection: cleanStr(getCell(row, ctx.colIdx.bagian)) || null,
      clientRole: cleanStr(getCell(row, ctx.colIdx.jabatan)) || null,
      accompanyingPersonnelName: cleanStr(getCell(row, ctx.colIdx.personel_pendamping)) || null,
      generalNotes,
      submittedAt: identity.dateInfo.date,
      periodYear: identity.dateInfo.year,
      periodMonth: identity.dateInfo.month,
      datePrecision: identity.dateInfo.precision,
      hasLowScore: built.hasLowScore,
      duplicateKey,
      answers: built.answers,
    });
  }
}

function processSurveyRow(row: readonly unknown[], excelRowNum: number, ctx: RowProcessContext): void {
  if (!row.some((c) => cleanStr(c) !== "")) return;

  const rawName = cleanStr(getCell(row, ctx.colIdx.nama_responden));
  const rawProj = cleanStr(getCell(row, ctx.colIdx.nama_proyek));
  if (isSummaryOrFormulaRow(row, rawName, rawProj)) return;

  ctx.counters.totalSourceRows += 1;

  const extracted = extractRowRawScores({
    row,
    scoreCols: ctx.scoreCols,
    excelRowNum,
    clampedExamples: ctx.counters.clampedExamples,
  });
  ctx.counters.countScoreClamped += extracted.clampedCount;

  if (!extracted.hasAnyScore) {
    ctx.errors.push({
      row: excelRowNum,
      reason: "Baris tidak memiliki skor indikator valid (1–5) pada kategori A, B, maupun C.",
    });
    return;
  }

  const { mapped, usedDToB, usedC6ToC5 } = mapLegacyScoreCodes(extracted.rawScores, ctx.hasLegacyC6);
  if (usedDToB) ctx.counters.countDToB += 1;
  if (usedC6ToC5) ctx.counters.countC6ToC5 += 1;

  const activeCategories = detectActiveCategories(mapped);
  if (activeCategories.length === 0) {
    ctx.errors.push({
      row: excelRowNum,
      reason: "Tidak ditemukan pasangan lengkap skor Kepentingan (Kpt) & Kepuasan (Kps) 1–5 yang valid.",
    });
    return;
  }

  const rawCat = cleanStr(getCell(row, ctx.colIdx.kategori)).toUpperCase();
  const catMatch = rawCat.match(/^([ABC])(?:\b|[\s:.-]|$)/);
  const declaredCat = catMatch ? (catMatch[1] as SurveyCategoryCode) : null;
  if (!declaredCat) {
    ctx.counters.countAutoCat += 1;
  } else if (activeCategories.length > 1 || !activeCategories.includes(declaredCat)) {
    ctx.counters.countOverriddenCat += 1;
  }
  if (activeCategories.length > 1) ctx.counters.splitRowCount += 1;

  const identity = resolveRowDateAndIdentity(row, rawName, rawProj, ctx);
  emitSurveyCategoryRecords({ row, excelRowNum, activeCategories, mapped, identity, ctx });
}

/**
 * Smart Importer Survei: mendukung `.xlsx`, `.csv`, dan workbook multi-sheet historis PT LRS
 * dengan deteksi header dinamis, pemetaan `D1–D4 -> B8–B11` & `C6 -> C5`, auto-deteksi & auto-split
 * kategori A/B/C, deduplikasi, dan ringkasan `autoAdjustments`.
 */
export async function parseSurveySpreadsheet(
  buffer: Buffer,
  options: ParseSurveyOptions = {},
): Promise<SurveyImportPreview> {
  const loaded = await loadSpreadsheetSheets(buffer, options.fileName);
  const detection = detectWorkbookFormat(loaded.sheetNames, "survey");
  const breakdown: Record<SurveyCategoryCode, number> = { A: 0, B: 0, C: 0 };

  if (!detection.primarySheet) {
    return {
      detection,
      totalSourceRows: 0,
      splitRowCount: 0,
      breakdown,
      validRecords: [],
      skippedDuplicates: [],
      warnings: [],
      errors: [{ row: 0, reason: "Tidak ditemukan sheet data survei yang valid pada berkas." }],
      autoAdjustments: [],
    };
  }

  const aoa = loaded.sheets.get(detection.primarySheet) ?? [];
  const headerIdx = detectSurveyHeaderRow(aoa);
  const { colIdx, scoreCols, hasLegacyC6 } = resolveSurveyHeaderMeta(aoa[headerIdx] ?? []);
  const dominantYear = detectDominantYear(aoa, headerIdx, colIdx);

  const ctx: RowProcessContext = {
    colIdx,
    scoreCols,
    hasLegacyC6,
    dominantYear,
    existingKeys: options.existingDuplicateKeys ?? new Set<string>(),
    seenInFile: new Set<string>(),
    breakdown,
    validRecords: [],
    skippedDuplicates: [],
    errors: [],
    counters: {
      totalSourceRows: 0,
      splitRowCount: 0,
      countDToB: 0,
      countC6ToC5: 0,
      countAutoCat: 0,
      countOverriddenCat: 0,
      countScoreClamped: 0,
      countDefaultLowReason: 0,
      countAnonymous: 0,
      countDateFallback: 0,
      clampedExamples: [],
    },
  };

  for (let r = headerIdx + 1; r < aoa.length; r++) {
    processSurveyRow(aoa[r] ?? [], r + 1, ctx);
  }

  return {
    detection,
    totalSourceRows: ctx.counters.totalSourceRows,
    splitRowCount: ctx.counters.splitRowCount,
    breakdown: ctx.breakdown,
    validRecords: ctx.validRecords,
    skippedDuplicates: ctx.skippedDuplicates,
    warnings: [],
    errors: ctx.errors,
    autoAdjustments: buildSurveyAdjustments(headerIdx, dominantYear, ctx.counters),
  };
}
