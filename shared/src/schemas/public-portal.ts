import { z } from "zod";
import {
  INDICATOR_CODES,
  LOW_SATISFACTION_THRESHOLD,
  MIN_LOW_SCORE_REASON_LENGTH,
  SURVEY_CATEGORIES,
  SURVEY_SCORE_MAX,
  SURVEY_SCORE_MIN,
} from "../constants/indicators.js";
import type { QrCategoryMode, QrLinkPersonnelSummary, QrLinkProjectSummary, QrLinkType, QrLockedCategory, QrResolveErrorCode } from "./qr-links.js";

const PublicLanguageSchema = z.enum(["id", "en"]);
const PublicCategoryCodeSchema = z.enum(["A", "B", "C"]);
const PublicComplaintTypeSchema = z.enum(["TEKNIS", "NON_TEKNIS"]);
const PublicSurveyScoreSchema = z.number().int().min(SURVEY_SCORE_MIN).max(SURVEY_SCORE_MAX);

const PublicSurveyIndicatorAnswerSchema = z
  .object({
    indicatorCode: z.enum(INDICATOR_CODES),
    importance: PublicSurveyScoreSchema,
    satisfaction: PublicSurveyScoreSchema,
    reason: z.string().trim().max(1000).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.satisfaction < LOW_SATISFACTION_THRESHOLD) {
      const cleaned = (val.reason ?? "").trim();
      if (cleaned.length < MIN_LOW_SCORE_REASON_LENGTH) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["reason"],
          message: `Alasan wajib diisi minimal ${MIN_LOW_SCORE_REASON_LENGTH} karakter jika skor kepuasan < ${LOW_SATISFACTION_THRESHOLD}.`,
        });
      }
    }
  });

export const COMPLAINT_URGENCY_VALUES = ["RENDAH", "SEDANG", "TINGGI", "KRITIS"] as const;
export const ComplaintUrgencySchema = z.enum(COMPLAINT_URGENCY_VALUES);
export type ComplaintUrgency = z.infer<typeof ComplaintUrgencySchema>;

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
  .refine(
    (v) => v === null || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
    { message: "Format UUID proyek tidak valid." },
  );

const OptionalEmail = z
  .string()
  .trim()
  .max(191)
  .optional()
  .nullable()
  .transform((v) => (v && v.length > 0 ? v.toLowerCase() : null))
  .refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
    message: "Format email tidak valid.",
  });

const FormStartedAtSchema = z.union([z.number(), z.string()]).optional();

// =============================================================================
// PUBLIC CONTEXT DTO (`GET /api/public/context`)
// =============================================================================

export interface PublicProjectOption {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly clientName: string;
}

export interface PublicQrContext {
  readonly valid: true;
  readonly qrLinkId: string;
  readonly qrCodeLabel: string;
  readonly shortCode: string;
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
}

export interface PublicQrErrorInfo {
  readonly code: QrResolveErrorCode | string;
  readonly message: string;
  readonly details?: Record<string, unknown>;
}

export interface PublicContextResponse {
  readonly projects: readonly PublicProjectOption[];
  readonly qrContext: PublicQrContext | null;
  readonly qrError: PublicQrErrorInfo | null;
  readonly smapUrl: string;
}

// =============================================================================
// SUBMIT PUBLIC SURVEY (`POST /api/public/surveys`)
// =============================================================================

const EXPECTED_INDICATOR_CODES_BY_CATEGORY: Readonly<Record<"A" | "B" | "C", readonly string[]>> = {
  A: SURVEY_CATEGORIES.find((c) => c.code === "A")?.indicators.map((i) => i.code) ?? [],
  B: SURVEY_CATEGORIES.find((c) => c.code === "B")?.indicators.map((i) => i.code) ?? [],
  C: SURVEY_CATEGORIES.find((c) => c.code === "C")?.indicators.map((i) => i.code) ?? [],
};

