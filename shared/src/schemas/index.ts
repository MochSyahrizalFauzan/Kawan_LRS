import { z } from "zod";
import {
  INDICATOR_CODES,
  LOW_SATISFACTION_THRESHOLD,
  MIN_LOW_SCORE_REASON_LENGTH,
  SURVEY_SCORE_MAX,
  SURVEY_SCORE_MIN,
  SYSTEM_TIMEZONE,
} from "../constants/indicators.js";
import { PERMISSION_KEYS, ROLE_CODES } from "../constants/permissions.js";

export const LanguageSchema = z.enum(["id", "en"]);
export type Language = z.infer<typeof LanguageSchema>;

export const CategoryCodeSchema = z.enum(["A", "B", "C"]);
export const IndicatorCodeSchema = z.enum(INDICATOR_CODES);
export const RoleCodeSchema = z.enum(ROLE_CODES);
export const PermissionKeySchema = z.enum(PERMISSION_KEYS);

export const ComplaintTypeSchema = z.enum(["TEKNIS", "NON_TEKNIS"]);
export type ComplaintType = z.infer<typeof ComplaintTypeSchema>;

export const ComplaintStatusSchema = z.enum(["OPEN", "IN_PROGRESS", "RESOLVED"]);
export type ComplaintStatus = z.infer<typeof ComplaintStatusSchema>;

export const SurveyScoreSchema = z.number().int().min(SURVEY_SCORE_MIN).max(SURVEY_SCORE_MAX);

export const SurveyIndicatorAnswerSchema = z
  .object({
    indicatorCode: IndicatorCodeSchema,
    importance: SurveyScoreSchema,
    satisfaction: SurveyScoreSchema,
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

export type SurveyIndicatorAnswer = z.infer<typeof SurveyIndicatorAnswerSchema>;

export const WibPeriodFilterSchema = z.object({
  projectId: z.string().trim().min(1).optional(),
  yearFrom: z.number().int().min(2000).max(2100).optional(),
  monthFrom: z.number().int().min(1).max(12).optional(),
  yearTo: z.number().int().min(2000).max(2100).optional(),
  monthTo: z.number().int().min(1).max(12).optional(),
});

export type WibPeriodFilter = z.infer<typeof WibPeriodFilterSchema>;

export const HealthResponseSchema = z.object({
  status: z.literal("ok"),
  service: z.string(),
  timezone: z.literal(SYSTEM_TIMEZONE),
  timestampWib: z.string(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export * from "./rbac-audit.js";
export * from "./master-data.js";
export * from "./qr-links.js";
export * from "./public-portal.js";
export * from "./analytics.js";
export * from "./surveys.js";
export * from "./complaints.js";
export * from "./settings.js";
