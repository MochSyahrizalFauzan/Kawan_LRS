import type {
  CommitComplaintImportInput,
  ComplaintExportQuery,
  ComplaintImportBatchListResponse,
  ComplaintImportCommitResponse,
  ComplaintImportPreviewResponse,
  ComplaintRollbackResponse,
  ImportBatchMode,
  RollbackComplaintBatchInput,
} from "@kawan-lrs/shared";
import { ImportBatchType, type PrismaClient } from "@prisma/client";
import { getWibTimestampParts, writeAuditLog } from "../../core/auth-security/index.js";
import {
  buildComplaintDuplicateKey,
  commitImportBatch,
  consumeComplaintImportPreview,
  exportComplaintsToCsv,
  exportComplaintsToXlsx,
  generateComplaintTemplateBuffer,
  parseComplaintSpreadsheet,
  rollbackImportBatch,
  saveComplaintImportPreview,
  SpreadsheetParseError,
} from "../../core/excel-report/index.js";
import type { ComplaintsRepository } from "./complaints.repository.js";
import {
  ComplaintsError,
  formatWibDateTime,
  type ComplaintsActorContext,
} from "./complaint-sla.js";

export class ComplaintImportExportService {
  constructor(
    private readonly repository: ComplaintsRepository,
    private readonly db: PrismaClient,
  ) {}

  async getImportTemplate(): Promise<{ buffer: Buffer; filename: string }> {
    const buffer = await generateComplaintTemplateBuffer();
    return {
      buffer,
      filename: "Template-Import-Keluhan-KAWAN-LRS.xlsx",
    };
  }

