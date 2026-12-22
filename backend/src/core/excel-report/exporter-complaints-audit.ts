import { COMPANY_NAME } from "@kawan-lrs/shared";
import ExcelJS from "exceljs";
import type { CsiSummaryResult } from "../csi-engine/index.js";
import {
  addSafeWorksheetRows,
  writeWorkbook,
  type ExportAuditLogRecord,
  type ExportComplaintRecord,
  type ExportSurveyRecord,
} from "./exporter-helpers.js";
import {
  buildSurveyExportRows,
  populateCsiSummarySheet,
  SURVEY_EXPORT_HEADERS,
} from "./exporter-surveys.js";
import { formatWibDate, formatWibDateTime, formatWibTime, toSafeCsv } from "./sanitize.js";
import { COMPLAINT_SHEET_NAMES, SURVEY_SHEET_NAMES } from "./templates.js";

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
