import ExcelJS from "exceljs";
import { parseCsvToAoa } from "../sanitize.js";
import { COMPLAINT_SHEET_NAMES, SURVEY_SHEET_NAMES } from "../templates.js";
import { parseScoreHeader } from "./score-normalizer.js";
import {
  cleanStr,
  COMPLAINT_HEADER_ALIASES,
  normalizeHeaderKey,
  SpreadsheetParseError,
  SURVEY_HEADER_ALIASES,
  type LoadedSheets,
  type WorkbookDetectionResult,
} from "./types.js";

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
  if (typeof val !== "object") return val;
  if ("result" in val && val.result !== undefined) return val.result;
  if ("richText" in val && Array.isArray(val.richText)) {
    return val.richText.map((part) => part.text).join("");
  }
  if ("text" in val && typeof val.text === "string") return val.text;
  return "";
}

function readWorksheetRows(ws: ExcelJS.Worksheet): unknown[][] {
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
  return aoa;
}

export async function loadSpreadsheetSheets(buffer: Buffer, fileName = ""): Promise<LoadedSheets> {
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
  if (lowerName.endsWith(".csv") || !isZipXlsxBuffer(buffer)) {
    const aoa = parseCsvToAoa(buffer);
    return { sheetNames: ["CSV"], sheets: new Map<string, unknown[][]>([["CSV", aoa]]) };
  }

  const workbook = new ExcelJS.Workbook();
  // @ts-expect-error ExcelJS typings still reference pre-Node22 Buffer<ArrayBufferLike>
  await workbook.xlsx.load(buffer);

  const sheetNames: string[] = [];
  const sheets = new Map<string, unknown[][]>();
  workbook.eachSheet((ws) => {
    sheetNames.push(ws.name);
    sheets.set(ws.name, readWorksheetRows(ws));
  });

  return { sheetNames, sheets };
}

function findSheetInsensitive(sheetNames: readonly string[], target: string): string | null {
  const low = target.trim().toLowerCase();
  return sheetNames.find((n) => n.trim().toLowerCase() === low) ?? null;
}

function makeSingleSheetDetection(params: {
  readonly format: WorkbookDetectionResult["format"];
  readonly primarySheet: string | null;
  readonly monitoringSheet: string | null;
  readonly sheetNames: readonly string[];
}): WorkbookDetectionResult {
  return {
    format: params.format,
    primarySheet: params.primarySheet,
    monitoringSheet: params.monitoringSheet,
    projectSheets: [],
    ignoredSheets: params.primarySheet
      ? params.sheetNames.filter((n) => n !== params.primarySheet)
      : params.sheetNames.slice(1),
    sheetNames: params.sheetNames,
  };
}

function detectSurveyWorkbook(sheetNames: readonly string[], monitoringSheet: string | null): WorkbookDetectionResult {
  const templateSheet =
    findSheetInsensitive(sheetNames, SURVEY_SHEET_NAMES.TEMPLATE) ??
    findSheetInsensitive(sheetNames, SURVEY_SHEET_NAMES.LEGACY_TEMPLATE);
  if (templateSheet) {
    return makeSingleSheetDetection({ format: "template", primarySheet: templateSheet, monitoringSheet, sheetNames });
  }

  const exportSheet = findSheetInsensitive(sheetNames, SURVEY_SHEET_NAMES.EXPORT);
  const summarySheet = findSheetInsensitive(sheetNames, "Ringkasan & CSI");
  if (exportSheet && summarySheet) {
    return makeSingleSheetDetection({ format: "system_export", primarySheet: exportSheet, monitoringSheet, sheetNames });
  }

  const allSheet = findSheetInsensitive(sheetNames, SURVEY_SHEET_NAMES.LEGACY_ALL);
  if (allSheet) {
    const ignored = sheetNames.filter((n) => LEGACY_IGNORED_SHEETS.has(n.trim().toLowerCase()));
    const projectSheets = sheetNames.filter((name) => {
      const low = name.trim().toLowerCase();
      return name !== allSheet && !LEGACY_IGNORED_SHEETS.has(low) && !LEGACY_CANCEL_SHEETS.has(low);
    });
    return { format: "legacy_lrs", primarySheet: allSheet, monitoringSheet, projectSheets, ignoredSheets: ignored, sheetNames };
  }

  if (exportSheet) {
    return makeSingleSheetDetection({ format: "system_export", primarySheet: exportSheet, monitoringSheet, sheetNames });
  }

  return makeSingleSheetDetection({ format: "generic", primarySheet: sheetNames[0] ?? null, monitoringSheet, sheetNames });
}

