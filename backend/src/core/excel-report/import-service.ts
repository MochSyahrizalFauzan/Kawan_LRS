import { randomBytes, randomUUID } from "node:crypto";
import { COMPLAINT_SLA_HOURS } from "@kawan-lrs/shared";
import {
  ComplaintSource,
  ImportBatchMode,
  ImportBatchStatus,
  ImportBatchType,
  SurveySource,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
import type { Redis } from "ioredis";
import { getWibTimestampParts, writeAuditLog } from "../auth-security/index.js";
import { invalidateCsiCache } from "../csi-engine/index.js";
import { prisma as defaultPrisma } from "../prisma.js";
import type { ComplaintImportPreview, SurveyImportPreview } from "./parser.js";

const IMPORT_TX_OPTIONS = {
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

function generateBatchCode(type: "SURVEY" | "COMPLAINT", now: Date = new Date()): string {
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

/**
 * Commit batch impor Survei (`IMP-SRV-*`) atau Keluhan (`IMP-KLH-*`) secara terisolasi 100%
 * menggunakan bulk `createMany` di dalam `prisma.$transaction` (maxWait 10s, timeout 30s).
 *
 * Perlindungan Audit Hard-Lock & Data Organik pada mode `REPLACE`:
 * - Mode `REPLACE` HANYA mengganti data hasil impor Excel sebelumnya (`source = EXCEL_IMPORT` & `importBatchId IS NOT NULL`)
 *   dan menandai `import_batches` lama sebagai `ROLLED_BACK` (`Replaced by <batchCode>`).
 * - Data survei organik publik & keluhan organik/manual TIDAK PERNAH dihapus oleh mode `REPLACE`.
 */
export async function commitImportBatch(
  input: CommitImportBatchInput,
  deps: ImportServiceDeps = {},
): Promise<CommitImportBatchResult> {
  const client = deps.prismaClient ?? defaultPrisma;
  const now = new Date();
  const batchCode = generateBatchCode(input.type, now);
  const modeEnum = input.mode === "REPLACE" ? ImportBatchMode.REPLACE : ImportBatchMode.APPEND;
  const typeEnum = input.type === "SURVEY" ? ImportBatchType.SURVEY : ImportBatchType.COMPLAINT;

  if (input.preview.validRecords.length === 0) {
    throw new Error("Tidak ada baris valid untuk di-commit.");
  }

  const txResult = await client.$transaction(async (tx) => {
    // Bangun peta proyek eksisting untuk menautkan `projectId` (tetap nullable bila tidak cocok / GENERAL)
    const existingProjects = await tx.project.findMany({
      select: { id: true, code: true, name: true },
    });
    const projectByCode = new Map<string, string>();
    const projectByName = new Map<string, string>();
    for (const p of existingProjects) {
      projectByCode.set(p.code.trim().toLowerCase(), p.id);
      projectByName.set(p.name.trim().toLowerCase(), p.id);
    }

    const resolveProjectId = (code: string | null, name: string): string | null => {
      if (code && code.toUpperCase() === "GENERAL") return null;
      if (code) {
        const hit = projectByCode.get(code.trim().toLowerCase());
        if (hit) return hit;
      }
      return projectByName.get(name.trim().toLowerCase()) ?? null;
    };

    let replacedRecordCount = 0;
    let replacedBatchCount = 0;

    if (input.mode === "REPLACE") {
      if (input.type === "SURVEY") {
        const deleted = await tx.surveyResponse.deleteMany({
          where: {
            source: SurveySource.EXCEL_IMPORT,
            importBatchId: { not: null },
          },
        });
        replacedRecordCount = deleted.count;
      } else {
        const deleted = await tx.complaint.deleteMany({
          where: {
            source: ComplaintSource.EXCEL_IMPORT,
            importBatchId: { not: null },
          },
        });
        replacedRecordCount = deleted.count;
      }

      const marked = await tx.importBatch.updateMany({
        where: {
          type: typeEnum,
          status: ImportBatchStatus.COMMITTED,
        },
        data: {
          status: ImportBatchStatus.ROLLED_BACK,
          rolledBackById: input.actor.userId ?? null,
          rolledBackAt: now,
          rollbackReason: `Replaced by ${batchCode}`,
        },
      });
      replacedBatchCount = marked.count;
    }

    const metadata: Prisma.InputJsonValue = {
      format: input.preview.detection.format,
      primarySheet: input.preview.detection.primarySheet,
      autoAdjustments: input.preview.autoAdjustments.map((a) => ({
        code: a.code,
        label: a.label,
        count: a.count,
        severity: a.severity,
        examples: a.examples ? [...a.examples] : [],
      })),
      warningsCount: input.preview.warnings.length,
      replacedRecordCount,
      replacedBatchCount,
    };

    const batch = await tx.importBatch.create({
      data: {
        batchCode,
        type: typeEnum,
        mode: modeEnum,
        status: ImportBatchStatus.COMMITTED,
        fileName: input.fileName.slice(0, 191),
        detectedFormat: input.preview.detection.format,
        totalSourceRows: input.preview.totalSourceRows,
        importedCount: input.preview.validRecords.length,
        skippedDuplicateCount: input.preview.skippedDuplicates.length,
        errorCount: input.preview.errors.length,
        metadata,
        createdById: input.actor.userId ?? null,
      },
    });

    if (input.type === "SURVEY") {
      const responseRows: Prisma.SurveyResponseCreateManyInput[] = [];
      const answerRows: Prisma.SurveyAnswerCreateManyInput[] = [];

      input.preview.validRecords.forEach((rec, idx) => {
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
          importBatchId: batch.id,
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

      await tx.surveyResponse.createMany({ data: responseRows });
      if (answerRows.length > 0) {
        await tx.surveyAnswer.createMany({ data: answerRows });
      }
    } else {
      const complaintRows: Prisma.ComplaintCreateManyInput[] = input.preview.validRecords.map((rec, idx) => {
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
          importBatchId: batch.id,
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

      await tx.complaint.createMany({ data: complaintRows });
    }

    const audit = await writeAuditLog(
      {
        actorUserId: input.actor.userId ?? null,
        actorName: input.actor.name,
        actorEmail: input.actor.email ?? null,
        module: input.type === "SURVEY" ? "SURVEY" : "COMPLAINT",
        action: `IMPORT_${input.type}_${input.mode}`,
        targetType: "ImportBatch",
        targetId: batch.id,
        targetRef: batch.batchCode,
        reason: `Impor ${input.preview.validRecords.length} baris dari "${input.fileName}" (${input.mode}).`,
        afterPayload: {
          batchCode: batch.batchCode,
          type: batch.type,
          mode: batch.mode,
          importedCount: batch.importedCount,
          skippedDuplicateCount: batch.skippedDuplicateCount,
          replacedRecordCount,
          replacedBatchCount,
        },
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
      tx as unknown as PrismaClient,
    );

    return {
      batchId: batch.id,
      batchCode: batch.batchCode,
      type: batch.type,
      mode: batch.mode,
      importedCount: batch.importedCount,
      replacedRecordCount,
      replacedBatchCount,
      auditLogId: audit.id,
    };
  }, IMPORT_TX_OPTIONS);

  if (input.type === "SURVEY") {
    await invalidateCsiCache({ redisClient: deps.redisClient });
  }

  return txResult;
}

/**
 * Rollback 1-klik terisolasi per batch:
 * - Batch `SURVEY` (`IMP-SRV-*`) HANYA menghapus `survey_responses` (& `survey_answers`) milik `batchId` tersebut
 *   dan menginvalidasi cache `CORE-02`, tanpa pernah menyentuh `complaints`.
 * - Batch `COMPLAINT` (`IMP-KLH-*`) HANYA menghapus `complaints` milik `batchId` tersebut,
 *   tanpa pernah menyentuh `survey_responses`.
 */
export async function rollbackImportBatch(
  input: RollbackImportBatchInput,
  deps: ImportServiceDeps = {},
): Promise<RollbackImportBatchResult> {
  const client = deps.prismaClient ?? defaultPrisma;
  const now = new Date();

  const txResult = await client.$transaction(async (tx) => {
    const batch = await tx.importBatch.findUnique({
      where: { id: input.batchId },
    });

    if (!batch) {
      throw new Error(`Batch impor "${input.batchId}" tidak ditemukan.`);
    }
    if (batch.status === ImportBatchStatus.ROLLED_BACK) {
      throw new Error(`Batch impor "${batch.batchCode}" sudah pernah di-rollback sebelumnya.`);
    }

    let deletedRecordCount: number;
    if (batch.type === ImportBatchType.SURVEY) {
      const deleted = await tx.surveyResponse.deleteMany({
        where: { importBatchId: batch.id },
      });
      deletedRecordCount = deleted.count;
    } else {
      const deleted = await tx.complaint.deleteMany({
        where: { importBatchId: batch.id },
      });
      deletedRecordCount = deleted.count;
    }

    await tx.importBatch.update({
      where: { id: batch.id },
      data: {
        status: ImportBatchStatus.ROLLED_BACK,
        rolledBackById: input.actor.userId ?? null,
        rolledBackAt: now,
        rollbackReason: input.reason.trim() || "Rollback manual oleh admin",
      },
    });

    const audit = await writeAuditLog(
      {
        actorUserId: input.actor.userId ?? null,
        actorName: input.actor.name,
        actorEmail: input.actor.email ?? null,
        module: batch.type === ImportBatchType.SURVEY ? "SURVEY" : "COMPLAINT",
        action: `ROLLBACK_IMPORT_${batch.type}`,
        targetType: "ImportBatch",
        targetId: batch.id,
        targetRef: batch.batchCode,
        reason: input.reason.trim() || "Rollback batch impor terisolasi",
        beforePayload: {
          batchCode: batch.batchCode,
          status: batch.status,
          importedCount: batch.importedCount,
        },
        afterPayload: {
          batchCode: batch.batchCode,
          status: ImportBatchStatus.ROLLED_BACK,
          deletedRecordCount,
        },
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
      tx as unknown as PrismaClient,
    );

    return {
      batchId: batch.id,
      batchCode: batch.batchCode,
      type: batch.type,
      deletedRecordCount,
      auditLogId: audit.id,
    };
  }, IMPORT_TX_OPTIONS);

  if (txResult.type === ImportBatchType.SURVEY) {
    await invalidateCsiCache({ redisClient: deps.redisClient });
  }

  return txResult;
}
