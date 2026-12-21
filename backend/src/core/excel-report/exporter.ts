import { COMPANY_NAME, INDICATOR_CODES, type SurveyCategoryCode } from "@kawan-lrs/shared";
import ExcelJS from "exceljs";
import type { CsiSummaryResult } from "../csi-engine/index.js";
import {
  formatWibDate,
  formatWibDateTime,
  formatWibTime,
  sanitizeSpreadsheetValue,
  toSafeCsv,
} from "./sanitize.js";
import { COMPLAINT_SHEET_NAMES, SURVEY_SHEET_NAMES } from "./templates.js";

export interface ExportSurveyAnswer {
  readonly indicatorCode: string;
  readonly importanceScore: number;
  readonly satisfactionScore: number;
  readonly lowScoreReason?: string | null;
}

export interface ExportSurveyRecord {
  readonly referenceNo: string;
  readonly submittedAt: Date | string;
  readonly projectCodeSnapshot?: string | null;
  readonly projectNameSnapshot: string;
  readonly category: SurveyCategoryCode;
  readonly clientName: string;
  readonly clientInstitution?: string | null;
  readonly clientSection?: string | null;
  readonly clientRole?: string | null;
  readonly accompanyingPersonnelName?: string | null;
  readonly generalNotes?: string | null;
  readonly hasLowScore: boolean;
  readonly answers: readonly ExportSurveyAnswer[];
}

export interface ExportComplaintRecord {
  readonly ticketNo: string;
  readonly submittedAt: Date | string;
  readonly projectCodeSnapshot?: string | null;
  readonly projectNameSnapshot: string;
  readonly reporterName: string;
  readonly reporterCompany?: string | null;
  readonly reporterContact?: string | null;
  readonly complaintType: "TEKNIS" | "NON_TEKNIS";
  readonly urgency: string;
  readonly description: string;
  readonly status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  readonly slaDueAt: Date | string;
  readonly picName?: string | null;
  readonly projectManagerName?: string | null;
  readonly siteManagerName?: string | null;
  readonly projectAdminName?: string | null;
  readonly rootCauseAnalysis?: string | null;
  readonly correctiveAction?: string | null;
  readonly preventiveAction?: string | null;
}

export interface ExportAuditLogRecord {
  readonly id: string;
  readonly createdAt: Date | string;
  readonly actorName: string;
  readonly actorEmail?: string | null;
  readonly module: string;
  readonly action: string;
  readonly targetType?: string | null;
  readonly targetRef?: string | null;
  readonly reason?: string | null;
  readonly ipAddress?: string | null;
}

const SURVEY_EXPORT_HEADERS: readonly string[] = [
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

const COMPLAINT_EXPORT_HEADERS: readonly string[] = [
  "No Tiket",
  "Tanggal Keluhan",
  "Waktu WIB",
  "Kode Proyek",
  "Nama Proyek",
  "Nama Pelapor",
  "Instansi Pelapor",
  "Kontak Pelapor",
  "Jenis Keluhan",
  "Urgensi",
  "Uraian Keluhan",
  "Status Keluhan",
  "Batas SLA (WIB)",
  "PIC",
  "Pimpinan Proyek",
  "Site Manager",
  "Admin Proyek",
  "Analisa Penyebab (RCA)",
  "Tindakan Koreksi",
  "Tindakan Pencegahan (CAPA)",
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

const AUDIT_LOG_HEADERS: readonly string[] = [
  "ID",
  "Waktu (WIB)",
  "Pelaku",
  "Email Pelaku",
  "Modul",
  "Aksi",
  "Tipe Target",
  "Referensi Target",
  "Keterangan / Alasan",
  "Alamat IP",
];

function styleHeaderRow(row: ExcelJS.Row): void {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF003B73" },
  };
  row.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  row.height = 24;
}

function addSafeWorksheetRows(
  sheet: ExcelJS.Worksheet,
  headers: readonly string[],
  rows: readonly (readonly unknown[])[],
): void {
  const headerRow = sheet.addRow(headers.map((h) => sanitizeSpreadsheetValue(h)));
  styleHeaderRow(headerRow);
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  for (const row of rows) {
    sheet.addRow(row.map((cell) => sanitizeSpreadsheetValue(cell)));
  }

  sheet.columns.forEach((col) => {
    let maxLen = 10;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const len = String(cell.value ?? "").length;
      if (len > maxLen) maxLen = len;
    });
    col.width = Math.min(46, Math.max(11, maxLen + 3));
  });
}

