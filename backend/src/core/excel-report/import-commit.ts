import {
  ComplaintSource,
  ImportBatchMode,
  ImportBatchStatus,
  ImportBatchType,
  SurveySource,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
import { writeAuditLog } from "../auth-security/index.js";
import { invalidateCsiCache } from "../csi-engine/index.js";
import { prisma as defaultPrisma } from "../prisma.js";
import {
  buildComplaintBulkRows,
  buildImportBatchMetadata,
  buildProjectResolver,
  buildSurveyBulkRows,
  generateBatchCode,
  IMPORT_TX_OPTIONS,
  type CommitImportBatchInput,
  type CommitImportBatchResult,
  type ImportServiceDeps,
} from "./import-helpers.js";

async function replacePreviousExcelBatches(
  tx: Prisma.TransactionClient,
  params: {
    readonly type: "SURVEY" | "COMPLAINT";
    readonly typeEnum: ImportBatchType;
    readonly batchCode: string;
    readonly actorUserId: string | null;
    readonly now: Date;
  },
): Promise<{ readonly replacedRecordCount: number; readonly replacedBatchCount: number }> {
  const deleted =
    params.type === "SURVEY"
      ? await tx.surveyResponse.deleteMany({
          where: { source: SurveySource.EXCEL_IMPORT, importBatchId: { not: null } },
        })
      : await tx.complaint.deleteMany({
          where: { source: ComplaintSource.EXCEL_IMPORT, importBatchId: { not: null } },
        });

  const marked = await tx.importBatch.updateMany({
    where: { type: params.typeEnum, status: ImportBatchStatus.COMMITTED },
    data: {
      status: ImportBatchStatus.ROLLED_BACK,
      rolledBackById: params.actorUserId,
      rolledBackAt: params.now,
      rollbackReason: `Replaced by ${params.batchCode}`,
    },
  });

  return { replacedRecordCount: deleted.count, replacedBatchCount: marked.count };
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
    const resolveProjectId = await buildProjectResolver(tx);

    let replacedRecordCount = 0;
    let replacedBatchCount = 0;
    if (input.mode === "REPLACE") {
      const replaced = await replacePreviousExcelBatches(tx, {
        type: input.type,
        typeEnum,
        batchCode,
        actorUserId: input.actor.userId ?? null,
        now,
      });
      replacedRecordCount = replaced.replacedRecordCount;
      replacedBatchCount = replaced.replacedBatchCount;
    }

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
        metadata: buildImportBatchMetadata({
          preview: input.preview,
          replacedRecordCount,
          replacedBatchCount,
        }),
        createdById: input.actor.userId ?? null,
      },
    });

    if (input.type === "SURVEY") {
      const { responseRows, answerRows } = buildSurveyBulkRows(
        input.preview.validRecords,
        batch.id,
        resolveProjectId,
      );
      await tx.surveyResponse.createMany({ data: responseRows });
      if (answerRows.length > 0) {
        await tx.surveyAnswer.createMany({ data: answerRows });
      }
    } else {
      const complaintRows = buildComplaintBulkRows(
        input.preview.validRecords,
        batch.id,
        resolveProjectId,
      );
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
