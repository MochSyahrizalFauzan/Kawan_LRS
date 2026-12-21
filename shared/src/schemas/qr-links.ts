import { z } from "zod";

export const QR_LINK_TYPE_VALUES = ["GENERAL", "PROJECT"] as const;
export const QrLinkTypeSchema = z.enum(QR_LINK_TYPE_VALUES);
export type QrLinkType = z.infer<typeof QrLinkTypeSchema>;

export const QR_CATEGORY_MODE_VALUES = ["LOCKED", "OPEN"] as const;
export const QrCategoryModeSchema = z.enum(QR_CATEGORY_MODE_VALUES);
export type QrCategoryMode = z.infer<typeof QrCategoryModeSchema>;

export const QR_EXPIRY_PRESET_VALUES = [
  "15m",
  "1h",
  "24h",
  "7d",
  "30d",
  "custom",
  "never",
] as const;
export const QrExpiryPresetSchema = z.enum(QR_EXPIRY_PRESET_VALUES);
export type QrExpiryPreset = z.infer<typeof QrExpiryPresetSchema>;

export const QR_COMPUTED_STATUS_VALUES = ["ACTIVE", "EXPIRED", "REVOKED"] as const;
export const QrComputedStatusSchema = z.enum(QR_COMPUTED_STATUS_VALUES);
export type QrComputedStatus = z.infer<typeof QrComputedStatusSchema>;

export const QR_VISIT_STATUS_VALUES = ["OPENED", "SUBMITTED"] as const;
export const QrVisitStatusSchema = z.enum(QR_VISIT_STATUS_VALUES);
export type QrVisitStatus = z.infer<typeof QrVisitStatusSchema>;

export type QrLockedCategory = "A" | "B" | "C";

const OptionalTrimmedString = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

const OptionalUuid = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine((v) => v === null || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v), {
    message: "Format UUID tidak valid.",
  });

export const ListQrLinksQuerySchema = z.object({
  search: z.string().trim().max(150).optional(),
  type: z.union([QrLinkTypeSchema, z.literal("")]).optional().transform((v) => (v ? v : undefined)),
  projectId: OptionalUuid,
  status: z.union([QrComputedStatusSchema, z.literal("")]).optional().transform((v) => (v ? v : undefined)),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListQrLinksQuery = z.infer<typeof ListQrLinksQuerySchema>;

export const CreateQrLinkSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Judul tautan QR minimal 3 karakter.")
      .max(191, "Judul tautan QR maksimal 191 karakter."),
    type: QrLinkTypeSchema.default("PROJECT"),
    categoryMode: QrCategoryModeSchema.default("OPEN"),
    lockedCategory: z.enum(["A", "B", "C"]).optional().nullable(),
    projectId: OptionalUuid,
    personnelId: OptionalUuid,
    prefillClientName: OptionalTrimmedString(150),
    prefillClientInstitution: OptionalTrimmedString(191),
    prefillClientRole: OptionalTrimmedString(150),
    prefillClientPhone: OptionalTrimmedString(32),
    expiryPreset: QrExpiryPresetSchema.default("7d"),
    expiresAt: z
      .string()
      .trim()
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null)),
  })
  .superRefine((val, ctx) => {
    if (val.type === "PROJECT" && !val.projectId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["projectId"],
        message: "Proyek wajib dipilih untuk QR tipe PROJECT.",
      });
    }
    if (val.categoryMode === "LOCKED" && !val.lockedCategory) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lockedCategory"],
        message: "Kategori terkunci (A, B, atau C) wajib dipilih untuk mode LOCKED.",
      });
    }
    if (val.expiryPreset === "custom") {
      if (!val.expiresAt) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["expiresAt"],
          message: "Tanggal kedaluwarsa kustom wajib diisi.",
        });
      } else if (Number.isNaN(Date.parse(val.expiresAt))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["expiresAt"],
          message: "Format tanggal kedaluwarsa tidak valid.",
        });
      }
    }
  });