function buildSurveyExportRows(surveys: readonly ExportSurveyRecord[]): unknown[][] {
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

function formatComplaintTypeLabel(type: "TEKNIS" | "NON_TEKNIS"): string {
  return type === "NON_TEKNIS" ? "Non Teknis" : "Teknis";
}

function formatComplaintStatusLabel(status: "OPEN" | "IN_PROGRESS" | "RESOLVED"): string {
  if (status === "RESOLVED") return "Resolved";
  if (status === "IN_PROGRESS") return "In Progress";
  return "Open";
}

function buildComplaintExportRows(complaints: readonly ExportComplaintRecord[]): unknown[][] {
  return complaints.map((c) => [
    c.ticketNo,
    formatWibDate(c.submittedAt),
    formatWibTime(c.submittedAt),
    c.projectCodeSnapshot ?? "GENERAL",
    c.projectNameSnapshot,
    c.reporterName,
    c.reporterCompany ?? "",
    c.reporterContact ?? "",
    formatComplaintTypeLabel(c.complaintType),
    c.urgency,
    c.description,
    formatComplaintStatusLabel(c.status),
    formatWibDateTime(c.slaDueAt),
    c.picName ?? "",
    c.projectManagerName ?? "",
    c.siteManagerName ?? "",
    c.projectAdminName ?? "",
    c.rootCauseAnalysis ?? "",
    c.correctiveAction ?? "",
    c.preventiveAction ?? "",
  ]);
}

function round2(n: number): number {
  return Number(n.toFixed(2));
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

function buildAuditLogExportRows(logs: readonly ExportAuditLogRecord[]): unknown[][] {
  return logs.map((l) => [
    l.id,
    formatWibDateTime(l.createdAt),
    l.actorName,
    l.actorEmail ?? "",
    l.module,
    l.action,
    l.targetType ?? "",
    l.targetRef ?? "",
    l.reason ?? "",
    l.ipAddress ?? "",
  ]);
}

async function writeWorkbook(workbook: ExcelJS.Workbook): Promise<Buffer> {
  const arr = await workbook.xlsx.writeBuffer();
  return Buffer.from(arr);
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

export function exportComplaintsToCsv(complaints: readonly ExportComplaintRecord[]): string {
  return toSafeCsv(COMPLAINT_EXPORT_HEADERS, buildComplaintExportRows(complaints));
}

export async function exportComplaintsToXlsx(complaints: readonly ExportComplaintRecord[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = COMPANY_NAME;
  const ws = wb.addWorksheet(COMPLAINT_SHEET_NAMES.EXPORT);
  addSafeWorksheetRows(ws, COMPLAINT_EXPORT_HEADERS, buildComplaintExportRows(complaints));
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

export function exportAuditLogsToCsv(logs: readonly ExportAuditLogRecord[]): string {
  return toSafeCsv(AUDIT_LOG_HEADERS, buildAuditLogExportRows(logs));
}

export async function exportAuditLogsToXlsx(logs: readonly ExportAuditLogRecord[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = COMPANY_NAME;
  const ws = wb.addWorksheet("Audit Trail");
  addSafeWorksheetRows(ws, AUDIT_LOG_HEADERS, buildAuditLogExportRows(logs));
  return writeWorkbook(wb);
}

function populateCsiSummarySheet(sheet: ExcelJS.Worksheet, summary: CsiSummaryResult): void {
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

/**
 * Exporter gabungan 3 sheet (`Ringkasan & CSI`, `Data Survei`, `Data Keluhan`)
 * yang kompatibel untuk diimpor ulang (round-trip) oleh Smart Importer.
 */
export async function exportCombinedReportXlsx(params: {
  readonly csiSummary: CsiSummaryResult;
  readonly surveys: readonly ExportSurveyRecord[];
  readonly complaints: readonly ExportComplaintRecord[];
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = COMPANY_NAME;

  const wsSummary = wb.addWorksheet("Ringkasan & CSI");
  populateCsiSummarySheet(wsSummary, params.csiSummary);

  const wsSurveys = wb.addWorksheet(SURVEY_SHEET_NAMES.EXPORT);
  addSafeWorksheetRows(wsSurveys, SURVEY_EXPORT_HEADERS, buildSurveyExportRows(params.surveys));

  const wsComplaints = wb.addWorksheet(COMPLAINT_SHEET_NAMES.EXPORT);
  addSafeWorksheetRows(wsComplaints, COMPLAINT_EXPORT_HEADERS, buildComplaintExportRows(params.complaints));

  return writeWorkbook(wb);
}