  async previewComplaintImport(params: {
    readonly buffer: Buffer;
    readonly fileName: string;
    readonly mode: ImportBatchMode;
    readonly userId: string;
  }): Promise<ComplaintImportPreviewResponse> {
    if (!params.buffer || params.buffer.length === 0) {
      throw new ComplaintsError(400, "EMPTY_FILE", "Berkas Excel/CSV tidak boleh kosong.");
    }

    // Pada mode REPLACE, deduplikasi DB hanya membandingkan keluhan organik/manual
    // (`source != EXCEL_IMPORT`) agar baris yang mengganti batch Excel lama tidak ter-skip.
    const existingRows = await this.repository.listExistingComplaintsForDedup(
      params.mode === "REPLACE",
    );
    const existingDuplicateKeys = new Set<string>();
    for (const row of existingRows) {
      existingDuplicateKeys.add(
        buildComplaintDuplicateKey({
          projectName: row.projectNameSnapshot,
          description: row.description,
          periodYear: row.periodYear,
        }),
      );
    }

    let preview;
    try {
      preview = await parseComplaintSpreadsheet(params.buffer, {
        fileName: params.fileName,
        existingDuplicateKeys,
      });
    } catch (error) {
      if (error instanceof SpreadsheetParseError) {
        throw new ComplaintsError(error.statusCode, error.code, error.message);
      }
      throw error;
    }

    const { token, expiresInSeconds } = await saveComplaintImportPreview({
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
      breakdown: preview.breakdown,
      autoAdjustments: preview.autoAdjustments,
      warnings: preview.warnings.slice(0, 30),
      errors: preview.errors.slice(0, 30),
      sampleRows: preview.validRecords.slice(0, 20).map((rec) => ({
        sourceRow: rec.sourceRow,
        projectName: rec.projectName,
        complaintType: rec.complaintType,
        status: rec.status,
        urgency: rec.urgency,
        descriptionPreview: rec.description.slice(0, 120),
        periodLabel: `${rec.periodYear}-${String(rec.periodMonth).padStart(2, "0")}`,
      })),
    };
  }

  async commitComplaintImport(
    input: CommitComplaintImportInput,
    actor: ComplaintsActorContext,
  ): Promise<ComplaintImportCommitResponse> {
    if (!actor.userId) {
      throw new ComplaintsError(401, "UNAUTHORIZED", "Sesi admin tidak valid.");
    }

    const stored = await consumeComplaintImportPreview(input.previewToken, actor.userId);
    if (!stored) {
      throw new ComplaintsError(
        400,
        "PREVIEW_TOKEN_EXPIRED",
        "Token pratinjau impor keluhan tidak ditemukan, sudah digunakan, atau kedaluwarsa (15 menit). Silakan unggah ulang berkas.",
      );
    }

    if (stored.preview.validRecords.length === 0) {
      throw new ComplaintsError(
        400,
        "NO_VALID_IMPORT_ROWS",
        "Tidak ada baris keluhan valid yang dapat di-commit dari pratinjau ini.",
      );
    }

    const result = await commitImportBatch(
      {
        type: "COMPLAINT",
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

  async listImportBatches(): Promise<ComplaintImportBatchListResponse> {
    const rows = await this.repository.listComplaintImportBatches();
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

  async rollbackComplaintBatch(
    batchId: string,
    input: RollbackComplaintBatchInput,
    actor: ComplaintsActorContext,
  ): Promise<ComplaintRollbackResponse> {
    const batch = await this.repository.findImportBatchById(batchId);
    if (!batch) {
      throw new ComplaintsError(404, "IMPORT_BATCH_NOT_FOUND", "Batch impor keluhan tidak ditemukan.");
    }
    if (batch.type !== ImportBatchType.COMPLAINT) {
      throw new ComplaintsError(
        400,
        "WRONG_IMPORT_BATCH_TYPE",
        "Endpoint ini hanya melayani rollback batch impor Keluhan (IMP-KLH-*).",
      );
    }
    if (batch.status === "ROLLED_BACK") {
      throw new ComplaintsError(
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
      rolledBackAtWib: formatWibDateTime(new Date()),
    };
  }

  async exportComplaints(
    query: ComplaintExportQuery,
    actor: ComplaintsActorContext,
  ): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
    const rows = await this.repository.listComplaintsForExport(query, new Date());
    if (rows.length === 0) {
      throw new ComplaintsError(
        404,
        "EMPTY_EXPORT_DATA",
        "Tidak ada data keluhan pada filter proyek/periode aktif. Unduhan dibatalkan untuk mencegah berkas kosong.",
      );
    }

    const exportRows = rows.map((row) => ({
      ticketNo: row.ticketNo,
      submittedAt: row.submittedAt,
      projectCodeSnapshot: row.projectCodeSnapshot,
      projectNameSnapshot: row.projectNameSnapshot,
      reporterName: row.reporterName,
      reporterCompany: row.reporterCompany,
      reporterContact: row.reporterContact,
      complaintType: row.complaintType,
      urgency: row.urgency,
      description: row.description,
      status: row.status,
      slaDueAt: row.slaDueAt,
      picName: row.picName,
      projectManagerName: row.projectManagerName,
      siteManagerName: row.siteManagerName,
      projectAdminName: row.projectAdminName,
      rootCauseAnalysis: row.rootCauseAnalysis,
      correctiveAction: row.correctiveAction,
      preventiveAction: row.preventiveAction,
    }));

    const stamp = getWibTimestampParts(new Date());
    const pad = (n: number) => String(n).padStart(2, "0");
    const dateTag = `${stamp.year}${pad(stamp.month)}${pad(stamp.day)}`;

    let buffer: Buffer;
    let contentType: string;
    let filename: string;

    if (query.format === "csv") {
      const csv = exportComplaintsToCsv(exportRows);
      buffer = Buffer.from(csv, "utf8");
      contentType = "text/csv; charset=utf-8";
      filename = `Rekap-Keluhan-KAWAN-LRS-${dateTag}.csv`;
    } else {
      buffer = await exportComplaintsToXlsx(exportRows);
      contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      filename = `Rekap-Keluhan-KAWAN-LRS-${dateTag}.xlsx`;
    }

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "COMPLAINT",
        action: `EXPORT_COMPLAINTS_${query.format.toUpperCase()}`,
        targetType: "ComplaintReport",
        targetRef: filename,
        reason: `Ekspor ${rows.length} tiket keluhan (${query.format.toUpperCase()}).`,
        afterPayload: {
          format: query.format,
          rowCount: rows.length,
          projectId: query.projectId ?? null,
          status: query.status ?? null,
          complaintType: query.complaintType ?? null,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return { buffer, contentType, filename };
  }
}
