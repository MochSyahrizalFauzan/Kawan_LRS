import { z } from "zod";

export const MAIL_DRIVER_VALUES = ["log", "smtp", "resend", "mailtarget"] as const;
export const MailDriverSchema = z.enum(MAIL_DRIVER_VALUES);
export type MailDriverValue = z.infer<typeof MailDriverSchema>;

export const EMAIL_EVENT_TYPE_VALUES = [
  "SURVEY_SUBMITTED",
  "SURVEY_LOW_SCORE",
  "COMPLAINT_SUBMITTED",
  "TEST_EMAIL",
  "SLA_BREACH_ALERT",
] as const;
export const EmailEventTypeSchema = z.enum(EMAIL_EVENT_TYPE_VALUES);
export type EmailEventTypeValue = z.infer<typeof EmailEventTypeSchema>;

export const EMAIL_LOG_STATUS_VALUES = ["QUEUED", "SENT", "FAILED", "LOGGED"] as const;
export const EmailLogStatusSchema = z.enum(EMAIL_LOG_STATUS_VALUES);
export type EmailLogStatusValue = z.infer<typeof EmailLogStatusSchema>;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// =============================================================================
// SKEMA VALIDASI MOD-07 (`settings`)
// =============================================================================

export const UpdateSystemSettingsSchema = z
  .object({
    csiTargetPct: z.coerce.number().min(0, "Target CSI minimal 0%.").max(100, "Target CSI maksimal 100%.").optional(),
    slaDefaultHours: z.coerce
      .number()
      .int()
      .min(1, "Batas SLA minimal 1 jam.")
      .max(720, "Batas SLA maksimal 720 jam.")
      .optional(),
    smapUrl: z
      .string()
      .trim()
      .max(500)
      .url("URL SMAP harus berupa alamat http/https yang valid.")
      .refine((v) => v.startsWith("http://") || v.startsWith("https://"), {
        message: "URL SMAP harus diawali http:// atau https://.",
      })
      .optional(),
    mailDriver: MailDriverSchema.optional(),
    mailFromName: z.string().trim().min(2, "Nama pengirim minimal 2 karakter.").max(150).optional(),
    mailFromAddress: z.string().trim().email("Alamat email pengirim tidak valid.").max(191).optional(),
  })
  .refine(
    (val) =>
      val.csiTargetPct !== undefined ||
      val.slaDefaultHours !== undefined ||
      val.smapUrl !== undefined ||
      val.mailDriver !== undefined ||
      val.mailFromName !== undefined ||
      val.mailFromAddress !== undefined,
    { message: "Minimal satu pengaturan harus dikirim untuk diperbarui." },
  );

export type UpdateSystemSettingsInput = z.infer<typeof UpdateSystemSettingsSchema>;

