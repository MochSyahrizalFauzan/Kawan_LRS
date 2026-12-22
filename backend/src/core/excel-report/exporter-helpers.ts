import type { SurveyCategoryCode } from "@kawan-lrs/shared";
import type ExcelJS from "exceljs";
import { sanitizeSpreadsheetValue } from "./sanitize.js";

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

export function styleHeaderRow(row: ExcelJS.Row): void {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF003B73" },
  };
  row.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  row.height = 24;
}

export function addSafeWorksheetRows(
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

export function round2(n: number): number {
  return Number(n.toFixed(2));
}

export async function writeWorkbook(workbook: ExcelJS.Workbook): Promise<Buffer> {
  const arr = await workbook.xlsx.writeBuffer();
  return Buffer.from(arr);
}
