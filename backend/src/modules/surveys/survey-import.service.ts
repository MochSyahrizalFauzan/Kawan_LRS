import type {
  CommitSurveyImportInput,
  ImportBatchMode,
  RollbackImportBatchInput,
  SurveyImportBatchListResponse,
  SurveyImportCommitResponse,
  SurveyImportPreviewResponse,
  SurveyRollbackResponse,
} from "@kawan-lrs/shared";
import { ImportBatchType, type PrismaClient } from "@prisma/client";
import {
  buildSurveyDuplicateKey,
  commitImportBatch,
  generateSurveyTemplateBuffer,
  parseSurveySpreadsheet,
  rollbackImportBatch,
  SpreadsheetParseError,
} from "../../core/excel-report/index.js";
import {
  consumeSurveyImportPreview,
  saveSurveyImportPreview,
} from "./preview-store.js";
import {
  formatWibDateTime,
  SurveysError,
  type SurveysActorContext,
} from "./survey-helpers.js";
import type { SurveysRepository } from "./surveys.repository.js";

/**
 * Import Excel Survei & Rollback 1-Klik Terisolasi (`IMP-SRV-*`).
 */
export class SurveyImportService {
  constructor(
    private readonly repository: SurveysRepository,
    private readonly db: PrismaClient,
  ) {}

  async getImportTemplate(): Promise<{ buffer: Buffer; filename: string }> {
    const buffer = await generateSurveyTemplateBuffer();
    return {
      buffer,
      filename: "Template-Import-Survei-KAWAN-LRS.xlsx",
    };
  }

  async previewSurveyImport(params: {
    readonly buffer: Buffer;
    readonly fileName: string;
    readonly mode: ImportBatchMode;
    readonly userId: string;
  }): Promise<SurveyImportPreviewResponse> {
    if (!params.buffer || params.buffer.length === 0) {
      throw new SurveysError(400, "EMPTY_FILE", "Berkas Excel/CSV tidak boleh kosong.");
    }

    // Pada mode REPLACE, deduplikasi DB hanya membandingkan data survei organik
    // (`source != EXCEL_IMPORT`) agar baris yang mengganti batch Excel lama tidak ter-skip.
    const existingRows = await this.repository.listExistingSurveysForDedup(
      params.mode === "REPLACE",
    );
    const existingKeys = new Set<string>();
    for (const row of existingRows) {
      existingKeys.add(
        buildSurveyDuplicateKey({
          clientName: row.clientName,
          projectName: row.projectNameSnapshot,
          category: row.category,
          submittedAt: row.submittedAt,
        }),
      );
    }

    let preview;
    try {
      preview = await parseSurveySpreadsheet(params.buffer, {
        fileName: params.fileName,
        existingDuplicateKeys: existingKeys,
      });
    } catch (error) {
      if (error instanceof SpreadsheetParseError) {
        throw new SurveysError(error.statusCode, error.code, error.message);
      }
      throw error;
    }

    const { token, expiresInSeconds } = await saveSurveyImportPreview({
      userId: params.userId,
      fileName: params.fileName,
      mode: params.mode,
      preview,
    });

    return {
      previewToken: token,
      expiresInSeconds,
      fileName: params.fileName,
      mode: params.mode,
      detectedFormat: preview.detection.format,
      primarySheet: preview.detection.primarySheet,
      totalSourceRows: preview.totalSourceRows,
      validCount: preview.validRecords.length,
      duplicateCount: preview.skippedDuplicates.length,
      warningCount: preview.warnings.length,
      errorCount: preview.errors.length,
      splitRowCount: preview.splitRowCount,
      breakdown: preview.breakdown,
      autoAdjustments: preview.autoAdjustments,
      warnings: preview.warnings.slice(0, 30),
      errors: preview.errors.slice(0, 30),
      sampleRows: preview.validRecords.slice(0, 20).map((rec) => ({
        sourceRow: rec.sourceRow,
        category: rec.category,
        projectName: rec.projectName,
        clientName: rec.clientName,
        answerCount: rec.answers.length,
        hasLowScore: rec.hasLowScore,
        periodLabel: `${rec.periodYear}-${String(rec.periodMonth).padStart(2, "0")}`,
      })),
    };
  }