export type CreateQrLinkInput = z.infer<typeof CreateQrLinkSchema>;

export const RevokeQrLinkSchema = z.object({
  revokedReason: z
    .string()
    .trim()
    .min(3, "Alasan pencabutan minimal 3 karakter.")
    .max(500, "Alasan pencabutan maksimal 500 karakter."),
});
export type RevokeQrLinkInput = z.infer<typeof RevokeQrLinkSchema>;

export const ListQrScanLogsQuerySchema = z.object({
  status: z.union([QrVisitStatusSchema, z.literal("")]).optional().transform((v) => (v ? v : undefined)),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListQrScanLogsQuery = z.infer<typeof ListQrScanLogsQuerySchema>;

export interface QrLinkProjectSummary {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly clientName: string;
  readonly status: "ACTIVE" | "COMPLETED" | "ARCHIVED";
}

export interface QrLinkPersonnelSummary {
  readonly id: string;
  readonly name: string;
  readonly division: string;
}

export interface QrLinkListItem {
  readonly id: string;
  readonly qrCodeLabel: string;
  readonly shortCode: string;
  readonly shortUrl: string;
  readonly title: string;
  readonly type: QrLinkType;
  readonly categoryMode: QrCategoryMode;
  readonly lockedCategory: QrLockedCategory | null;
  readonly status: QrComputedStatus;
  readonly isSystemDefault: boolean;
  readonly project: QrLinkProjectSummary | null;
  readonly personnel: QrLinkPersonnelSummary | null;
  readonly prefill: {
    readonly clientName: string | null;
    readonly clientInstitution: string | null;
    readonly clientRole: string | null;
    readonly clientPhone: string | null;
  };
  readonly expiryPreset: string | null;
  readonly expiresAt: string | null;
  readonly expiresAtWib: string | null;
  readonly revokedAt: string | null;
  readonly revokedAtWib: string | null;
  readonly revokedReason: string | null;
  readonly openCount: number;
  readonly submitCount: number;
  readonly conversionRatePct: number;
  readonly lastOpenedAtWib: string | null;
  readonly lastSubmittedAtWib: string | null;
  readonly lastDevice: string | null;
  readonly createdAtWib: string;
}

export interface QrLinkSummaryKpi {
  readonly totalLinks: number;
  readonly activeLinks: number;
  readonly totalOpened: number;
  readonly totalSubmitted: number;
  readonly conversionRatePct: number;
}

export interface QrLinkListResponse {
  readonly items: readonly QrLinkListItem[];
  readonly summary: QrLinkSummaryKpi;
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly totalPages: number;
}

export interface QrScanLogItem {
  readonly id: string;
  readonly visitCode: string;
  readonly status: QrVisitStatus;
  readonly deviceType: string | null;
  readonly openedAt: string;
  readonly openedAtWib: string;
  readonly submittedAt: string | null;
  readonly submittedAtWib: string | null;
  readonly durationSeconds: number | null;
  readonly surveyResponseId: string | null;
}

export interface QrScanLogListResponse {
  readonly qrLink: QrLinkListItem;
  readonly items: readonly QrScanLogItem[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly totalPages: number;
}

export type QrResolveErrorCode =
  | "QR_NOT_FOUND"
  | "QR_REVOKED"
  | "QR_EXPIRED"
  | "PROJECT_INACTIVE";

export interface QrResolveResponse {
  readonly valid: true;
  readonly qrLinkId: string;
  readonly qrCodeLabel: string;
  readonly shortCode: string;
  readonly visitCode: string;
  readonly title: string;
  readonly type: QrLinkType;
  readonly categoryMode: QrCategoryMode;
  readonly lockedCategory: QrLockedCategory | null;
  readonly project: QrLinkProjectSummary | null;
  readonly personnel: QrLinkPersonnelSummary | null;
  readonly prefill: {
    readonly clientName: string | null;
    readonly clientInstitution: string | null;
    readonly clientRole: string | null;
    readonly clientPhone: string | null;
  };
  readonly redirectPath: string;
}
