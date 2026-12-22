import { ImportBatchStatus, ImportBatchType, type PrismaClient } from "@prisma/client";
import { writeAuditLog } from "../auth-security/index.js";
import { invalidateCsiCache } from "../csi-engine/index.js";
import { prisma as defaultPrisma } from "../prisma.js";
import {
  IMPORT_TX_OPTIONS,
  type ImportServiceDeps,
  type RollbackImportBatchInput,
  type RollbackImportBatchResult,
} from "./import-helpers.js";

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

    const deleted =
      batch.type === ImportBatchType.SURVEY
        ? await tx.surveyResponse.deleteMany({ where: { importBatchId: batch.id } })
        : await tx.complaint.deleteMany({ where: { importBatchId: batch.id } });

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
          deletedRecordCount: deleted.count,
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
      deletedRecordCount: deleted.count,
      auditLogId: audit.id,
    };
  }, IMPORT_TX_OPTIONS);

  if (txResult.type === ImportBatchType.SURVEY) {
    await invalidateCsiCache({ redisClient: deps.redisClient });
  }

  return txResult;
}