  async commitSurveyImport(
    input: CommitSurveyImportInput,
    actor: SurveysActorContext,
  ): Promise<SurveyImportCommitResponse> {
    if (!actor.userId) {
      throw new SurveysError(401, "UNAUTHORIZED", "Sesi admin tidak valid.");
    }

    const stored = await consumeSurveyImportPreview(input.previewToken, actor.userId);
    if (!stored) {
      throw new SurveysError(
        400,
        "PREVIEW_TOKEN_EXPIRED",
        "Token pratinjau impor tidak ditemukan, sudah digunakan, atau telah kedaluwarsa (15 menit). Silakan unggah ulang berkas.",
      );
    }

    if (stored.preview.validRecords.length === 0) {
      throw new SurveysError(
        400,
        "NO_VALID_IMPORT_ROWS",
        "Tidak ada baris survei valid yang dapat di-commit dari pratinjau ini.",
      );
    }

    const result = await commitImportBatch(
      {
        type: "SURVEY",
        mode: input.mode,
        fileName: stored.fileName,
        preview: stored.preview,
        actor: {
          userId: actor.userId,
          name: actor.fullName,
          email: actor.email,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      { prismaClient: this.db },
    );

    return {
      batchId: result.batchId,
      batchCode: result.batchCode,
      mode: result.mode,
      importedCount: result.importedCount,
      replacedRecordCount: result.replacedRecordCount,
      replacedBatchCount: result.replacedBatchCount,
    };
  }

  async listImportBatches(): Promise<SurveyImportBatchListResponse> {
    const rows = await this.repository.listSurveyImportBatches();
    return {
      items: rows.map((b) => ({
        id: b.id,
        batchCode: b.batchCode,
        mode: b.mode,
        status: b.status,
        fileName: b.fileName,
        totalRows: b.totalSourceRows,
        importedCount: b.importedCount,
        duplicateSkipped: b.skippedDuplicateCount,
        errorCount: b.errorCount,
        createdByName: b.createdBy?.fullName ?? null,
        createdAtWib: formatWibDateTime(b.createdAt),
        rolledBackAtWib: b.rolledBackAt ? formatWibDateTime(b.rolledBackAt) : null,
        rollbackReason: b.rollbackReason,
      })),
    };
  }

  async rollbackSurveyBatch(
    batchId: string,
    input: RollbackImportBatchInput,
    actor: SurveysActorContext,
  ): Promise<SurveyRollbackResponse> {
    const batch = await this.repository.findImportBatchById(batchId);
    if (!batch) {
      throw new SurveysError(404, "IMPORT_BATCH_NOT_FOUND", "Batch impor survei tidak ditemukan.");
    }
    if (batch.type !== ImportBatchType.SURVEY) {
      throw new SurveysError(
        400,
        "WRONG_IMPORT_BATCH_TYPE",
        "Endpoint ini hanya melayani rollback batch impor Survei (IMP-SRV-*).",
      );
    }
    if (batch.status === "ROLLED_BACK") {
      throw new SurveysError(
        409,
        "IMPORT_BATCH_ALREADY_ROLLED_BACK",
        `Batch "${batch.batchCode}" sudah pernah di-rollback sebelumnya.`,
      );
    }

    const result = await rollbackImportBatch(
      {
        batchId: batch.id,
        reason: input.reason.trim(),
        actor: {
          userId: actor.userId,
          name: actor.fullName,
          email: actor.email,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      { prismaClient: this.db },
    );

    return {
      batchId: result.batchId,
      batchCode: result.batchCode,
      deletedRecordCount: result.deletedRecordCount,
    };
  }
}
