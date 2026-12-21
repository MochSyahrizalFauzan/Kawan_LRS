import {
  INDICATOR_CODES,
  LOW_SATISFACTION_THRESHOLD,
  SURVEY_CATEGORIES,
  type SurveyCategoryCode,
} from "@kawan-lrs/shared";
import ExcelJS from "exceljs";
import { toWibPeriod } from "../csi-engine/index.js";
import { formatWibDate, parseCsvToAoa } from "./sanitize.js";
import { COMPLAINT_SHEET_NAMES, SURVEY_SHEET_NAMES } from "./templates.js";

export type DetectedWorkbookFormat = "template" | "legacy_lrs" | "system_export" | "generic";

export interface WorkbookDetectionResult {
  readonly format: DetectedWorkbookFormat;
  readonly primarySheet: string | null;
  readonly monitoringSheet: string | null;
  readonly projectSheets: readonly string[];
  readonly ignoredSheets: readonly string[];
  readonly sheetNames: readonly string[];
}

export interface AutoAdjustmentItem {
  readonly code: string;
  readonly label: string;
  readonly count: number;
  readonly severity: "info" | "warning";
  readonly examples?: readonly string[];
}

export interface ImportRowIssue {
  readonly row: number;
  readonly reason: string;
}

export interface ParsedSurveyAnswer {
  readonly category: SurveyCategoryCode;
  readonly indicatorCode: string;
  readonly importanceScore: number;
  readonly satisfactionScore: number;
  readonly lowScoreReason: string | null;
}

export interface ParsedSurveyRecord {
  readonly sourceRow: number;
  readonly category: SurveyCategoryCode;
  readonly projectCode: string | null;
  readonly projectName: string;
  readonly clientName: string;
  readonly clientInstitution: string | null;
  readonly clientSection: string | null;
  readonly clientRole: string | null;
  readonly accompanyingPersonnelName: string | null;
  readonly generalNotes: string | null;
  readonly submittedAt: Date;
  readonly periodYear: number;
  readonly periodMonth: number;
  readonly datePrecision: "exact" | "date_only" | "year_only";
  readonly hasLowScore: boolean;
  readonly duplicateKey: string;
  readonly answers: readonly ParsedSurveyAnswer[];
}

export interface SurveyImportPreview {
  readonly detection: WorkbookDetectionResult;
  readonly totalSourceRows: number;
  readonly splitRowCount: number;
  readonly breakdown: Readonly<Record<SurveyCategoryCode, number>>;
  readonly validRecords: readonly ParsedSurveyRecord[];
  readonly skippedDuplicates: readonly {
    readonly row: number;
    readonly clientName: string;
    readonly projectName: string;
    readonly category: SurveyCategoryCode;
  }[];
  readonly warnings: readonly ImportRowIssue[];
  readonly errors: readonly ImportRowIssue[];
  readonly autoAdjustments: readonly AutoAdjustmentItem[];
}

export interface ParsedComplaintRecord {
  readonly sourceRow: number;
  readonly projectCode: string | null;
  readonly projectName: string;
  readonly reporterName: string;
  readonly reporterCompany: string | null;
  readonly reporterContact: string | null;
  readonly complaintType: "TEKNIS" | "NON_TEKNIS";
  readonly urgency: "RENDAH" | "SEDANG" | "TINGGI" | "KRITIS";
  readonly title: string;
  readonly description: string;
  readonly status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  readonly submittedAt: Date;
  readonly periodYear: number;
  readonly periodMonth: number;
  readonly picName: string | null;
  readonly projectManagerName: string | null;
  readonly siteManagerName: string | null;
  readonly projectAdminName: string | null;
  readonly rootCauseAnalysis: string | null;
  readonly correctiveAction: string | null;
  readonly preventiveAction: string | null;
  readonly duplicateKey: string;
}

export interface ComplaintImportPreview {
  readonly detection: WorkbookDetectionResult;
  readonly totalSourceRows: number;
  readonly breakdown: Readonly<Record<"OPEN" | "IN_PROGRESS" | "RESOLVED", number>>;
  readonly validRecords: readonly ParsedComplaintRecord[];
  readonly skippedDuplicates: readonly {
    readonly row: number;
    readonly projectName: string;
    readonly description: string;
  }[];
  readonly warnings: readonly ImportRowIssue[];
  readonly errors: readonly ImportRowIssue[];
  readonly autoAdjustments: readonly AutoAdjustmentItem[];
}

export class SpreadsheetParseError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = "SpreadsheetParseError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

const LEGACY_IGNORED_SHEETS = new Set([
  "resume",
  "resume2024",
  "copy of resume",
  "analisa",
  "analisa kategori",
  "jumlahresponden",
  "fu responden",
  "kalkulator bulanan",
  "kotretan",
  "ringkasan_validasi",
  "panduan_&_referensi",
  "monitoring proyek",
  "keluhan",
]);

const LEGACY_CANCEL_SHEETS = new Set(["ap (cancel)"]);
const EMPTY_PLACEHOLDERS = new Set(["", "-", "–", "—", "n/a", "na", "n.a", "tj", "t/j", "t.j", "null", "none", "kosong"]);
const VALID_INDICATOR_SET = new Set<string>(INDICATOR_CODES);

const FALLBACK_TEXT = {
  ANONYMOUS_RESPONDENT: "NN (Anonim)",
  HISTORICAL_LOW_SCORE_REASON: "(Data impor historis — tanpa keterangan tertulis)",
  ANONYMOUS_REPORTER: "Pelapor Historis (Import Excel)",
  GENERAL_PROJECT_NAME: "Survei Umum (Non-Kontrak)",
} as const;

const SURVEY_HEADER_ALIASES = {
  tanggal: ["tanggal_survei", "tanggal", "tgl", "timestamp", "waktu_submit", "submitted_at", "date"],
  waktu: ["waktu_wib", "waktu", "jam", "time"],
  tahun: ["tahun", "year"],
  kode_proyek: ["kode_proyek", "project_code", "no_kontrak"],
  nama_proyek: ["proyek", "nama_proyek", "project_name", "project"],
  nama_responden: ["nama_responden", "nama", "client_name", "responden"],
  instansi: ["instansi", "perusahaan", "company", "klien", "client_company"],
  bagian: ["bagian", "divisi", "unit", "departemen", "department"],
  jabatan: ["jabatan", "posisi", "role", "position"],
  personel_pendamping: ["personel_pendamping", "pendamping", "accompanying_personnel", "pic_pendamping", "personel"],
  kategori: ["kategori", "kategori_survei", "category", "category_id", "fasa"],
  alasan_rendah: ["alasan_skor_4", "alasan_skor_rendah", "alasan", "low_score_reason"],
  saran: ["saran_masukan", "saran", "masukan", "komentar", "general_notes", "catatan"],
} as const;

