import { COMPANY_NAME, INDICATOR_CODES } from "@kawan-lrs/shared";
import ExcelJS from "exceljs";
import type { CsiSummaryResult } from "../csi-engine/index.js";
import {
  addSafeWorksheetRows,
  round2,
  styleHeaderRow,
  writeWorkbook,
  type ExportSurveyAnswer,
  type ExportSurveyRecord,
} from "./exporter-helpers.js";
import {
  formatWibDate,
  formatWibDateTime,
  formatWibTime,
  sanitizeSpreadsheetValue,
  toSafeCsv,
} from "./sanitize.js";
import { SURVEY_SHEET_NAMES } from "./templates.js";

export const SURVEY_EXPORT_HEADERS: readonly string[] = [
  "No Referensi",
  "Tanggal Survei",
  "Waktu WIB",
  "Kode Proyek",
  "Nama Proyek",
  "Kategori",
  "Nama Responden",
  "Instansi",
  "Bagian",
  "Jabatan",
  "Personel Pendamping",
  ...INDICATOR_CODES.flatMap((code) => [`Kpt ${code}`, `Kps ${code}`]),
  "Alasan Skor < 4",
  "Saran / Masukan",
];

const CSI_MATRIX_HEADERS: readonly string[] = [
  "No",
  "Kategori",
  "Kode",
  "Indikator (FRM-QOP-06-02)",
  "N Kpt",
  "Kpt 1 (%)",
  "Kpt 2 (%)",
  "Kpt 3 (%)",
  "Kpt 4 (%)",
  "Kpt 5 (%)",
  "Indeks I",
  "N Kps",
  "Kps 1 (%)",
  "Kps 2 (%)",
  "Kps 3 (%)",
  "Kps 4 (%)",
  "Kps 5 (%)",
  "Indeks S",
  "GAP (S - I)",
  "I x S",
  "Skor < 4",
];

export function buildSurveyExportRows(surveys: readonly ExportSurveyRecord[]): unknown[][] {
  return surveys.map((s) => {
    const answerByCode = new Map<string, ExportSurveyAnswer>();
    const lowReasons: string[] = [];

    for (const ans of s.answers) {
      const code = ans.indicatorCode.toUpperCase();
      answerByCode.set(code, ans);
      if (ans.satisfactionScore < 4 && ans.lowScoreReason && ans.lowScoreReason.trim()) {
        lowReasons.push(`${code}: ${ans.lowScoreReason.trim()}`);
      }
    }

    const scoreCells: (number | string)[] = [];
    for (const code of INDICATOR_CODES) {
      const ans = answerByCode.get(code);
      scoreCells.push(ans ? ans.importanceScore : "");
      scoreCells.push(ans ? ans.satisfactionScore : "");
    }

    return [
      s.referenceNo,
      formatWibDate(s.submittedAt),
      formatWibTime(s.submittedAt),
      s.projectCodeSnapshot ?? "GENERAL",
      s.projectNameSnapshot,
      s.category,
      s.clientName,
      s.clientInstitution ?? "",
      s.clientSection ?? "",
      s.clientRole ?? "",
      s.accompanyingPersonnelName ?? "",
      ...scoreCells,
      lowReasons.join("; "),
      s.generalNotes ?? "",
    ];
  });
}

function buildCsiMatrixExportRows(summary: CsiSummaryResult): unknown[][] {
  return summary.matrix.rows.map((r) => [
    r.no,
    `${r.categoryCode} — ${r.categoryNameId}`,
    r.code,
    r.textId,
    r.impCount,
    round2(r.impDist[1]),
    round2(r.impDist[2]),
    round2(r.impDist[3]),
    round2(r.impDist[4]),
    round2(r.impDist[5]),
    round2(r.indexI),
    r.satCount,
    round2(r.satDist[1]),
    round2(r.satDist[2]),
    round2(r.satDist[3]),
    round2(r.satDist[4]),
    round2(r.satDist[5]),
    round2(r.indexS),
    round2(r.gap),
    round2(r.impSatisf),
    r.lowScoreCount,
  ]);
}

export function populateCsiSummarySheet(sheet: ExcelJS.Worksheet, summary: CsiSummaryResult): void {
  sheet.addRow([`LAPORAN EVALUASI KEPUASAN PELANGGAN (CSI) — ${COMPANY_NAME}`]);
  sheet.addRow(["Waktu Ekspor (WIB)", formatWibDateTime(new Date())]);
  sheet.addRow(["Total Responden", summary.matrix.respondentCount]);
  sheet.addRow(["CSI Total (%)", round2(summary.matrix.csiTotal)]);
  sheet.addRow(["Predikat Mutu", summary.matrix.predicate.labelId]);
  sheet.addRow(["Rata-rata Indeks I", round2(summary.matrix.avgI)]);
  sheet.addRow(["Rata-rata Indeks S", round2(summary.matrix.avgS)]);
  sheet.addRow([]);

  const catHeader = sheet.addRow(["Kode Kategori", "Nama Kategori", "Indikator Terukur", "CSI Kategori (%)", "Predikat"]);
  styleHeaderRow(catHeader);
  for (const cat of summary.byCategory) {
    sheet.addRow([
      sanitizeSpreadsheetValue(cat.code),
      sanitizeSpreadsheetValue(cat.nameId),
      cat.ratedCount,
      round2(cat.csiPct),
      sanitizeSpreadsheetValue(cat.predicate.labelId),
    ]);
  }

  sheet.addRow([]);
  const projHeader = sheet.addRow(["Kode Proyek", "Nama Proyek", "Responden", "CSI Proyek (%)", "Predikat"]);
  styleHeaderRow(projHeader);
  for (const proj of summary.byProject) {
    sheet.addRow([
      sanitizeSpreadsheetValue(proj.projectCode),
      sanitizeSpreadsheetValue(proj.projectName),
      proj.respondentCount,
      round2(proj.csiTotal),
      sanitizeSpreadsheetValue(proj.predicate.labelId),
    ]);
  }

  sheet.getColumn(1).width = 24;
  sheet.getColumn(2).width = 48;
  sheet.getColumn(3).width = 20;
  sheet.getColumn(4).width = 18;
  sheet.getColumn(5).width = 22;
}

export function exportSurveysToCsv(surveys: readonly ExportSurveyRecord[]): string {
  return toSafeCsv(SURVEY_EXPORT_HEADERS, buildSurveyExportRows(surveys));
}

export async function exportSurveysToXlsx(surveys: readonly ExportSurveyRecord[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = COMPANY_NAME;
  const ws = wb.addWorksheet(SURVEY_SHEET_NAMES.EXPORT);
  addSafeWorksheetRows(ws, SURVEY_EXPORT_HEADERS, buildSurveyExportRows(surveys));
  return writeWorkbook(wb);
}

export function exportCsiMatrixToCsv(summary: CsiSummaryResult): string {
  return toSafeCsv(CSI_MATRIX_HEADERS, buildCsiMatrixExportRows(summary));
}

export async function exportCsiMatrixToXlsx(summary: CsiSummaryResult): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = COMPANY_NAME;
  const wsSummary = wb.addWorksheet("Ringkasan & CSI");
  populateCsiSummarySheet(wsSummary, summary);

  const wsMatrix = wb.addWorksheet("Matriks CSI");
  addSafeWorksheetRows(wsMatrix, CSI_MATRIX_HEADERS, buildCsiMatrixExportRows(summary));
  return writeWorkbook(wb);
}
