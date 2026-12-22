import type { SurveyDetailResponse } from "@kawan-lrs/shared";
import type { Prisma } from "@prisma/client";
import { getWibTimestampParts } from "../../core/auth-security/index.js";
import type { SurveysRepository } from "./surveys.repository.js";

export class SurveysError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "SurveysError";
    this.status = status;
    this.code = code;
  }
}

export interface SurveysActorContext {
  readonly userId: string | null;
  readonly fullName: string;
  readonly email: string | null;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
}

export function formatWibDateTime(date: Date): string {
  const p = getWibTimestampParts(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hours)}:${pad(p.minutes)} WIB`;
}

export function toDetailDto(
  row: NonNullable<Awaited<ReturnType<SurveysRepository["findSurveyById"]>>>,
): SurveyDetailResponse {
  return {
    id: row.id,
    referenceNo: row.referenceNo,
    source: row.source,
    category: row.category,
    language: row.language,
    projectId: row.projectId,
    projectCode: row.projectCodeSnapshot,
    projectName: row.projectNameSnapshot,
    accompanyingPersonnelName: row.accompanyingPersonnelName,
    qrCodeLabel: row.qrLink?.qrCodeLabel ?? null,
    qrShortCode: row.qrLink?.shortCode ?? null,
    importBatchCode: row.importBatch?.batchCode ?? null,
    clientName: row.clientName,
    clientInstitution: row.clientInstitution,
    clientSection: row.clientSection,
    clientRole: row.clientRole,
    clientPhone: row.clientPhone,
    clientEmail: row.clientEmail,
    generalNotes: row.generalNotes,
    hasLowScore: row.hasLowScore,
    periodYear: row.periodYear,
    periodMonth: row.periodMonth,
    submittedAt: getWibTimestampParts(row.submittedAt).isoWib,
    submittedAtWib: formatWibDateTime(row.submittedAt),
    answers: row.answers.map((a) => ({
      indicatorCode: a.indicatorCode,
      category: a.category,
      importanceScore: a.importanceScore,
      satisfactionScore: a.satisfactionScore,
      lowScoreReason: a.lowScoreReason,
    })),
  };
}

export function surveyMetadataSnapshot(row: SurveyDetailResponse): Prisma.InputJsonObject {
  return {
    id: row.id,
    referenceNo: row.referenceNo,
    projectId: row.projectId,
    projectCode: row.projectCode,
    projectName: row.projectName,
    clientName: row.clientName,
    clientInstitution: row.clientInstitution,
    clientSection: row.clientSection,
    clientRole: row.clientRole,
    clientPhone: row.clientPhone,
    clientEmail: row.clientEmail,
    accompanyingPersonnelName: row.accompanyingPersonnelName,
    generalNotes: row.generalNotes,
  };
}