const COMPLAINT_HEADER_ALIASES = {
  tanggal: ["tanggal_keluhan", "tanggal", "tgl", "created_at", "timestamp", "date"],
  waktu: ["waktu_wib", "waktu", "jam", "time"],
  tahun: ["tahun", "year"],
  kode_proyek: ["kode_proyek", "project_code", "no_kontrak"],
  nama_proyek: ["nama_proyek", "proyek", "project_name", "project"],
  nama_pelapor: ["nama_pelapor", "pelapor", "reporter_name", "nama"],
  instansi_pelapor: ["instansi_pelapor", "instansi", "perusahaan", "reporter_company"],
  kontak_pelapor: ["kontak_pelapor", "kontak", "email", "no_hp", "reporter_contact"],
  jenis_keluhan: ["jenis_keluhan", "kategori_keluhan", "kategori", "category"],
  uraian_keluhan: ["uraian_keluhan", "keluhan", "deskripsi", "description", "masalah"],
  urgensi: ["urgensi", "urgency", "prioritas", "priority"],
  pimpinan_proyek: ["pimpinan_proyek", "pm", "project_manager"],
  site_manager: ["site_manager", "sm"],
  admin_proyek: ["admin_proyek"],
  analisa_penyebab: ["analisa_penyebab_rca", "analisa_penyebab", "akar_masalah", "rca", "root_cause"],
  tindakan_koreksi: ["tindakan_koreksi", "action_taken", "solusi", "koreksi"],
  tindakan_pencegahan: ["tindakan_pencegahan_capa", "tindakan_pencegahan", "capa", "preventive_action", "pencegahan"],
  pic: ["pic", "penanggung_jawab", "pic_name", "pic_penanganan"],
  status: ["status_keluhan", "status"],
} as const;

function cleanStr(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val).trim().replace(/\s+/g, " ");
}

function normalizeHeaderKey(raw: unknown): string {
  return cleanStr(raw)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Deteksi header biner `.xls` lama (OLE2 Compound File Binary Format: `D0 CF 11 E0`).
 */
export function isLegacyBinaryXlsBuffer(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0
  );
}

function isZipXlsxBuffer(buffer: Buffer): boolean {
  return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
}

function unwrapExcelCellValue(val: ExcelJS.CellValue): unknown {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) return val;
  if (typeof val === "object") {
    if ("result" in val && val.result !== undefined) {
      return val.result;
    }
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text).join("");
    }
    if ("text" in val && typeof val.text === "string") {
      return val.text;
    }
    return "";
  }
  return val;
}

interface LoadedSheets {
  readonly sheetNames: string[];
  readonly sheets: Map<string, unknown[][]>;
}

async function loadSpreadsheetSheets(buffer: Buffer, fileName = ""): Promise<LoadedSheets> {
  if (buffer.length === 0) {
    throw new SpreadsheetParseError("EMPTY_FILE", "Berkas spreadsheet kosong.");
  }

  if (isLegacyBinaryXlsBuffer(buffer)) {
    throw new SpreadsheetParseError(
      "UNSUPPORTED_LEGACY_XLS",
      "Format file biner .xls lama (Excel 97–2003, header D0 CF 11 E0) tidak didukung secara langsung. Silakan simpan ulang (Save As) menjadi .xlsx atau .csv lalu unggah kembali.",
    );
  }

  const lowerName = fileName.trim().toLowerCase();
  const treatAsCsv = lowerName.endsWith(".csv") || !isZipXlsxBuffer(buffer);

  if (treatAsCsv) {
    const aoa = parseCsvToAoa(buffer);
    const sheets = new Map<string, unknown[][]>([["CSV", aoa]]);
    return { sheetNames: ["CSV"], sheets };
  }

  const workbook = new ExcelJS.Workbook();
  // @ts-expect-error ExcelJS typings still reference pre-Node22 Buffer<ArrayBufferLike>
  await workbook.xlsx.load(buffer);

  const sheetNames: string[] = [];
  const sheets = new Map<string, unknown[][]>();

  workbook.eachSheet((ws) => {
    sheetNames.push(ws.name);
    const aoa: unknown[][] = [];
    const maxCol = ws.columnCount;
    for (let r = 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const values: unknown[] = [];
      for (let c = 1; c <= maxCol; c++) {
        values.push(unwrapExcelCellValue(row.getCell(c).value));
      }
      aoa.push(values);
    }
    sheets.set(ws.name, aoa);
  });

  return { sheetNames, sheets };
}

function findSheetInsensitive(sheetNames: readonly string[], target: string): string | null {
  const low = target.trim().toLowerCase();
  return sheetNames.find((n) => n.trim().toLowerCase() === low) ?? null;
}