export const SubmitPublicSurveySchema = z
  .object({
    isAnonymous: z.boolean().default(false),
    clientName: OptionalTrimmedString(150),
    clientInstitution: OptionalTrimmedString(191),
    clientSection: OptionalTrimmedString(150),
    clientRole: OptionalTrimmedString(150),
    clientPhone: OptionalTrimmedString(32),
    clientEmail: OptionalEmail,
    projectId: OptionalUuid,
    customProjectName: OptionalTrimmedString(191),
    category: PublicCategoryCodeSchema,
    language: PublicLanguageSchema.default("id"),
    answers: z.array(PublicSurveyIndicatorAnswerSchema).min(5, "Seluruh indikator pada kategori wajib diisi."),
    generalNotes: OptionalTrimmedString(2000),
    consentAccepted: z.literal(true, {
      errorMap: () => ({
        message: "Persetujuan pemrosesan data (UU PDP) wajib dicentang sebelum mengirim.",
      }),
    }),
    qrShortCode: OptionalTrimmedString(32),
    visitCode: OptionalTrimmedString(64),
    turnstileToken: OptionalTrimmedString(2048),
    honeypot: z.string().max(255).optional(),
    formStartedAt: FormStartedAtSchema,
  })
  .superRefine((val, ctx) => {
    if (!val.isAnonymous && (!val.clientName || val.clientName.trim().length < 2)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["clientName"],
        message: "Nama responden minimal 2 karakter, atau aktifkan opsi Anonim (NN).",
      });
    }

    const expectedCodes = EXPECTED_INDICATOR_CODES_BY_CATEGORY[val.category];
    const seen = new Set<string>();
    for (let i = 0; i < val.answers.length; i += 1) {
      const code = val.answers[i]!.indicatorCode;
      if (!expectedCodes.includes(code)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["answers", i, "indicatorCode"],
          message: `Indikator "${code}" tidak termasuk dalam Kategori ${val.category}.`,
        });
      }
      if (seen.has(code)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["answers", i, "indicatorCode"],
          message: `Indikator "${code}" dikirim lebih dari satu kali.`,
        });
      }
      seen.add(code);
    }

    if (seen.size !== expectedCodes.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["answers"],
        message: `Kategori ${val.category} wajib mengisi tepat ${expectedCodes.length} indikator lengkap.`,
      });
    }
  });

export type SubmitPublicSurveyInput = z.infer<typeof SubmitPublicSurveySchema>;

export interface SubmitPublicSurveyResponse {
  readonly idempotentReplay: boolean;
  readonly referenceNo: string;
  readonly category: "A" | "B" | "C";
  readonly projectName: string;
  readonly submittedAtWib: string;
  readonly hasLowScore: boolean;
  readonly smapUrl: string;
}

// =============================================================================
// SUBMIT PUBLIC COMPLAINT — SATU ARAH (`POST /api/public/complaints`)
// =============================================================================

const ConsentBooleanSchema = z.preprocess(
  (v) => (v === "true" || v === true ? true : v),
  z.literal(true, {
    errorMap: () => ({
      message: "Persetujuan pemrosesan data (UU PDP) wajib dicentang sebelum mengirim.",
    }),
  }),
);

export const SubmitPublicComplaintSchema = z.object({
  reporterName: z
    .string()
    .trim()
    .min(2, "Nama pelapor minimal 2 karakter.")
    .max(150, "Nama pelapor maksimal 150 karakter."),
  reporterCompany: OptionalTrimmedString(191),
  reporterContact: z
    .string()
    .trim()
    .min(5, "Kontak pelapor (email atau telepon/WA) minimal 5 karakter.")
    .max(100, "Kontak pelapor maksimal 100 karakter."),
  projectId: OptionalUuid,
  customProjectName: OptionalTrimmedString(191),
  complaintType: PublicComplaintTypeSchema,
  urgency: ComplaintUrgencySchema.default("SEDANG"),
  title: z
    .string()
    .trim()
    .min(5, "Judul keluhan minimal 5 karakter.")
    .max(191, "Judul keluhan maksimal 191 karakter."),
  description: z
    .string()
    .trim()
    .min(10, "Uraian kendala minimal 10 karakter.")
    .max(4000, "Uraian kendala maksimal 4000 karakter."),
  language: PublicLanguageSchema.default("id"),
  consentAccepted: ConsentBooleanSchema,
  qrShortCode: OptionalTrimmedString(32),
  turnstileToken: OptionalTrimmedString(2048),
  honeypot: z.string().max(255).optional(),
  formStartedAt: FormStartedAtSchema,
});

export type SubmitPublicComplaintInput = z.infer<typeof SubmitPublicComplaintSchema>;

/**
 * Respons satu arah untuk keluhan pelanggan (FR-03):
 * Sengaja TIDAK mengekspos `ticketNo` internal atau fitur pelacakan tiket publik.
 */
export interface SubmitPublicComplaintResponse {
  readonly idempotentReplay: boolean;
  readonly projectName: string;
  readonly complaintType: "TEKNIS" | "NON_TEKNIS";
  readonly attachmentCount: number;
  readonly submittedAtWib: string;
  readonly smapUrl: string;
}