export const CreateNotificationRecipientSchema = z.object({
  name: z.string().trim().min(2, "Nama penerima minimal 2 karakter.").max(150),
  email: z
    .string()
    .trim()
    .email("Format email penerima tidak valid.")
    .max(191)
    .transform((v) => v.toLowerCase()),
  isActive: z.boolean().default(true),
  notifySurvey: z.boolean().default(true),
  notifyLowScore: z.boolean().default(true),
  notifyComplaint: z.boolean().default(true),
  notes: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export type CreateNotificationRecipientInput = z.infer<typeof CreateNotificationRecipientSchema>;

export const UpdateNotificationRecipientSchema = z
  .object({
    name: z.string().trim().min(2, "Nama penerima minimal 2 karakter.").max(150).optional(),
    email: z
      .string()
      .trim()
      .email("Format email penerima tidak valid.")
      .max(191)
      .transform((v) => v.toLowerCase())
      .optional(),
    isActive: z.boolean().optional(),
    notifySurvey: z.boolean().optional(),
    notifyLowScore: z.boolean().optional(),
    notifyComplaint: z.boolean().optional(),
    notes: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
  })
  .refine(
    (val) =>
      val.name !== undefined ||
      val.email !== undefined ||
      val.isActive !== undefined ||
      val.notifySurvey !== undefined ||
      val.notifyLowScore !== undefined ||
      val.notifyComplaint !== undefined ||
      val.notes !== undefined,
    { message: "Minimal satu field penerima notifikasi harus diperbarui." },
  );

export type UpdateNotificationRecipientInput = z.infer<typeof UpdateNotificationRecipientSchema>;

export const SendTestEmailSchema = z.object({
  recipientEmail: z
    .string()
    .trim()
    .email("Alamat email tujuan uji tidak valid.")
    .max(191)
    .transform((v) => v.toLowerCase()),
  recipientName: z
    .string()
    .trim()
    .max(150)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  note: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
});

export type SendTestEmailInput = z.infer<typeof SendTestEmailSchema>;

export const ListEmailLogsQuerySchema = z.object({
  eventType: z
    .union([EmailEventTypeSchema, z.literal(""), z.literal("all")])
    .optional()
    .transform((v) => (!v || v === "all" ? undefined : v)),
  status: z
    .union([EmailLogStatusSchema, z.literal(""), z.literal("all")])
    .optional()
    .transform((v) => (!v || v === "all" ? undefined : v)),
  search: z.string().trim().max(150).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListEmailLogsQuery = z.infer<typeof ListEmailLogsQuerySchema>;

export const PurgeEmailLogsSchema = z.object({
  mode: z.enum(["OLDER_THAN_30D", "ALL", "CUSTOM_DAYS"]).default("OLDER_THAN_30D"),
  olderThanDays: z.coerce.number().int().min(1).max(3650).optional(),
});

export type PurgeEmailLogsInput = z.infer<typeof PurgeEmailLogsSchema>;

export const MarkNotificationsReadSchema = z
  .object({
    scope: z.enum(["ALL", "SURVEY", "COMPLAINT", "ITEM"]).default("ALL"),
    itemType: z.enum(["SURVEY", "COMPLAINT"]).optional(),
    itemId: z
      .string()
      .trim()
      .optional()
      .refine((v) => v === undefined || UUID_REGEX.test(v), {
        message: "Format UUID notifikasi tidak valid.",
      }),
  })
  .superRefine((val, ctx) => {
    if (val.scope === "ITEM" && (!val.itemType || !val.itemId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["itemId"],
        message: "itemType dan itemId wajib diisi ketika scope adalah ITEM.",
      });
    }
  });

export type MarkNotificationsReadInput = z.infer<typeof MarkNotificationsReadSchema>;

// =============================================================================
// DTO RESPONSE MOD-07 (`settings`)
// =============================================================================

export interface MailDriverReadiness {
  readonly log: boolean;
  readonly smtp: boolean;
  readonly resend: boolean;
  readonly mailtarget: boolean;
  readonly activeDriverReady: boolean;
}

export interface SystemSettingsResponse {
  readonly csiTargetPct: number;
  readonly slaDefaultHours: number;
  readonly smapUrl: string;
  readonly timezone: string;
  readonly mailDriver: MailDriverValue;
  readonly mailFromName: string;
  readonly mailFromAddress: string;
  readonly driverReadiness: MailDriverReadiness;
  readonly updatedAtWib: string | null;
}

export interface NotificationRecipientItem {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly isActive: boolean;
  readonly notifySurvey: boolean;
  readonly notifyLowScore: boolean;
  readonly notifyComplaint: boolean;
  readonly notes: string | null;
  readonly createdAtWib: string;
  readonly updatedAtWib: string;
}

export interface NotificationRecipientListResponse {
  readonly items: readonly NotificationRecipientItem[];
  readonly total: number;
}

export interface SendTestEmailResponse {
  readonly emailLogId: string;
  readonly driver: MailDriverValue;
  readonly status: "SENT" | "LOGGED" | "FAILED";
  readonly recipientEmail: string;
  readonly message: string;
  readonly errorMessage: string | null;
  readonly timestampWib: string;
}

export interface EmailLogItem {
  readonly id: string;
  readonly eventType: EmailEventTypeValue;
  readonly driver: string;
  readonly recipientEmail: string;
  readonly recipientName: string | null;
  readonly subject: string;
  readonly status: EmailLogStatusValue;
  readonly attemptCount: number;
  readonly errorMessage: string | null;
  readonly payloadSummary: string | null;
  readonly referenceNo: string | null;
  readonly sentAtWib: string | null;
  readonly createdAtWib: string;
}

export interface EmailLogListResponse {
  readonly items: readonly EmailLogItem[];
  readonly meta: {
    readonly page: number;
    readonly pageSize: number;
    readonly total: number;
    readonly totalPages: number;
  };
}

export interface PurgeEmailLogsResponse {
  readonly deletedCount: number;
  readonly mode: "OLDER_THAN_30D" | "ALL" | "CUSTOM_DAYS";
  readonly executedAtWib: string;
}

export interface BellNotificationItem {
  readonly id: string;
  readonly type: "SURVEY" | "COMPLAINT";
  readonly severity: "INFO" | "WARNING" | "CRITICAL";
  readonly referenceNo: string;
  readonly title: string;
  readonly subtitle: string;
  readonly targetPath: "/admin/surveys" | "/admin/complaints" | null;
  readonly createdAtWib: string;
}

export interface BellNotificationsResponse {
  readonly unreadCount: number;
  readonly unreadSurveyCount: number;
  readonly unreadComplaintCount: number;
  readonly items: readonly BellNotificationItem[];
}
