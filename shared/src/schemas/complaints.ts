import { z } from "zod";
import type { ImportBatchMode, SurveyImportAutoAdjustmentDto } from "./surveys.js";

export const COMPLAINT_SOURCE_VALUES = ["PUBLIC_FORM", "MANUAL_ADMIN", "EXCEL_IMPORT"] as const;
export const ComplaintSourceSchema = z.enum(COMPLAINT_SOURCE_VALUES);
export type ComplaintSourceValue = z.infer<typeof ComplaintSourceSchema>;

export type ComplaintUrgencyValue = "RENDAH" | "SEDANG" | "TINGGI" | "KRITIS";
const LocalUrgencySchema = z.enum(["RENDAH", "SEDANG", "TINGGI", "KRITIS"]);

export const COMPLAINT_SLA_STATE_VALUES = [
  "ON_TRACK",
  "NEAR_BREACH",
  "BREACHED",
  "MET",
  "OVERDUE_RESOLVED",
] as const;
export type ComplaintSlaState = (typeof COMPLAINT_SLA_STATE_VALUES)[number];

export const COMPLAINT_SLA_FILTER_VALUES = ["ALL", "ON_TRACK", "NEAR_BREACH", "BREACHED"] as const;
export const ComplaintSlaFilterSchema = z.enum(COMPLAINT_SLA_FILTER_VALUES);
export type ComplaintSlaFilter = z.infer<typeof ComplaintSlaFilterSchema>;

export const COMPLAINT_EXPORT_FORMAT_VALUES = ["xlsx", "csv"] as const;
export const ComplaintExportFormatSchema = z.enum(COMPLAINT_EXPORT_FORMAT_VALUES);
export type ComplaintExportFormat = z.infer<typeof ComplaintExportFormatSchema>;

const LocalComplaintTypeSchema = z.enum(["TEKNIS", "NON_TEKNIS"]);
const LocalComplaintStatusSchema = z.enum(["OPEN", "IN_PROGRESS", "RESOLVED"]);
const LocalImportBatchModeSchema = z.enum(["APPEND", "REPLACE"]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const OptionalYearSchema = z
  .union([z.coerce.number().int().min(2000).max(2100), z.literal(""), z.undefined()])
  .transform((v) => (typeof v === "number" ? v : undefined));

const OptionalMonthSchema = z
  .union([z.coerce.number().int().min(1).max(12), z.literal(""), z.undefined()])
  .transform((v) => (typeof v === "number" ? v : undefined));

const OptionalTrimmedString = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

const PatchOptionalString = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null));

const OptionalUuidNullable = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine((v) => v === null || UUID_REGEX.test(v), {
    message: "Format UUID tidak valid.",
  });

const PatchOptionalUuid = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null))
  .refine((v) => v === undefined || v === null || UUID_REGEX.test(v), {
    message: "Format UUID tidak valid.",
  });

function validatePeriodOrder(
  val: {
    fromYear?: number;
    fromMonth?: number;
    toYear?: number;
    toMonth?: number;
  },
  ctx: z.RefinementCtx,
): void {
  const fromYear = val.fromYear ?? val.toYear;
  const toYear = val.toYear ?? val.fromYear;
  if (fromYear !== undefined && toYear !== undefined) {
    const fromMonth = val.fromMonth ?? 1;
    const toMonth = val.toMonth ?? 12;
    if (fromYear * 100 + fromMonth > toYear * 100 + toMonth) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["toYear"],
        message: "Rentang periode tidak valid: periode akhir tidak boleh lebih awal dari periode awal.",
      });
    }
  }
}

// =============================================================================
// QUERY, MUTASI & IMPORT MOD-04 (`complaints`)
// =============================================================================

export const ListComplaintsQuerySchema = z
  .object({
    search: z.string().trim().max(150).optional(),
    projectId: z
      .string()
      .trim()
      .max(64)
      .optional()
      .transform((v) => (!v || v.toLowerCase() === "all" ? undefined : v)),
    complaintType: z
      .union([LocalComplaintTypeSchema, z.literal(""), z.literal("all")])
      .optional()
      .transform((v) => (!v || v === "all" ? undefined : v)),
    status: z
      .union([LocalComplaintStatusSchema, z.literal(""), z.literal("all")])
      .optional()
      .transform((v) => (!v || v === "all" ? undefined : v)),
    urgency: z
      .union([LocalUrgencySchema, z.literal(""), z.literal("all")])
      .optional()
      .transform((v) => (!v || v === "all" ? undefined : v)),
    slaState: z
      .union([ComplaintSlaFilterSchema, z.literal("")])
      .optional()
      .transform((v) => (!v || v === "ALL" ? undefined : v)),
    fromYear: OptionalYearSchema,
    fromMonth: OptionalMonthSchema,
    toYear: OptionalYearSchema,
    toMonth: OptionalMonthSchema,
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(200).default(20),
  })
  .superRefine(validatePeriodOrder);

