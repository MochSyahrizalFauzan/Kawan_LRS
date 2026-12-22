import { z } from "zod";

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
  if (fromYear === undefined || toYear === undefined) return;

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

const BaseComplaintFilterFields = {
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
};

// =============================================================================
// QUERY, MUTASI & IMPORT MOD-04 (`complaints`)
// =============================================================================

export const ListComplaintsQuerySchema = z
  .object({
    ...BaseComplaintFilterFields,
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(200).default(20),
  })
  .superRefine(validatePeriodOrder);

export type ListComplaintsQuery = z.infer<typeof ListComplaintsQuerySchema>;

export const ComplaintExportQuerySchema = z
  .object({
    format: ComplaintExportFormatSchema.default("xlsx"),
    ...BaseComplaintFilterFields,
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