function detectWorkbookFormat(sheetNames: readonly string[], mode: "survey" | "complaint"): WorkbookDetectionResult {
  const ignored = sheetNames.filter((n) => LEGACY_IGNORED_SHEETS.has(n.trim().toLowerCase()));
  const monitoringSheet = findSheetInsensitive(sheetNames, SURVEY_SHEET_NAMES.MONITORING);

  if (mode === "survey") {
    const templateSheet =
      findSheetInsensitive(sheetNames, SURVEY_SHEET_NAMES.TEMPLATE) ??
      findSheetInsensitive(sheetNames, SURVEY_SHEET_NAMES.LEGACY_TEMPLATE);
    if (templateSheet) {
      return {
        format: "template",
        primarySheet: templateSheet,
        monitoringSheet,
        projectSheets: [],
        ignoredSheets: sheetNames.filter((n) => n !== templateSheet),
        sheetNames,
      };
    }

    const exportSheet = findSheetInsensitive(sheetNames, SURVEY_SHEET_NAMES.EXPORT);
    const summarySheet = findSheetInsensitive(sheetNames, "Ringkasan & CSI");
    if (exportSheet && summarySheet) {
      return {
        format: "system_export",
        primarySheet: exportSheet,
        monitoringSheet,
        projectSheets: [],
        ignoredSheets: sheetNames.filter((n) => n !== exportSheet),
        sheetNames,
      };
    }

    const allSheet = findSheetInsensitive(sheetNames, SURVEY_SHEET_NAMES.LEGACY_ALL);
    if (allSheet) {
      const projectSheets = sheetNames.filter((name) => {
        const low = name.trim().toLowerCase();
        return name !== allSheet && !LEGACY_IGNORED_SHEETS.has(low) && !LEGACY_CANCEL_SHEETS.has(low);
      });
      return {
        format: "legacy_lrs",
        primarySheet: allSheet,
        monitoringSheet,
        projectSheets,
        ignoredSheets: ignored,
        sheetNames,
      };
    }

    if (exportSheet) {
      return {
        format: "system_export",
        primarySheet: exportSheet,
        monitoringSheet,
        projectSheets: [],
        ignoredSheets: sheetNames.filter((n) => n !== exportSheet),
        sheetNames,
      };
    }

    return {
      format: "generic",
      primarySheet: sheetNames[0] ?? null,
      monitoringSheet,
      projectSheets: [],
      ignoredSheets: sheetNames.slice(1),
      sheetNames,
    };
  }

  // mode === "complaint"
  const templateSheet =
    findSheetInsensitive(sheetNames, COMPLAINT_SHEET_NAMES.TEMPLATE) ??
    findSheetInsensitive(sheetNames, COMPLAINT_SHEET_NAMES.LEGACY_TEMPLATE);
  if (templateSheet) {
    return {
      format: "template",
      primarySheet: templateSheet,
      monitoringSheet,
      projectSheets: [],
      ignoredSheets: sheetNames.filter((n) => n !== templateSheet),
      sheetNames,
    };
  }

  const exportSheet = findSheetInsensitive(sheetNames, COMPLAINT_SHEET_NAMES.EXPORT);
  const summarySheet = findSheetInsensitive(sheetNames, "Ringkasan & CSI");
  if (exportSheet && summarySheet) {
    return {
      format: "system_export",
      primarySheet: exportSheet,
      monitoringSheet,
      projectSheets: [],
      ignoredSheets: sheetNames.filter((n) => n !== exportSheet),
      sheetNames,
    };
  }

  const legacySheet = findSheetInsensitive(sheetNames, COMPLAINT_SHEET_NAMES.LEGACY);
  if (legacySheet) {
    return {
      format: "legacy_lrs",
      primarySheet: legacySheet,
      monitoringSheet,
      projectSheets: [],
      ignoredSheets: sheetNames.filter((n) => n !== legacySheet),
      sheetNames,
    };
  }

  if (exportSheet) {
    return {
      format: "system_export",
      primarySheet: exportSheet,
      monitoringSheet,
      projectSheets: [],
      ignoredSheets: sheetNames.filter((n) => n !== exportSheet),
      sheetNames,
    };
  }

  return {
    format: "generic",
    primarySheet: sheetNames[0] ?? null,
    monitoringSheet,
    projectSheets: [],
    ignoredSheets: sheetNames.slice(1),
    sheetNames,
  };
}

interface ParsedDateInfo {
  readonly date: Date;
  readonly year: number;
  readonly month: number;
  readonly precision: "exact" | "date_only" | "year_only";
}

