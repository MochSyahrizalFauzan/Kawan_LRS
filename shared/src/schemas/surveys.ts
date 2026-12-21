import { z } from "zod";
import type { ProjectSurveyProgressItem } from "./analytics.js";

export const SURVEY_SOURCE_VALUES = ["PUBLIC_GENERAL", "PUBLIC_QR", "EXCEL_IMPORT"] as const;
export const SurveySourceSchema = z.enum(SURVEY_SOURCE_VALUES);
export type SurveySource = z.infer<typeof SurveySourceSchema>;

export const IMPORT_BATCH_MODE_VALUES = ["APPEND", "REPLACE"] as const;
export const ImportBatchModeSchema = z.enum(IMPORT_BATCH_MODE_VALUES);
export type ImportBatchMode = z.infer<typeof ImportBatchModeSchema>;

const OptionalYearSchema = z
  .union([z.coerce.number().int().min(2000).max(2100), z.literal(""), z.undefined()])
  .transform((v) => (typeof v === "number" ? v : undefined));

const OptionalMonthSchema = z
  .union([z.coerce.number().int().min(1).max(12), z.literal(""), z.undefined()])
  .transform((v) => (typeof v === "number" ? v : undefined));

const OptionalBooleanQuerySchema = z
  .enum(["", "true", "false"])
  .optional()
  .transform((v) => (v === "true" ? true : v === "false" ? false : undefined));

const PatchOptionalString = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null));

const PatchOptionalUuid = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null))
  .refine(
    (v) =>
      v === undefined ||
      v === null ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
    { message: "Format UUID proyek tidak valid." },
  );

const PatchOptionalEmail = z
  .string()
  .trim()
  .max(191)
  .nullable()
  .optional()
  .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v.toLowerCase() : null))
  .refine((v) => v === undefined || v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
    message: "Format email responden tidak valid.",
  });

// =============================================================================
// QUERY & MUTASI MOD-03 (`surveys`)
// =============================================================================

export const ListSurveysQuerySchema = z
  .object({
    search: z.string().trim().max(150).optional(),
    projectId: z
      .string()
      .trim()
      .max(64)
      .optional()
      .transform((v) => (!v || v.toLowerCase() === "all" ? undefined : v)),
    category: z
      .enum(["", "all", "A", "B", "C"])
      .optional()
      .transform((v) => (!v || v === "all" ? undefined : v)),
    source: z
      .union([SurveySourceSchema, z.literal("")])
      .optional()
      .transform((v) => (v ? v : undefined)),
    onlyLowScore: OptionalBooleanQuerySchema,
    fromYear: OptionalYearSchema,
    fromMonth: OptionalMonthSchema,
    toYear: OptionalYearSchema,
    toMonth: OptionalMonthSchema,
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(15),
  })
  .superRefine((val, ctx) => {
    const fromYear = val.fromYear ?? val.toYear;
    const toYear = val.toYear ?? val.fromYear;
    if (fromYear === undefined || toYear === undefined) return;
    const fromKey = fromYear * 12 + (val.fromMonth ?? 1);
    const toKey = toYear * 12 + (val.toMonth ?? 12);
    if (fromKey > toKey) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["toYear"],
        message: "Rentang periode tidak valid: bulan/tahun awal tidak boleh melebihi akhir.",
      });
    }
  });
export type ListSurveysQuery = z.infer<typeof ListSurveysQuerySchema>;

/**
 * Hanya mengizinkan pembaruan metadata responden/proyek/catatan.
 * Skor jawaban 21 indikator terkunci (Audit Hard-Lock).
 */
export const UpdateSurveyMetadataSchema = z
  .object({
    clientName: z.string().trim().min(1, "Nama responden wajib diisi.").max(150).optional(),
    clientInstitution: PatchOptionalString(191),
    clientSection: PatchOptionalString(150),
    clientRole: PatchOptionalString(150),
    clientPhone: PatchOptionalString(32),
    clientEmail: PatchOptionalEmail,
    projectId: PatchOptionalUuid,
    projectNameSnapshot: z.string().trim().min(2).max(191).optional(),
    accompanyingPersonnelName: PatchOptionalString(150),
    generalNotes: PatchOptionalString(2000),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "Minimal satu field metadata survei harus diperbarui.",
  });
export type UpdateSurveyMetadataInput = z.infer<typeof UpdateSurveyMetadataSchema>;

export const PreviewSurveyImportQuerySchema = z.object({
  mode: ImportBatchModeSchema.default("APPEND"),
});

export const CommitSurveyImportSchema = z.object({
  previewToken: z.string().trim().min(16, "Token pratinjau tidak valid.").max(128),
  mode: ImportBatchModeSchema.default("APPEND"),
});
export type CommitSurveyImportInput = z.infer<typeof CommitSurveyImportSchema>;

export const RollbackImportBatchSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Alasan rollback minimal 3 karakter.")
    .max(500, "Alasan rollback maksimal 500 karakter."),
});
export type RollbackImportBatchInput = z.infer<typeof RollbackImportBatchSchema>;

// =============================================================================
// DTO RESPONS MOD-03
// =============================================================================

