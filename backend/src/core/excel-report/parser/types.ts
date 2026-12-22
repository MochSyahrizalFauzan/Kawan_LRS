import type { SurveyCategoryCode } from "@kawan-lrs/shared";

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

export interface ParseSurveyOptions {
  readonly fileName?: string;
  readonly existingDuplicateKeys?: ReadonlySet<string>;
}

export interface ParseComplaintOptions {
  readonly fileName?: string;
  readonly existingDuplicateKeys?: ReadonlySet<string>;
}

export interface LoadedSheets {
  readonly sheetNames: string[];
  readonly sheets: Map<string, unknown[][]>;
}

export interface ParsedDateInfo {
  readonly date: Date;
  readonly year: number;
  readonly month: number;
  readonly precision: "exact" | "date_only" | "year_only";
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

export const EMPTY_PLACEHOLDERS = new Set([
  "",
  "-",
  "–",
  "—",
  "n/a",
  "na",
  "n.a",
  "tj",
  "t/j",
  "t.j",
  "null",
  "none",
  "kosong",
]);

export const FALLBACK_TEXT = {
  ANONYMOUS_RESPONDENT: "NN (Anonim)",
  HISTORICAL_LOW_SCORE_REASON: "(Data impor historis — tanpa keterangan tertulis)",
  ANONYMOUS_REPORTER: "Pelapor Historis (Import Excel)",
  GENERAL_PROJECT_NAME: "Survei Umum (Non-Kontrak)",
} as const;

export const SURVEY_HEADER_ALIASES = {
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

export const COMPLAINT_HEADER_ALIASES = {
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

export function cleanStr(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val).trim().replace(/\s+/g, " ");
}

export function normalizeHeaderKey(raw: unknown): string {
  return cleanStr(raw)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function getCell(row: readonly unknown[], idx: number): unknown {
  return idx >= 0 && idx < row.length ? row[idx] : "";
}