function detectComplaintWorkbook(sheetNames: readonly string[], monitoringSheet: string | null): WorkbookDetectionResult {
  const templateSheet =
    findSheetInsensitive(sheetNames, COMPLAINT_SHEET_NAMES.TEMPLATE) ??
    findSheetInsensitive(sheetNames, COMPLAINT_SHEET_NAMES.LEGACY_TEMPLATE);
  if (templateSheet) {
    return makeSingleSheetDetection({ format: "template", primarySheet: templateSheet, monitoringSheet, sheetNames });
  }

  const exportSheet = findSheetInsensitive(sheetNames, COMPLAINT_SHEET_NAMES.EXPORT);
  const summarySheet = findSheetInsensitive(sheetNames, "Ringkasan & CSI");
  if (exportSheet && summarySheet) {
    return makeSingleSheetDetection({ format: "system_export", primarySheet: exportSheet, monitoringSheet, sheetNames });
  }

  const legacySheet = findSheetInsensitive(sheetNames, COMPLAINT_SHEET_NAMES.LEGACY);
  if (legacySheet) {
    return makeSingleSheetDetection({ format: "legacy_lrs", primarySheet: legacySheet, monitoringSheet, sheetNames });
  }

  if (exportSheet) {
    return makeSingleSheetDetection({ format: "system_export", primarySheet: exportSheet, monitoringSheet, sheetNames });
  }

  return makeSingleSheetDetection({ format: "generic", primarySheet: sheetNames[0] ?? null, monitoringSheet, sheetNames });
}

export function detectWorkbookFormat(
  sheetNames: readonly string[],
  mode: "survey" | "complaint",
): WorkbookDetectionResult {
  const monitoringSheet = findSheetInsensitive(sheetNames, SURVEY_SHEET_NAMES.MONITORING);
  return mode === "survey"
    ? detectSurveyWorkbook(sheetNames, monitoringSheet)
    : detectComplaintWorkbook(sheetNames, monitoringSheet);
}

function isSurveyMetaHeader(norm: string): boolean {
  return (
    (SURVEY_HEADER_ALIASES.nama_responden as readonly string[]).includes(norm) ||
    (SURVEY_HEADER_ALIASES.nama_proyek as readonly string[]).includes(norm) ||
    (SURVEY_HEADER_ALIASES.tanggal as readonly string[]).includes(norm)
  );
}

export function detectSurveyHeaderRow(aoa: readonly unknown[][]): number {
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
      } else if (isSurveyMetaHeader(normalizeHeaderKey(raw))) {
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

export function detectComplaintHeaderRow(aoa: readonly unknown[][]): number {
  const maxScan = Math.min(aoa.length, 20);
  for (let i = 0; i < maxScan; i++) {
    const norm = (aoa[i] ?? []).map(normalizeHeaderKey);
    const hasProj = norm.some((h) => (COMPLAINT_HEADER_ALIASES.nama_proyek as readonly string[]).includes(h));
    const hasDesc = norm.some((h) => (COMPLAINT_HEADER_ALIASES.uraian_keluhan as readonly string[]).includes(h));
    if (hasProj && hasDesc) {
      return i;
    }
  }
  return 0;
}

export function isSummaryOrFormulaRow(row: readonly unknown[], respondentName: string, projectName: string): boolean {
  const joined = `${respondentName} ${projectName}`.trim().toLowerCase();
  if (/^(total|jumlah|rata[\s-]*rata|average|mean|csi|grand total)\b/.test(joined)) {
    return true;
  }
  const firstNonEmpty = cleanStr(row.find((c) => cleanStr(c) !== ""));
  return /^(total|jumlah|rata[\s-]*rata|average|csi)\b/i.test(firstNonEmpty);
}