export interface SurveyLowScoreHighlight {
  readonly indicatorCode: string;
  readonly satisfactionScore: number;
  readonly lowScoreReason: string | null;
}

export interface SurveyListItem {
  readonly id: string;
  readonly referenceNo: string;
  readonly source: SurveySource;
  readonly category: "A" | "B" | "C";
  readonly language: string;
  readonly projectId: string | null;
  readonly projectCode: string | null;
  readonly projectName: string;
  readonly accompanyingPersonnelName: string | null;
  readonly clientName: string;
  readonly clientInstitution: string | null;
  readonly clientRole: string | null;
  readonly hasLowScore: boolean;
  readonly lowScoreCount: number;
  readonly lowScoreItems: readonly SurveyLowScoreHighlight[];
  readonly avgImportance: number;
  readonly avgSatisfaction: number;
  readonly answerCount: number;
  readonly periodYear: number;
  readonly periodMonth: number;
  readonly submittedAt: string;
  readonly submittedAtWib: string;
  readonly importBatchCode: string | null;
}

export interface SurveyListResponse {
  readonly items: readonly SurveyListItem[];
  readonly total: number;
  readonly lowScoreTotal: number;
  readonly page: number;
  readonly pageSize: number;
  readonly totalPages: number;
}

export interface SurveyDetailAnswerItem {
  readonly indicatorCode: string;
  readonly category: "A" | "B" | "C";
  readonly importanceScore: number;
  readonly satisfactionScore: number;
  readonly lowScoreReason: string | null;
}

export interface SurveyDetailResponse {
  readonly id: string;
  readonly referenceNo: string;
  readonly source: SurveySource;
  readonly category: "A" | "B" | "C";
  readonly language: string;
  readonly projectId: string | null;
  readonly projectCode: string | null;
  readonly projectName: string;
  readonly accompanyingPersonnelName: string | null;
  readonly qrCodeLabel: string | null;
  readonly qrShortCode: string | null;
  readonly importBatchCode: string | null;
  readonly clientName: string;
  readonly clientInstitution: string | null;
  readonly clientSection: string | null;
  readonly clientRole: string | null;
  readonly clientPhone: string | null;
  readonly clientEmail: string | null;
  readonly generalNotes: string | null;
  readonly hasLowScore: boolean;
  readonly periodYear: number;
  readonly periodMonth: number;
  readonly submittedAt: string;
  readonly submittedAtWib: string;
  readonly answers: readonly SurveyDetailAnswerItem[];
}

export interface ProjectProgressResponse {
  readonly items: readonly ProjectSurveyProgressItem[];
  readonly totalProjects: number;
  readonly totalTargetRespondents: number;
  readonly totalActualRespondents: number;
}

export interface SurveyImportAutoAdjustmentDto {
  readonly code: string;
  readonly label: string;
  readonly count: number;
  readonly severity: "info" | "warning";
  readonly examples?: readonly string[];
}

export interface SurveyImportPreviewSampleRow {
  readonly sourceRow: number;
  readonly category: "A" | "B" | "C";
  readonly projectName: string;
  readonly clientName: string;
  readonly answerCount: number;
  readonly hasLowScore: boolean;
  readonly periodLabel: string;
}

export interface SurveyImportPreviewResponse {
  readonly previewToken: string;
  readonly expiresInSeconds: number;
  readonly fileName: string;
  readonly mode: ImportBatchMode;
  readonly detectedFormat: string;
  readonly primarySheet: string | null;
  readonly totalSourceRows: number;
  readonly validCount: number;
  readonly duplicateCount: number;
  readonly warningCount: number;
  readonly errorCount: number;
  readonly splitRowCount: number;
  readonly breakdown: Readonly<Record<"A" | "B" | "C", number>>;
  readonly autoAdjustments: readonly SurveyImportAutoAdjustmentDto[];
  readonly warnings: readonly { readonly row: number; readonly reason: string }[];
  readonly errors: readonly { readonly row: number; readonly reason: string }[];
  readonly sampleRows: readonly SurveyImportPreviewSampleRow[];
}

export interface SurveyImportCommitResponse {
  readonly batchId: string;
  readonly batchCode: string;
  readonly mode: ImportBatchMode;
  readonly importedCount: number;
  readonly replacedRecordCount: number;
  readonly replacedBatchCount: number;
}

export interface SurveyImportBatchItem {
  readonly id: string;
  readonly batchCode: string;
  readonly mode: ImportBatchMode;
  readonly status: "COMMITTED" | "ROLLED_BACK";
  readonly fileName: string;
  readonly totalRows: number;
  readonly importedCount: number;
  readonly duplicateSkipped: number;
  readonly errorCount: number;
  readonly createdByName: string | null;
  readonly createdAtWib: string;
  readonly rolledBackAtWib: string | null;
  readonly rollbackReason: string | null;
}

export interface SurveyImportBatchListResponse {
  readonly items: readonly SurveyImportBatchItem[];
}

export interface SurveyRollbackResponse {
  readonly batchId: string;
  readonly batchCode: string;
  readonly deletedRecordCount: number;
}
