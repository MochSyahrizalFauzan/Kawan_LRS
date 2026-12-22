import { toWibPeriod } from "../../csi-engine/index.js";
import { buildWibDate, parseFlexibleDate } from "./date-parser.js";
import { detectComplaintHeaderRow, detectWorkbookFormat, loadSpreadsheetSheets } from "./header-detector.js";
import {
  buildComplaintDuplicateKey,
  normalizeComplaintStatus,
  normalizeComplaintType,
  normalizeComplaintUrgency,
} from "./score-normalizer.js";
import {
  cleanStr,
  COMPLAINT_HEADER_ALIASES,
  FALLBACK_TEXT,
  getCell,
  normalizeHeaderKey,
  type AutoAdjustmentItem,
  type ComplaintImportPreview,
  type ImportRowIssue,
  type ParseComplaintOptions,
  type ParsedComplaintRecord,
} from "./types.js";

interface ComplaintColumnMap {
  readonly tanggal: number;
  readonly waktu: number;
  readonly tahun: number;
  readonly kode_proyek: number;
  readonly nama_proyek: number;
  readonly nama_pelapor: number;
  readonly instansi_pelapor: number;
  readonly kontak_pelapor: number;
  readonly jenis_keluhan: number;
  readonly uraian_keluhan: number;
  readonly urgensi: number;
  readonly pimpinan_proyek: number;
  readonly site_manager: number;
  readonly admin_proyek: number;
  readonly analisa_penyebab: number;
  readonly tindakan_koreksi: number;
  readonly tindakan_pencegahan: number;
  readonly pic: number;
  readonly status: number;
}