function buildWibDate(
  year: number,
  month: number,
  day: number,
  hour = 9,
  min = 0,
  sec = 0,
  precision: "exact" | "date_only" | "year_only" = "exact",
): ParsedDateInfo | null {
  if (!Number.isInteger(year) || year < 1990 || year > 2100) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;

  const pad = (n: number) => String(n).padStart(2, "0");
  const iso = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(min)}:${pad(sec)}+07:00`;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return { date: dt, year, month, precision };
}

function parseFlexibleDate(dateVal: unknown, timeVal?: unknown, yearFallback?: unknown): ParsedDateInfo | null {
  const rawTime = cleanStr(timeVal);
  const rawYear = cleanStr(yearFallback);

  let overrideHour: number | null = null;
  let overrideMin: number | null = null;
  let overrideSec = 0;
  if (rawTime) {
    const tm = rawTime.match(/(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?/);
    if (tm) {
      overrideHour = Math.min(23, Math.max(0, Number.parseInt(tm[1], 10)));
      overrideMin = Math.min(59, Math.max(0, Number.parseInt(tm[2], 10)));
      overrideSec = tm[3] ? Math.min(59, Math.max(0, Number.parseInt(tm[3], 10))) : 0;
    }
  }

  const withTime = (y: number, m: number, d: number, hh = 9, mm = 0, ss = 0, precision: "exact" | "date_only" | "year_only" = "exact") =>
    buildWibDate(y, m, d, overrideHour ?? hh, overrideMin ?? mm, overrideHour !== null ? overrideSec : ss, precision);

  if (dateVal instanceof Date && !Number.isNaN(dateVal.getTime())) {
    const period = toWibPeriod(dateVal);
    if (!period) return null;
    return {
      date: dateVal,
      year: period.year,
      month: period.month,
      precision: "exact",
    };
  }

  if (typeof dateVal === "number" && Number.isFinite(dateVal)) {
    if (dateVal >= 2000 && dateVal <= 2100 && Number.isInteger(dateVal)) {
      return withTime(dateVal, 1, 1, 9, 0, 0, "year_only");
    }
    if (dateVal > 20000 && dateVal < 90000) {
      const utcDays = Math.floor(dateVal - 25569);
      const frac = dateVal - Math.floor(dateVal);
      const totalSecs = Math.round(frac * 86400);
      const d = new Date(utcDays * 86400 * 1000);
      const hh = Math.floor(totalSecs / 3600) % 24;
      const mm = Math.floor((totalSecs % 3600) / 60);
      const ss = totalSecs % 60;
      return withTime(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), hh, mm, ss, "exact");
    }
  }

  const rawDate = cleanStr(dateVal);
  if (rawDate && !EMPTY_PLACEHOLDERS.has(rawDate.toLowerCase())) {
    if (/^\d{5}(?:\.\d+)?$/.test(rawDate)) {
      return parseFlexibleDate(Number(rawDate), timeVal, yearFallback);
    }

    const isoMatch = rawDate.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?)?/);
    if (isoMatch) {
      return withTime(
        Number.parseInt(isoMatch[1], 10),
        Number.parseInt(isoMatch[2], 10),
        Number.parseInt(isoMatch[3], 10),
        isoMatch[4] ? Number.parseInt(isoMatch[4], 10) : 9,
        isoMatch[5] ? Number.parseInt(isoMatch[5], 10) : 0,
        isoMatch[6] ? Number.parseInt(isoMatch[6], 10) : 0,
        isoMatch[4] ? "exact" : "date_only",
      );
    }

    const slashMatch = rawDate.match(
      /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*(AM|PM)?)?/i,
    );
    if (slashMatch) {
      const p1 = Number.parseInt(slashMatch[1], 10);
      const p2 = Number.parseInt(slashMatch[2], 10);
      let yr = Number.parseInt(slashMatch[3], 10);
      if (yr < 100) yr += 2000;
      const isUs = p2 > 12 && p1 <= 12;
      const day = isUs ? p2 : p1;
      const month = isUs ? p1 : p2;

      let hh = slashMatch[4] ? Number.parseInt(slashMatch[4], 10) : 9;
      const mm = slashMatch[5] ? Number.parseInt(slashMatch[5], 10) : 0;
      const ss = slashMatch[6] ? Number.parseInt(slashMatch[6], 10) : 0;
      const ampm = (slashMatch[7] ?? "").toUpperCase();
      if (ampm === "PM" && hh < 12) hh += 12;
      if (ampm === "AM" && hh === 12) hh = 0;

      return withTime(yr, month, day, hh, mm, ss, slashMatch[4] ? "exact" : "date_only");
    }

    const yrOnly = rawDate.match(/^(20\d{2})$/);
    if (yrOnly) {
      return withTime(Number.parseInt(yrOnly[1], 10), 1, 1, 9, 0, 0, "year_only");
    }
  }

  const yMatch = rawYear.match(/(20\d{2})/);
  if (yMatch) {
    return withTime(Number.parseInt(yMatch[1], 10), 1, 1, 9, 0, 0, "year_only");
  }

  return null;
}

function sanitizeScoreValue(val: unknown): {
  value: number | null;
  status: "valid" | "empty" | "ignored_zero" | "ignored_placeholder" | "clamped";
  raw: unknown;
} {
  if (val === null || val === undefined || val === "") {
    return { value: null, status: "empty", raw: val };
  }

  if (typeof val === "number") {
    if (!Number.isFinite(val)) return { value: null, status: "ignored_placeholder", raw: val };
    if (val === 0) return { value: null, status: "ignored_zero", raw: val };
    const rounded = Math.round(val);
    if (rounded < 1 || rounded > 5) {
      return { value: Math.min(5, Math.max(1, rounded)), status: "clamped", raw: val };
    }
    return { value: rounded, status: "valid", raw: val };
  }

  const str = cleanStr(val);
  if (EMPTY_PLACEHOLDERS.has(str.toLowerCase())) {
    return { value: null, status: "ignored_placeholder", raw: val };
  }

  const numStr = str.replace(",", ".");
  if (/^[+-]?\d+(?:\.\d+)?$/.test(numStr)) {
    const n = Number(numStr);
    if (n === 0) return { value: null, status: "ignored_zero", raw: val };
    const rounded = Math.round(n);
    if (rounded < 1 || rounded > 5) {
      return { value: Math.min(5, Math.max(1, rounded)), status: "clamped", raw: val };
    }
    return { value: rounded, status: "valid", raw: val };
  }

  return { value: null, status: "ignored_placeholder", raw: val };
}

function parseScoreHeader(rawHeader: unknown): { type: "imp" | "sat"; code: string } | null {
  const clean = cleanStr(rawHeader).toLowerCase();
  if (!clean) return null;

  let type: "imp" | "sat" | null = null;
  if (/\b(kpt|kepentingan|imp|importance)\b/.test(clean) || /^kpt[_\s-]?/.test(clean)) {
    type = "imp";
  } else if (/\b(kps|kepuasan|sat|satisfaction)\b/.test(clean) || /^kps[_\s-]?/.test(clean)) {
    type = "sat";
  }
  if (!type) return null;

  const match =
    clean.match(/\b([abcd])\s*[-_.]?\s*(\d{1,2})\b/i) ??
    clean.match(/(?:kpt|kps|imp|sat)[_\s-]*([abcd])(\d{1,2})\b/i);
  if (!match) return null;

  return {
    type,
    code: `${match[1].toUpperCase()}${Number.parseInt(match[2], 10)}`,
  };
}

function detectSurveyHeaderRow(aoa: readonly unknown[][]): number {
  const maxScan = Math.min(aoa.length, 35);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < maxScan; i++) {
    const row = aoa[i] ?? [];
    let scoreCols = 0;
    let metaHits = 0;

    for (const cell of row) {
      const raw = cleanStr(cell);
      if (!raw) continue;
      if (parseScoreHeader(raw)) {
        scoreCols += 1;
        continue;
      }
      const norm = normalizeHeaderKey(raw);
      if (
        (SURVEY_HEADER_ALIASES.nama_responden as readonly string[]).includes(norm) ||
        (SURVEY_HEADER_ALIASES.nama_proyek as readonly string[]).includes(norm) ||
        (SURVEY_HEADER_ALIASES.tanggal as readonly string[]).includes(norm)
      ) {
        metaHits += 1;
      }
    }

    const totalScore = scoreCols * 3 + metaHits * 2;
    if (totalScore > bestScore && scoreCols >= 2) {
      bestScore = totalScore;
      bestIdx = i;
    }
  }

  return bestIdx;
}

function parseLowScoreReasonsMap(rawReasonText: string): Map<string, string> {
  const map = new Map<string, string>();
  const text = cleanStr(rawReasonText);
  if (!text) return map;

  for (const part of text.split(/[;\n]+/)) {
    const m = part.trim().match(/^([ABC]\d{1,2})\s*[:-]\s*(.+)$/i);
    if (m) {
      map.set(m[1].toUpperCase(), m[2].trim());
    }
  }
  return map;
}

export function buildSurveyDuplicateKey(params: {
  readonly clientName: string;
  readonly projectName: string;
  readonly category: SurveyCategoryCode;
  readonly submittedAt: Date;
}): string {
  return [
    params.clientName.trim().toLowerCase(),
    params.projectName.trim().toLowerCase(),
    params.category,
    formatWibDate(params.submittedAt),
  ].join("::");
}

export function buildComplaintDuplicateKey(params: {
  readonly projectName: string;
  readonly description: string;
  readonly periodYear: number;
}): string {
  return [
    params.projectName.trim().toLowerCase(),
    params.description.trim().toLowerCase().replace(/\s+/g, " "),
    String(params.periodYear),
  ].join("::");
}

function isSummaryOrFormulaRow(row: readonly unknown[], respondentName: string, projectName: string): boolean {
  const joined = `${respondentName} ${projectName}`.trim().toLowerCase();
  if (/^(total|jumlah|rata[\s-]*rata|average|mean|csi|grand total)\b/.test(joined)) {
    return true;
  }
  const firstNonEmpty = cleanStr(row.find((c) => cleanStr(c) !== ""));
  return /^(total|jumlah|rata[\s-]*rata|average|csi)\b/i.test(firstNonEmpty);
}

export interface ParseSurveyOptions {
  readonly fileName?: string;
  readonly existingDuplicateKeys?: ReadonlySet<string>;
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

  const emptyBreakdown: Record<SurveyCategoryCode, number> = { A: 0, B: 0, C: 0 };
  if (!detection.primarySheet) {
    return {
      detection,
      totalSourceRows: 0,
      splitRowCount: 0,
      breakdown: emptyBreakdown,
      validRecords: [],
      skippedDuplicates: [],
      warnings: [],
      errors: [{ row: 0, reason: "Tidak ditemukan sheet data survei yang valid pada berkas." }],
      autoAdjustments: [],
    };
  }

  const aoa = loaded.sheets.get(detection.primarySheet) ?? [];
  const headerIdx = detectSurveyHeaderRow(aoa);
  const headerRow = aoa[headerIdx] ?? [];
  const normHeaders = headerRow.map(normalizeHeaderKey);

  const findCol = (aliases: readonly string[]): number => normHeaders.findIndex((h) => aliases.includes(h));
  const scoreCols: { idx: number; type: "imp" | "sat"; code: string }[] = [];
  let hasLegacyC6 = false;

  headerRow.forEach((cell, idx) => {
    const parsed = parseScoreHeader(cell);
    if (parsed) {
      scoreCols.push({ idx, ...parsed });
      if (parsed.code === "C6") {
        hasLegacyC6 = true;
      }
    }
  });

  const colIdx = {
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
  };

  const adjustments: AutoAdjustmentItem[] = [];
  if (headerIdx > 0) {
    adjustments.push({
      code: "header_row_detected",
      label: `Baris header tabel terdeteksi otomatis di Baris ${headerIdx + 1} (baris tabulasi di atasnya dilewati)`,
      count: 1,
      severity: "info",
    });
  }

  const existingKeys = options.existingDuplicateKeys ?? new Set<string>();
  const seenInFile = new Set<string>();
  const validRecords: ParsedSurveyRecord[] = [];
  const skippedDuplicates: { row: number; clientName: string; projectName: string; category: SurveyCategoryCode }[] = [];
  const warnings: ImportRowIssue[] = [];
  const errors: ImportRowIssue[] = [];

  let totalSourceRows = 0;
  let splitRowCount = 0;
  let countDToB = 0;
  let countC6ToC5 = 0;
  let countAutoCat = 0;
  let countOverriddenCat = 0;
  let countScoreClamped = 0;
  let countDefaultLowReason = 0;
  let countAnonymous = 0;
  let countDateFallback = 0;
  const clampedExamples: string[] = [];

  const getCell = (row: readonly unknown[], idx: number): unknown => (idx >= 0 && idx < row.length ? row[idx] : "");

  // Pass 1: Cari tahun dominan untuk fallback baris tanpa tanggal
  const yearFreq = new Map<number, number>();
  for (let r = headerIdx + 1; r < aoa.length; r++) {
    const row = aoa[r] ?? [];
    const dt = parseFlexibleDate(getCell(row, colIdx.tanggal), getCell(row, colIdx.waktu), getCell(row, colIdx.tahun));
    if (dt) {
      yearFreq.set(dt.year, (yearFreq.get(dt.year) ?? 0) + 1);
    }
  }
  let dominantYear = toWibPeriod(new Date())?.year ?? new Date().getFullYear();
  let maxFreq = 0;
  for (const [yr, freq] of yearFreq.entries()) {
    if (freq > maxFreq) {
      maxFreq = freq;
      dominantYear = yr;
    }
  }

  // Pass 2: Parse baris demi baris
  for (let r = headerIdx + 1; r < aoa.length; r++) {
    const row = aoa[r] ?? [];
    if (!row.some((c) => cleanStr(c) !== "")) continue;

    const excelRowNum = r + 1;
    const rawName = cleanStr(getCell(row, colIdx.nama_responden));
    const rawProj = cleanStr(getCell(row, colIdx.nama_proyek));

    if (isSummaryOrFormulaRow(row, rawName, rawProj)) {
      continue;
    }

    totalSourceRows += 1;

    // Ekstrak & sanitasi seluruh skor mentah
    const rawScores = new Map<string, { imp: number | null; sat: number | null }>();
    let hasAnyScore = false;

    for (const sc of scoreCols) {
      const res = sanitizeScoreValue(getCell(row, sc.idx));
      if (res.status === "clamped") {
        countScoreClamped += 1;
        if (clampedExamples.length < 5) {
          clampedExamples.push(`Baris ${excelRowNum}: ${sc.type === "imp" ? "Kpt" : "Kps"} ${sc.code} "${String(res.raw)}" -> ${res.value}`);
        }
      }
      if (res.value !== null) {
        hasAnyScore = true;
        const pair = rawScores.get(sc.code) ?? { imp: null, sat: null };
        pair[sc.type] = res.value;
        rawScores.set(sc.code, pair);
      }
    }

    if (!hasAnyScore) {
      errors.push({
        row: excelRowNum,
        reason: "Baris tidak memiliki skor indikator valid (1–5) pada kategori A, B, maupun C.",
      });
      continue;
    }

    // Pemetaan historis D1–D4 -> B8–B11 & C6 -> C5
    const mapped = new Map<string, { imp: number | null; sat: number | null }>();
    let rowUsedDToB = false;
    let rowUsedC6ToC5 = false;

    for (const [origCode, pair] of rawScores.entries()) {
      let targetCode = origCode;
      if (/^D[1-4]$/.test(origCode)) {
        targetCode = `B${7 + Number.parseInt(origCode.slice(1), 10)}`;
        rowUsedDToB = true;
      } else if (hasLegacyC6 && origCode === "C5") {
        continue;
      } else if (hasLegacyC6 && origCode === "C6") {
        targetCode = "C5";
        rowUsedC6ToC5 = true;
      }

      if (!VALID_INDICATOR_SET.has(targetCode)) continue;
      const existingPair = mapped.get(targetCode) ?? { imp: null, sat: null };
      if (pair.imp !== null) existingPair.imp = pair.imp;
      if (pair.sat !== null) existingPair.sat = pair.sat;
      mapped.set(targetCode, existingPair);
    }

    if (rowUsedDToB) countDToB += 1;
    if (rowUsedC6ToC5) countC6ToC5 += 1;

    // Deteksi kategori aktif dari skor aktual (kolom Kategori opsional)
    const activeCategories: SurveyCategoryCode[] = [];
    for (const catDef of SURVEY_CATEGORIES) {
      const hasCatScore = catDef.indicators.some((ind) => {
        const pair = mapped.get(ind.code);
        return pair !== undefined && pair.imp !== null && pair.sat !== null;
      });
      if (hasCatScore) {
        activeCategories.push(catDef.code);
      }
    }

    if (activeCategories.length === 0) {
      errors.push({
        row: excelRowNum,
        reason: "Tidak ditemukan pasangan lengkap skor Kepentingan (Kpt) & Kepuasan (Kps) 1–5 yang valid.",
      });
      continue;
    }

    const rawCat = cleanStr(getCell(row, colIdx.kategori)).toUpperCase();
    const catMatch = rawCat.match(/^([ABC])(?:\b|[\s:.-]|$)/);
    const declaredCat = catMatch ? (catMatch[1] as SurveyCategoryCode) : null;

    if (!declaredCat) {
      countAutoCat += 1;
    } else if (activeCategories.length > 1 || !activeCategories.includes(declaredCat)) {
      countOverriddenCat += 1;
    }
    if (activeCategories.length > 1) {
      splitRowCount += 1;
    }

    let dateInfo = parseFlexibleDate(getCell(row, colIdx.tanggal), getCell(row, colIdx.waktu), getCell(row, colIdx.tahun));
    if (!dateInfo) {
      dateInfo = buildWibDate(dominantYear, 1, 1, 9, 0, 0, "year_only")!;
      countDateFallback += 1;
    }

    const isAnonymous = !rawName || EMPTY_PLACEHOLDERS.has(rawName.toLowerCase());
    const clientName = isAnonymous ? FALLBACK_TEXT.ANONYMOUS_RESPONDENT : rawName;
    if (isAnonymous) countAnonymous += 1;

    const rawCode = cleanStr(getCell(row, colIdx.kode_proyek));
    const isGeneral =
      !rawProj ||
      rawCode.toUpperCase() === "GENERAL" ||
      rawProj.toLowerCase().includes("survei umum") ||
      rawProj.toLowerCase().includes("non-kontrak");
    const projectName = isGeneral ? FALLBACK_TEXT.GENERAL_PROJECT_NAME : rawProj;
    const projectCode = isGeneral ? "GENERAL" : rawCode || null;

    const rawReasonText = cleanStr(getCell(row, colIdx.alasan_rendah));
    const reasonsMap = parseLowScoreReasonsMap(rawReasonText);
    const generalNotes = cleanStr(getCell(row, colIdx.saran)) || null;

    for (const catCode of activeCategories) {
      const catDef = SURVEY_CATEGORIES.find((c) => c.code === catCode)!;
      const answers: ParsedSurveyAnswer[] = [];
      let hasLowScore = false;

      for (const ind of catDef.indicators) {
        const pair = mapped.get(ind.code);
        if (!pair || pair.imp === null || pair.sat === null) continue;

        let lowScoreReason: string | null = null;
        if (pair.sat < LOW_SATISFACTION_THRESHOLD) {
          hasLowScore = true;
          const specific = reasonsMap.get(ind.code) ?? (reasonsMap.size === 0 ? rawReasonText : "");
          if (specific) {
            lowScoreReason = specific;
          } else {
            lowScoreReason = FALLBACK_TEXT.HISTORICAL_LOW_SCORE_REASON;
            countDefaultLowReason += 1;
          }
        }

        answers.push({
          category: catCode,
          indicatorCode: ind.code,
          importanceScore: pair.imp,
          satisfactionScore: pair.sat,
          lowScoreReason,
        });
      }

      const duplicateKey = buildSurveyDuplicateKey({
        clientName,
        projectName,
        category: catCode,
        submittedAt: dateInfo.date,
      });

      if (existingKeys.has(duplicateKey) || seenInFile.has(duplicateKey)) {
        skippedDuplicates.push({
          row: excelRowNum,
          clientName,
          projectName,
          category: catCode,
        });
        continue;
      }

      seenInFile.add(duplicateKey);
      emptyBreakdown[catCode] += 1;
      validRecords.push({
        sourceRow: excelRowNum,
        category: catCode,
        projectCode,
        projectName,
        clientName,
        clientInstitution: cleanStr(getCell(row, colIdx.instansi)) || null,
        clientSection: cleanStr(getCell(row, colIdx.bagian)) || null,
        clientRole: cleanStr(getCell(row, colIdx.jabatan)) || null,
        accompanyingPersonnelName: cleanStr(getCell(row, colIdx.personel_pendamping)) || null,
        generalNotes,
        submittedAt: dateInfo.date,
        periodYear: dateInfo.year,
        periodMonth: dateInfo.month,
        datePrecision: dateInfo.precision,
        hasLowScore,
        duplicateKey,
        answers,
      });
    }
  }

  if (countDToB > 0) {
    adjustments.push({
      code: "legacy_d_to_b",
      label: "Pemetaan indikator K3L historis D1–D4 dipetakan otomatis ke B8–B11",
      count: countDToB,
      severity: "info",
    });
  }
  if (countC6ToC5 > 0) {
    adjustments.push({
      code: "legacy_c6_to_c5",
      label: "Pemetaan skema historis C1–C6 disesuaikan ke C1–C5 (C6 -> C5)",
      count: countC6ToC5,
      severity: "info",
    });
  }
  if (countAutoCat > 0) {
    adjustments.push({
      code: "auto_category_detected",
      label: "Kategori survei (A/B/C) dideteksi otomatis dari kolom skor Kpt/Kps",
      count: countAutoCat,
      severity: "info",
    });
  }
  if (countOverriddenCat > 0) {
    adjustments.push({
      code: "category_overridden",
      label: "Kategori kolom teks disesuaikan mengikuti skor indikator aktual",
      count: countOverriddenCat,
      severity: "warning",
    });
  }
  if (splitRowCount > 0) {
    adjustments.push({
      code: "multi_category_split",
      label: "Baris multi-kategori dipecah otomatis menjadi record survei per kategori",
      count: splitRowCount,
      severity: "info",
    });
  }
  if (countScoreClamped > 0) {
    adjustments.push({
      code: "score_clamped",
      label: "Skor di luar rentang 1–5 disesuaikan otomatis (clamp 1–5)",
      count: countScoreClamped,
      severity: "warning",
      examples: clampedExamples,
    });
  }
  if (countDefaultLowReason > 0) {
    adjustments.push({
      code: "default_low_score_reason",
      label: "Skor kepuasan < 4 tanpa alasan diberi catatan default data historis",
      count: countDefaultLowReason,
      severity: "info",
    });
  }
  if (countAnonymous > 0) {
    adjustments.push({
      code: "anonymous_respondent",
      label: `Responden tanpa nama diberi label "${FALLBACK_TEXT.ANONYMOUS_RESPONDENT}"`,
      count: countAnonymous,
      severity: "info",
    });
  }
  if (countDateFallback > 0) {
    adjustments.push({
      code: "date_fallback",
      label: `Tanggal kosong memakai fallback tahun dominan (${dominantYear}-01-01 WIB)`,
      count: countDateFallback,
      severity: "warning",
    });
  }

  return {
    detection,
    totalSourceRows,
    splitRowCount,
    breakdown: emptyBreakdown,
    validRecords,
    skippedDuplicates,
    warnings,
    errors,
    autoAdjustments: adjustments,
  };
}

function normalizeComplaintType(raw: string, strict: boolean): "TEKNIS" | "NON_TEKNIS" | null {
  const val = raw.trim().toLowerCase().replace(/[\s\-_]+/g, " ");
  if (!val) return strict ? null : "TEKNIS";
  if (
    val === "non teknis" ||
    val === "nonteknis" ||
    (!strict && (val.includes("non") || val.includes("admin") || val.includes("layanan")))
  ) {
    return "NON_TEKNIS";
  }
  if (val === "teknis" || !strict) {
    return "TEKNIS";
  }
  return null;
}

function normalizeComplaintStatus(raw: string, strict: boolean): "OPEN" | "IN_PROGRESS" | "RESOLVED" | null {
  const val = raw.trim().toLowerCase().replace(/[\s\-_]+/g, " ");
  if (!val) return strict ? null : "OPEN";
  if (val.includes("close") || val.includes("selesai") || val.includes("resolv") || val === "done") {
    return "RESOLVED";
  }
  if (val.includes("prog") || val.includes("proses")) {
    return "IN_PROGRESS";
  }
  if (val === "open" || val.includes("baru")) {
    return "OPEN";
  }
  return strict ? null : "OPEN";
}

function normalizeComplaintUrgency(raw: string): "RENDAH" | "SEDANG" | "TINGGI" | "KRITIS" {
  const val = raw.trim().toLowerCase();
  if (val.includes("kritis") || val.includes("critical")) return "KRITIS";
  if (val.includes("tinggi") || val.includes("high")) return "TINGGI";
  if (val.includes("rendah") || val.includes("low")) return "RENDAH";
  return "SEDANG";
}

export interface ParseComplaintOptions {
  readonly fileName?: string;
  readonly existingDuplicateKeys?: ReadonlySet<string>;
}

/**
 * Smart Importer Keluhan: mendukung `.xlsx`, `.csv`, dan sheet `Keluhan` file rekap lama LRS.
 */
export async function parseComplaintSpreadsheet(
  buffer: Buffer,
  options: ParseComplaintOptions = {},
): Promise<ComplaintImportPreview> {
  const loaded = await loadSpreadsheetSheets(buffer, options.fileName);
  const detection = detectWorkbookFormat(loaded.sheetNames, "complaint");
  const breakdown: Record<"OPEN" | "IN_PROGRESS" | "RESOLVED", number> = {
    OPEN: 0,
    IN_PROGRESS: 0,
    RESOLVED: 0,
  };

  if (!detection.primarySheet) {
    return {
      detection,
      totalSourceRows: 0,
      breakdown,
      validRecords: [],
      skippedDuplicates: [],
      warnings: [],
      errors: [{ row: 0, reason: 'Tidak ditemukan sheet data keluhan ("Import Keluhan" / "Keluhan" / "Data Keluhan").' }],
      autoAdjustments: [],
    };
  }

  const aoa = loaded.sheets.get(detection.primarySheet) ?? [];
  let headerIdx = 0;
  for (let i = 0; i < Math.min(aoa.length, 20); i++) {
    const norm = (aoa[i] ?? []).map(normalizeHeaderKey);
    const hasProj = norm.some((h) => (COMPLAINT_HEADER_ALIASES.nama_proyek as readonly string[]).includes(h));
    const hasDesc = norm.some((h) => (COMPLAINT_HEADER_ALIASES.uraian_keluhan as readonly string[]).includes(h));
    if (hasProj && hasDesc) {
      headerIdx = i;
      break;
    }
  }

  const normHeaders = (aoa[headerIdx] ?? []).map(normalizeHeaderKey);
  const findCol = (aliases: readonly string[]): number => normHeaders.findIndex((h) => aliases.includes(h));
  const isLegacy = detection.format === "legacy_lrs";

  const colIdx = {
    tanggal: findCol(COMPLAINT_HEADER_ALIASES.tanggal),
    waktu: findCol(COMPLAINT_HEADER_ALIASES.waktu),
    tahun: findCol(COMPLAINT_HEADER_ALIASES.tahun),
    kode_proyek: findCol(COMPLAINT_HEADER_ALIASES.kode_proyek),
    nama_proyek: findCol(COMPLAINT_HEADER_ALIASES.nama_proyek),
    nama_pelapor: findCol(COMPLAINT_HEADER_ALIASES.nama_pelapor),
    instansi_pelapor: findCol(COMPLAINT_HEADER_ALIASES.instansi_pelapor),
    kontak_pelapor: findCol(COMPLAINT_HEADER_ALIASES.kontak_pelapor),
    jenis_keluhan: findCol(COMPLAINT_HEADER_ALIASES.jenis_keluhan),
    uraian_keluhan: findCol(COMPLAINT_HEADER_ALIASES.uraian_keluhan),
    urgensi: findCol(COMPLAINT_HEADER_ALIASES.urgensi),
    pimpinan_proyek: findCol(COMPLAINT_HEADER_ALIASES.pimpinan_proyek),
    site_manager: findCol(COMPLAINT_HEADER_ALIASES.site_manager),
    admin_proyek: findCol(COMPLAINT_HEADER_ALIASES.admin_proyek),
    analisa_penyebab: findCol(COMPLAINT_HEADER_ALIASES.analisa_penyebab),
    tindakan_koreksi: findCol(COMPLAINT_HEADER_ALIASES.tindakan_koreksi),
    tindakan_pencegahan: findCol(COMPLAINT_HEADER_ALIASES.tindakan_pencegahan),
    pic: findCol(COMPLAINT_HEADER_ALIASES.pic),
    status: findCol(COMPLAINT_HEADER_ALIASES.status),
  };

  const existingKeys = options.existingDuplicateKeys ?? new Set<string>();
  const seenInFile = new Set<string>();
  const validRecords: ParsedComplaintRecord[] = [];
  const skippedDuplicates: { row: number; projectName: string; description: string }[] = [];
  const warnings: ImportRowIssue[] = [];
  const errors: ImportRowIssue[] = [];
  const adjustments: AutoAdjustmentItem[] = [];
  let totalSourceRows = 0;
  let countDateFallback = 0;

  if (headerIdx > 0) {
    adjustments.push({
      code: "header_row_detected",
      label: `Baris header keluhan terdeteksi otomatis di Baris ${headerIdx + 1}`,
      count: 1,
      severity: "info",
    });
  }

  const getCell = (row: readonly unknown[], idx: number): unknown => (idx >= 0 && idx < row.length ? row[idx] : "");

  for (let r = headerIdx + 1; r < aoa.length; r++) {
    const row = aoa[r] ?? [];
    if (!row.some((c) => cleanStr(c) !== "")) continue;

    const excelRowNum = r + 1;
    const rawProj = cleanStr(getCell(row, colIdx.nama_proyek));
    const rawDesc = cleanStr(getCell(row, colIdx.uraian_keluhan));

    if (isLegacy && !rawProj && !rawDesc) continue;
    totalSourceRows += 1;

    if (!rawProj) {
      errors.push({ row: excelRowNum, reason: "Nama Proyek wajib diisi." });
      continue;
    }
    if (!rawDesc) {
      errors.push({ row: excelRowNum, reason: "Uraian Keluhan wajib diisi." });
      continue;
    }

    let dateInfo = parseFlexibleDate(getCell(row, colIdx.tanggal), getCell(row, colIdx.waktu), getCell(row, colIdx.tahun));
    if (!dateInfo) {
      if (!isLegacy) {
        errors.push({
          row: excelRowNum,
          reason: "Tanggal Keluhan wajib diisi dengan format valid (YYYY-MM-DD / Excel date).",
        });
        continue;
      }
      const fallbackYear = toWibPeriod(new Date())?.year ?? new Date().getFullYear();
      dateInfo = buildWibDate(fallbackYear, 1, 1, 9, 0, 0, "year_only")!;
      countDateFallback += 1;
    }

    const complaintType = normalizeComplaintType(cleanStr(getCell(row, colIdx.jenis_keluhan)), !isLegacy);
    if (!complaintType) {
      errors.push({ row: excelRowNum, reason: 'Jenis Keluhan harus "Teknis" atau "Non Teknis".' });
      continue;
    }

    const status = normalizeComplaintStatus(cleanStr(getCell(row, colIdx.status)), !isLegacy);
    if (!status) {
      errors.push({ row: excelRowNum, reason: 'Status Keluhan harus "Open", "In Progress", atau "Resolved".' });
      continue;
    }

    const shortTitle = rawDesc.length > 90 ? `${rawDesc.slice(0, 87)}...` : rawDesc;
    const duplicateKey = buildComplaintDuplicateKey({
      projectName: rawProj,
      description: rawDesc,
      periodYear: dateInfo.year,
    });

    if (existingKeys.has(duplicateKey) || seenInFile.has(duplicateKey)) {
      skippedDuplicates.push({
        row: excelRowNum,
        projectName: rawProj,
        description: shortTitle,
      });
      continue;
    }

    seenInFile.add(duplicateKey);
    breakdown[status] += 1;

    const rawCode = cleanStr(getCell(row, colIdx.kode_proyek));
    validRecords.push({
      sourceRow: excelRowNum,
      projectCode: rawCode || null,
      projectName: rawProj,
      reporterName: cleanStr(getCell(row, colIdx.nama_pelapor)) || FALLBACK_TEXT.ANONYMOUS_REPORTER,
      reporterCompany: cleanStr(getCell(row, colIdx.instansi_pelapor)) || null,
      reporterContact: cleanStr(getCell(row, colIdx.kontak_pelapor)) || null,
      complaintType,
      urgency: normalizeComplaintUrgency(cleanStr(getCell(row, colIdx.urgensi))),
      title: shortTitle,
      description: rawDesc,
      status,
      submittedAt: dateInfo.date,
      periodYear: dateInfo.year,
      periodMonth: dateInfo.month,
      picName: cleanStr(getCell(row, colIdx.pic)) || null,
      projectManagerName: cleanStr(getCell(row, colIdx.pimpinan_proyek)) || null,
      siteManagerName: cleanStr(getCell(row, colIdx.site_manager)) || null,
      projectAdminName: cleanStr(getCell(row, colIdx.admin_proyek)) || null,
      rootCauseAnalysis: cleanStr(getCell(row, colIdx.analisa_penyebab)) || null,
      correctiveAction: cleanStr(getCell(row, colIdx.tindakan_koreksi)) || null,
      preventiveAction: cleanStr(getCell(row, colIdx.tindakan_pencegahan)) || null,
      duplicateKey,
    });
  }

  if (countDateFallback > 0) {
    adjustments.push({
      code: "date_fallback",
      label: "Tanggal keluhan legacy yang kosong diisi fallback 01 Januari tahun berjalan (WIB)",
      count: countDateFallback,
      severity: "warning",
    });
  }

  return {
    detection,
    totalSourceRows,
    breakdown,
    validRecords,
    skippedDuplicates,
    warnings,
    errors,
    autoAdjustments: adjustments,
  };
}
