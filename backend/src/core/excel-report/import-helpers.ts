import { randomBytes, randomUUID } from "node:crypto";
import { COMPLAINT_SLA_HOURS } from "@kawan-lrs/shared";
import {
  ComplaintSource,
  SurveySource,
  type ImportBatchMode,
  type ImportBatchType,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
import type { Redis } from "ioredis";
import { getWibTimestampParts } from "../auth-security/index.js";
import type {
  ComplaintImportPreview,
  ParsedComplaintRecord,
  ParsedSurveyRecord,
  SurveyImportPreview,
} from "./parser.js";

export const IMPORT_TX_OPTIONS = {
  maxWait: 10_000,
  timeout: 30_000,
} as const;

export interface ImportActorInfo {
  readonly userId?: string | null;
  readonly name: string;
  readonly email?: string | null;
}

export interface ImportServiceDeps {
  readonly prismaClient?: PrismaClient;
  readonly redisClient?: Redis | null;
}

export interface CommitSurveyImportInput {
  readonly type: "SURVEY";
  readonly mode: "APPEND" | "REPLACE";
  readonly fileName: string;
  readonly preview: SurveyImportPreview;
  readonly actor: ImportActorInfo;
  readonly ipAddress?: string | null;
  readonly userAgent?: string | null;
}

export interface CommitComplaintImportInput {
  readonly type: "COMPLAINT";
  readonly mode: "APPEND" | "REPLACE";
  readonly fileName: string;
  readonly preview: ComplaintImportPreview;
  readonly actor: ImportActorInfo;
  readonly ipAddress?: string | null;
  readonly userAgent?: string | null;
}

export type CommitImportBatchInput = CommitSurveyImportInput | CommitComplaintImportInput;

export interface CommitImportBatchResult {
  readonly batchId: string;
  readonly batchCode: string;
  readonly type: ImportBatchType;
  readonly mode: ImportBatchMode;
  readonly importedCount: number;
  readonly replacedRecordCount: number;
  readonly replacedBatchCount: number;
  readonly auditLogId: string;
}

export interface RollbackImportBatchInput {
  readonly batchId: string;
  readonly actor: ImportActorInfo;
  readonly reason: string;
  readonly ipAddress?: string | null;
  readonly userAgent?: string | null;
}

export interface RollbackImportBatchResult {
  readonly batchId: string;
  readonly batchCode: string;
  readonly type: ImportBatchType;
  readonly deletedRecordCount: number;
  readonly auditLogId: string;
}

export function generateBatchCode(type: "SURVEY" | "COMPLAINT", now: Date = new Date()): string {
  const prefix = type === "SURVEY" ? "IMP-SRV" : "IMP-KLH";
  const wib = getWibTimestampParts(now);
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${wib.year}${pad(wib.month)}${pad(wib.day)}-${pad(wib.hours)}${pad(wib.minutes)}${pad(wib.seconds)}`;
  const suffix = randomBytes(2).toString("hex").toUpperCase();
  return `${prefix}-${stamp}-${suffix}`;
}

function generateRefSuffix(): string {
  return randomBytes(3).toString("hex").toUpperCase();
}

export type ProjectIdResolver = (code: string | null, name: string) => string | null;

export async function buildProjectResolver(tx: Prisma.TransactionClient): Promise<ProjectIdResolver> {
  const existingProjects = await tx.project.findMany({
    select: { id: true, code: true, name: true },
  });
  const projectByCode = new Map<string, string>();
  const projectByName = new Map<string, string>();
  for (const p of existingProjects) {
    projectByCode.set(p.code.trim().toLowerCase(), p.id);
    projectByName.set(p.name.trim().toLowerCase(), p.id);
  }

  return (code: string | null, name: string): string | null => {
    if (code && code.toUpperCase() === "GENERAL") return null;
    if (code) {
      const hit = projectByCode.get(code.trim().toLowerCase());
      if (hit) return hit;
    }
    return projectByName.get(name.trim().toLowerCase()) ?? null;
  };
}

export function buildImportBatchMetadata(params: {
  readonly preview: SurveyImportPreview | ComplaintImportPreview;
  readonly replacedRecordCount: number;
  readonly replacedBatchCount: number;
}): Prisma.InputJsonValue {
  return {
    format: params.preview.detection.format,
    primarySheet: params.preview.detection.primarySheet,
    autoAdjustments: params.preview.autoAdjustments.map((a) => ({
      code: a.code,
      label: a.label,
      count: a.count,
      severity: a.severity,
      examples: a.examples ? [...a.examples] : [],
    })),
    warningsCount: params.preview.warnings.length,
    replacedRecordCount: params.replacedRecordCount,
    replacedBatchCount: params.replacedBatchCount,
  };
}

export function buildSurveyBulkRows(
  records: readonly ParsedSurveyRecord[],
  batchId: string,
  resolveProjectId: ProjectIdResolver,
): {
  readonly responseRows: Prisma.SurveyResponseCreateManyInput[];
  readonly answerRows: Prisma.SurveyAnswerCreateManyInput[];
} {
  const responseRows: Prisma.SurveyResponseCreateManyInput[] = [];
  const answerRows: Prisma.SurveyAnswerCreateManyInput[] = [];

  records.forEach((rec, idx) => {
    const responseId = randomUUID();
    const refDate = `${rec.periodYear}${String(rec.periodMonth).padStart(2, "0")}`;
    const referenceNo = `SRV-${refDate}-IMP-${String(idx + 1).padStart(4, "0")}-${generateRefSuffix()}`;

    responseRows.push({
      id: responseId,
      referenceNo,
      source: SurveySource.EXCEL_IMPORT,
      category: rec.category,
      language: "id",
      projectId: resolveProjectId(rec.projectCode, rec.projectName),
      projectCodeSnapshot: rec.projectCode,
      projectNameSnapshot: rec.projectName.slice(0, 191),
      accompanyingPersonnelName: rec.accompanyingPersonnelName?.slice(0, 150) ?? null,
      importBatchId: batchId,
      clientName: rec.clientName.slice(0, 150),
      clientInstitution: rec.clientInstitution?.slice(0, 191) ?? null,
      clientSection: rec.clientSection?.slice(0, 150) ?? null,
      clientRole: rec.clientRole?.slice(0, 150) ?? null,
      generalNotes: rec.generalNotes,
      hasLowScore: rec.hasLowScore,
      consentAccepted: true,
      isRead: true,
      submittedAt: rec.submittedAt,
      periodYear: rec.periodYear,
      periodMonth: rec.periodMonth,
      datePrecision: rec.datePrecision,
    });

    for (const ans of rec.answers) {
      answerRows.push({
        id: randomUUID(),
        surveyResponseId: responseId,
        category: ans.category,
        indicatorCode: ans.indicatorCode,
        importanceScore: ans.importanceScore,
        satisfactionScore: ans.satisfactionScore,
        lowScoreReason: ans.lowScoreReason,
      });
    }
  });

  return { responseRows, answerRows };
}

export function buildComplaintBulkRows(
  records: readonly ParsedComplaintRecord[],
  batchId: string,
  resolveProjectId: ProjectIdResolver,
): Prisma.ComplaintCreateManyInput[] {
  return records.map((rec, idx) => {
    const slaDueAt = new Date(rec.submittedAt.getTime() + COMPLAINT_SLA_HOURS * 60 * 60 * 1000);
    const ticketNo = `TKT-${rec.periodYear}-IMP-${String(idx + 1).padStart(4, "0")}-${generateRefSuffix()}`;

    return {
      id: randomUUID(),
      ticketNo,
      source: ComplaintSource.EXCEL_IMPORT,
      language: "id",
      projectId: resolveProjectId(rec.projectCode, rec.projectName),
      projectCodeSnapshot: rec.projectCode,
      projectNameSnapshot: rec.projectName.slice(0, 191),
      importBatchId: batchId,
      reporterName: rec.reporterName.slice(0, 150),
      reporterCompany: rec.reporterCompany?.slice(0, 191) ?? null,
      reporterContact: rec.reporterContact?.slice(0, 100) ?? null,
      complaintType: rec.complaintType,
      urgency: rec.urgency,
      title: rec.title.slice(0, 191),
      description: rec.description,
      status: rec.status,
      slaHours: COMPLAINT_SLA_HOURS,
      slaDueAt,
      inProgressAt: rec.status !== "OPEN" ? rec.submittedAt : null,
      resolvedAt: rec.status === "RESOLVED" ? rec.submittedAt : null,
      picName: rec.picName?.slice(0, 150) ?? null,
      projectManagerName: rec.projectManagerName?.slice(0, 150) ?? null,
      siteManagerName: rec.siteManagerName?.slice(0, 150) ?? null,
      projectAdminName: rec.projectAdminName?.slice(0, 150) ?? null,
      rootCauseAnalysis: rec.rootCauseAnalysis,
      correctiveAction: rec.correctiveAction,
      preventiveAction: rec.preventiveAction,
      consentAccepted: true,
      isRead: true,
      submittedAt: rec.submittedAt,
      periodYear: rec.periodYear,
      periodMonth: rec.periodMonth,
    };
  });
}