export type ListComplaintsQuery = z.infer<typeof ListComplaintsQuerySchema>;

export const ComplaintExportQuerySchema = z
  .object({
    format: ComplaintExportFormatSchema.default("xlsx"),
    search: z.string().trim().max(150).optional(),
    projectId: z
      .string()
      .trim()
      .max(64)
      .optional()
      .transform((v) => (!v || v.toLowerCase() === "all" ? undefined : v)),
    complaintType: z
      .union([LocalComplaintTypeSchema, z.literal(""), z.literal("all")])
      .optional()
      .transform((v) => (!v || v === "all" ? undefined : v)),
    status: z
      .union([LocalComplaintStatusSchema, z.literal(""), z.literal("all")])
      .optional()
      .transform((v) => (!v || v === "all" ? undefined : v)),
    urgency: z
      .union([LocalUrgencySchema, z.literal(""), z.literal("all")])
      .optional()
      .transform((v) => (!v || v === "all" ? undefined : v)),
    slaState: z
      .union([ComplaintSlaFilterSchema, z.literal("")])
      .optional()
      .transform((v) => (!v || v === "ALL" ? undefined : v)),
    fromYear: OptionalYearSchema,
    fromMonth: OptionalMonthSchema,
    toYear: OptionalYearSchema,
    toMonth: OptionalMonthSchema,
  })
  .superRefine(validatePeriodOrder);

export type ComplaintExportQuery = z.infer<typeof ComplaintExportQuerySchema>;

export const CreateManualComplaintSchema = z.object({
  reporterName: z.string().trim().min(2, "Nama pelapor minimal 2 karakter.").max(150),
  reporterCompany: OptionalTrimmedString(191),
  reporterContact: OptionalTrimmedString(100),
  projectId: OptionalUuidNullable,
  projectNameManual: OptionalTrimmedString(191),
  complaintType: LocalComplaintTypeSchema,
  urgency: LocalUrgencySchema.default("SEDANG"),
  title: z.string().trim().min(5, "Judul keluhan minimal 5 karakter.").max(191),
  description: z.string().trim().min(10, "Uraian keluhan minimal 10 karakter.").max(5000),
  assignedPersonnelId: OptionalUuidNullable,
  picName: OptionalTrimmedString(150),
  projectManagerName: OptionalTrimmedString(150),
  siteManagerName: OptionalTrimmedString(150),
  projectAdminName: OptionalTrimmedString(150),
});

export type CreateManualComplaintInput = z.infer<typeof CreateManualComplaintSchema>;

export const UpdateComplaintWorkflowSchema = z
  .object({
    status: LocalComplaintStatusSchema.optional(),
    urgency: LocalUrgencySchema.optional(),
    assignedPersonnelId: PatchOptionalUuid,
    picName: PatchOptionalString(150),
    projectManagerName: PatchOptionalString(150),
    siteManagerName: PatchOptionalString(150),
    projectAdminName: PatchOptionalString(150),
    rootCauseAnalysis: PatchOptionalString(5000),
    correctiveAction: PatchOptionalString(5000),
    preventiveAction: PatchOptionalString(5000),
    timelineNote: z
      .string()
      .trim()
      .max(1000)
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
  })
  .refine(
    (val) =>
      val.status !== undefined ||
      val.urgency !== undefined ||
      val.assignedPersonnelId !== undefined ||
      val.picName !== undefined ||
      val.projectManagerName !== undefined ||
      val.siteManagerName !== undefined ||
      val.projectAdminName !== undefined ||
      val.rootCauseAnalysis !== undefined ||
      val.correctiveAction !== undefined ||
      val.preventiveAction !== undefined ||
      val.timelineNote !== undefined,
    { message: "Minimal satu field workflow atau RCA/CAPA harus diisi untuk diperbarui." },
  );

export type UpdateComplaintWorkflowInput = z.infer<typeof UpdateComplaintWorkflowSchema>;

export const CommitComplaintImportSchema = z.object({
  previewToken: z.string().trim().min(16, "Token pratinjau impor keluhan tidak valid.").max(128),
  mode: LocalImportBatchModeSchema.default("APPEND"),
});

export type CommitComplaintImportInput = z.infer<typeof CommitComplaintImportSchema>;

export const RollbackComplaintBatchSchema = z.object({
  reason: z.string().trim().min(5, "Alasan rollback minimal 5 karakter.").max(500),
});