function resolveComplaintColumns(headerRow: readonly unknown[]): ComplaintColumnMap {
  const normHeaders = headerRow.map(normalizeHeaderKey);
  const findCol = (aliases: readonly string[]): number => normHeaders.findIndex((h) => aliases.includes(h));

  return {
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
}

interface ComplaintRowContext {
  readonly colIdx: ComplaintColumnMap;
  readonly isLegacy: boolean;
  readonly existingKeys: ReadonlySet<string>;
  readonly seenInFile: Set<string>;
  readonly breakdown: Record<"OPEN" | "IN_PROGRESS" | "RESOLVED", number>;
  readonly validRecords: ParsedComplaintRecord[];
  readonly skippedDuplicates: { row: number; projectName: string; description: string }[];
  readonly errors: ImportRowIssue[];
  totalSourceRows: number;
  countDateFallback: number;
}

function processComplaintRow(row: readonly unknown[], excelRowNum: number, ctx: ComplaintRowContext): void {
  if (!row.some((c) => cleanStr(c) !== "")) return;

  const rawProj = cleanStr(getCell(row, ctx.colIdx.nama_proyek));
  const rawDesc = cleanStr(getCell(row, ctx.colIdx.uraian_keluhan));
  if (ctx.isLegacy && !rawProj && !rawDesc) return;

  ctx.totalSourceRows += 1;

  if (!rawProj) {
    ctx.errors.push({ row: excelRowNum, reason: "Nama Proyek wajib diisi." });
    return;
  }
  if (!rawDesc) {
    ctx.errors.push({ row: excelRowNum, reason: "Uraian Keluhan wajib diisi." });
    return;
  }

  let dateInfo = parseFlexibleDate(
    getCell(row, ctx.colIdx.tanggal),
    getCell(row, ctx.colIdx.waktu),
    getCell(row, ctx.colIdx.tahun),
  );
  if (!dateInfo) {
    if (!ctx.isLegacy) {
      ctx.errors.push({
        row: excelRowNum,
        reason: "Tanggal Keluhan wajib diisi dengan format valid (YYYY-MM-DD / Excel date).",
      });
      return;
    }
    const fallbackYear = toWibPeriod(new Date())?.year ?? new Date().getFullYear();
    dateInfo = buildWibDate({ year: fallbackYear, month: 1, day: 1, precision: "year_only" })!;
    ctx.countDateFallback += 1;
  }

  const complaintType = normalizeComplaintType(cleanStr(getCell(row, ctx.colIdx.jenis_keluhan)), !ctx.isLegacy);
  if (!complaintType) {
    ctx.errors.push({ row: excelRowNum, reason: 'Jenis Keluhan harus "Teknis" atau "Non Teknis".' });
    return;
  }

  const status = normalizeComplaintStatus(cleanStr(getCell(row, ctx.colIdx.status)), !ctx.isLegacy);
  if (!status) {
    ctx.errors.push({ row: excelRowNum, reason: 'Status Keluhan harus "Open", "In Progress", atau "Resolved".' });
    return;
  }

  const shortTitle = rawDesc.length > 90 ? `${rawDesc.slice(0, 87)}...` : rawDesc;
  const duplicateKey = buildComplaintDuplicateKey({
    projectName: rawProj,
    description: rawDesc,
    periodYear: dateInfo.year,
  });

  if (ctx.existingKeys.has(duplicateKey) || ctx.seenInFile.has(duplicateKey)) {
    ctx.skippedDuplicates.push({ row: excelRowNum, projectName: rawProj, description: shortTitle });
    return;
  }

  ctx.seenInFile.add(duplicateKey);
  ctx.breakdown[status] += 1;

  ctx.validRecords.push({
    sourceRow: excelRowNum,
    projectCode: cleanStr(getCell(row, ctx.colIdx.kode_proyek)) || null,
    projectName: rawProj,
    reporterName: cleanStr(getCell(row, ctx.colIdx.nama_pelapor)) || FALLBACK_TEXT.ANONYMOUS_REPORTER,
    reporterCompany: cleanStr(getCell(row, ctx.colIdx.instansi_pelapor)) || null,
    reporterContact: cleanStr(getCell(row, ctx.colIdx.kontak_pelapor)) || null,
    complaintType,
    urgency: normalizeComplaintUrgency(cleanStr(getCell(row, ctx.colIdx.urgensi))),
    title: shortTitle,
    description: rawDesc,
    status,
    submittedAt: dateInfo.date,
    periodYear: dateInfo.year,
    periodMonth: dateInfo.month,
    picName: cleanStr(getCell(row, ctx.colIdx.pic)) || null,
    projectManagerName: cleanStr(getCell(row, ctx.colIdx.pimpinan_proyek)) || null,
    siteManagerName: cleanStr(getCell(row, ctx.colIdx.site_manager)) || null,
    projectAdminName: cleanStr(getCell(row, ctx.colIdx.admin_proyek)) || null,
    rootCauseAnalysis: cleanStr(getCell(row, ctx.colIdx.analisa_penyebab)) || null,
    correctiveAction: cleanStr(getCell(row, ctx.colIdx.tindakan_koreksi)) || null,
    preventiveAction: cleanStr(getCell(row, ctx.colIdx.tindakan_pencegahan)) || null,
    duplicateKey,
  });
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
  const headerIdx = detectComplaintHeaderRow(aoa);
  const ctx: ComplaintRowContext = {
    colIdx: resolveComplaintColumns(aoa[headerIdx] ?? []),
    isLegacy: detection.format === "legacy_lrs",
    existingKeys: options.existingDuplicateKeys ?? new Set<string>(),
    seenInFile: new Set<string>(),
    breakdown,
    validRecords: [],
    skippedDuplicates: [],
    errors: [],
    totalSourceRows: 0,
    countDateFallback: 0,
  };

  for (let r = headerIdx + 1; r < aoa.length; r++) {
    processComplaintRow(aoa[r] ?? [], r + 1, ctx);
  }

  const adjustments: AutoAdjustmentItem[] = [];
  if (headerIdx > 0) {
    adjustments.push({
      code: "header_row_detected",
      label: `Baris header keluhan terdeteksi otomatis di Baris ${headerIdx + 1}`,
      count: 1,
      severity: "info",
    });
  }
  if (ctx.countDateFallback > 0) {
    adjustments.push({
      code: "date_fallback",
      label: "Tanggal keluhan legacy yang kosong diisi fallback 01 Januari tahun berjalan (WIB)",
      count: ctx.countDateFallback,
      severity: "warning",
    });
  }

  return {
    detection,
    totalSourceRows: ctx.totalSourceRows,
    breakdown: ctx.breakdown,
    validRecords: ctx.validRecords,
    skippedDuplicates: ctx.skippedDuplicates,
    warnings: [],
    errors: ctx.errors,
    autoAdjustments: adjustments,
  };
}