export type RollbackComplaintBatchInput = z.infer<typeof RollbackComplaintBatchSchema>;

// =============================================================================
// DTO RESPONSE MOD-04 (`complaints`)
// =============================================================================

export interface ComplaintTimelineEntry {
  readonly timestampWib: string;
  readonly actorName: string;
  readonly action: string;
  readonly fromStatus?: "OPEN" | "IN_PROGRESS" | "RESOLVED" | null;
  readonly toStatus?: "OPEN" | "IN_PROGRESS" | "RESOLVED" | null;
  readonly note: string;
}

export interface ComplaintAttachmentItem {
  readonly id: string;
  readonly originalName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly createdAtWib: string;
}

export interface ComplaintSlaInfo {
  readonly state: ComplaintSlaState;
  readonly slaHours: number;
  readonly slaDueAtWib: string;
  readonly remainingHours: number | null;
  readonly overdueHours: number | null;
  readonly label: string;
}

export interface ComplaintListItem {
  readonly id: string;
  readonly ticketNo: string;
  readonly source: ComplaintSourceValue;
  readonly projectId: string | null;
  readonly projectCode: string | null;
  readonly projectName: string;
  readonly reporterName: string;
  readonly reporterCompany: string | null;
  readonly reporterContact: string | null;
  readonly complaintType: "TEKNIS" | "NON_TEKNIS";
  readonly urgency: ComplaintUrgencyValue;
  readonly title: string;
  readonly description: string;
  readonly status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  readonly sla: ComplaintSlaInfo;
  readonly assignedPersonnelId: string | null;
  readonly picName: string | null;
  readonly hasRcaCapa: boolean;
  readonly attachmentCount: number;
  readonly isRead: boolean;
  readonly submittedAtWib: string;
  readonly periodYear: number;
  readonly periodMonth: number;
  readonly importBatchCode: string | null;
}

export interface ComplaintDetailResponse extends ComplaintListItem {
  readonly projectManagerName: string | null;
  readonly siteManagerName: string | null;
  readonly projectAdminName: string | null;
  readonly rootCauseAnalysis: string | null;
  readonly correctiveAction: string | null;
  readonly preventiveAction: string | null;
  readonly inProgressAtWib: string | null;
  readonly resolvedAtWib: string | null;
  readonly timelineNotes: readonly ComplaintTimelineEntry[];
  readonly attachments: readonly ComplaintAttachmentItem[];
}

export interface ComplaintBoardSummary {
  readonly total: number;
  readonly open: number;
  readonly inProgress: number;
  readonly resolved: number;
  readonly slaOnTrack: number;
  readonly slaNearBreach: number;
  readonly slaBreached: number;
}

export interface ComplaintListResponse {
  readonly items: readonly ComplaintListItem[];
  readonly summary: ComplaintBoardSummary;
  readonly meta: {
    readonly page: number;
    readonly pageSize: number;
    readonly total: number;
    readonly totalPages: number;
  };
}

export interface ComplaintAttachmentDownloadResponse {
  readonly attachmentId: string;
  readonly originalName: string;
  readonly mimeType: string;
  readonly downloadUrl: string;
  readonly expiresInSeconds: number;
}

export interface ComplaintImportPreviewSampleRow {
  readonly sourceRow: number;
  readonly projectName: string;
  readonly complaintType: "TEKNIS" | "NON_TEKNIS";
  readonly status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  readonly urgency: ComplaintUrgencyValue;
  readonly descriptionPreview: string;
  readonly periodLabel: string;
}

export interface ComplaintImportPreviewResponse {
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
  readonly breakdown: Readonly<Record<"OPEN" | "IN_PROGRESS" | "RESOLVED", number>>;
  readonly autoAdjustments: readonly SurveyImportAutoAdjustmentDto[];
  readonly warnings: readonly { readonly row: number; readonly reason: string }[];
  readonly errors: readonly { readonly row: number; readonly reason: string }[];
  readonly sampleRows: readonly ComplaintImportPreviewSampleRow[];
}

export interface ComplaintImportCommitResponse {
  readonly batchId: string;
  readonly batchCode: string;
  readonly mode: ImportBatchMode;
  readonly importedCount: number;
  readonly replacedRecordCount: number;
  readonly replacedBatchCount: number;
}

export interface ComplaintImportBatchItem {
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

export interface ComplaintImportBatchListResponse {
  readonly items: readonly ComplaintImportBatchItem[];
}

export interface ComplaintRollbackResponse {
  readonly batchId: string;
  readonly batchCode: string;
  readonly deletedRecordCount: number;
  readonly rolledBackAtWib: string;
}
