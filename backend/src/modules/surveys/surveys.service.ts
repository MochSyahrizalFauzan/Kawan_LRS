import {
  LOW_SATISFACTION_THRESHOLD,
  type CommitSurveyImportInput,
  type ImportBatchMode,
  type ListSurveysQuery,
  type ProjectProgressResponse,
  type RollbackImportBatchInput,
  type SurveyDetailResponse,
  type SurveyImportBatchListResponse,
  type SurveyImportCommitResponse,
  type SurveyImportPreviewResponse,
  type SurveyListItem,
  type SurveyListResponse,
  type SurveyRollbackResponse,
  type UpdateSurveyMetadataInput,
} from "@kawan-lrs/shared";
import { ImportBatchType, type Prisma, type PrismaClient } from "@prisma/client";
import { getWibTimestampParts, writeAuditLog } from "../../core/auth-security/index.js";
import { calculateCsiMatrix, invalidateCsiCache } from "../../core/csi-engine/index.js";
import {
  buildSurveyDuplicateKey,
  commitImportBatch,
  generateSurveyTemplateBuffer,
  parseSurveySpreadsheet,
  rollbackImportBatch,
  SpreadsheetParseError,
} from "../../core/excel-report/index.js";
import { prisma as defaultPrisma } from "../../core/prisma.js";
import { MasterDataService } from "../master-data/master-data.service.js";
import {
  consumeSurveyImportPreview,
  saveSurveyImportPreview,
} from "./preview-store.js";
import { SurveysRepository } from "./surveys.repository.js";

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

function formatWibDateTime(date: Date): string {
  const p = getWibTimestampParts(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hours)}:${pad(p.minutes)} WIB`;
}

function toDetailDto(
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

function surveyMetadataSnapshot(row: SurveyDetailResponse): Prisma.InputJsonObject {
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

/**
 * MOD-03 Service — Data Survei Kepuasan, Edit Metadata (Audit Trail), Audit Hard-Lock Delete,
 * Progres Proyek, serta Import Excel & Rollback 1-Klik Terisolasi (`IMP-SRV-*`).
 */
export class SurveysService {
  constructor(
    private readonly repository: SurveysRepository = new SurveysRepository(),
    private readonly masterDataService: MasterDataService = new MasterDataService(),
    private readonly db: PrismaClient = defaultPrisma,
  ) {}

  getModuleMetadata(): { moduleCode: string; status: "active" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "active",
    };
  }

  async listSurveys(query: ListSurveysQuery): Promise<SurveyListResponse> {
    const { total, lowScoreTotal, items } = await this.repository.listSurveys(query);

    const mapped: SurveyListItem[] = items.map((row) => {
      const answerCount = row.answers.length;
      const sumI = row.answers.reduce((acc, a) => acc + a.importanceScore, 0);
      const sumS = row.answers.reduce((acc, a) => acc + a.satisfactionScore, 0);
      const lowScoreItems = row.answers
        .filter((a) => a.satisfactionScore < LOW_SATISFACTION_THRESHOLD)
        .map((a) => ({
          indicatorCode: a.indicatorCode,
          satisfactionScore: a.satisfactionScore,
          lowScoreReason: a.lowScoreReason,
        }));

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
        clientName: row.clientName,
        clientInstitution: row.clientInstitution,
        clientRole: row.clientRole,
        hasLowScore: row.hasLowScore,
        lowScoreCount: lowScoreItems.length,
        lowScoreItems,
        avgImportance: answerCount > 0 ? Number((sumI / answerCount).toFixed(2)) : 0,
        avgSatisfaction: answerCount > 0 ? Number((sumS / answerCount).toFixed(2)) : 0,
        answerCount,
        periodYear: row.periodYear,
        periodMonth: row.periodMonth,
        submittedAt: getWibTimestampParts(row.submittedAt).isoWib,
        submittedAtWib: formatWibDateTime(row.submittedAt),
        importBatchCode: row.importBatch?.batchCode ?? null,
      };
    });

    return {
      items: mapped,
      total,
      lowScoreTotal,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  }

  async getSurveyDetail(id: string): Promise<SurveyDetailResponse> {
    const row = await this.repository.findSurveyById(id);
    if (!row) {
      throw new SurveysError(404, "SURVEY_NOT_FOUND", "Data responden survei tidak ditemukan.");
    }
    return toDetailDto(row);
  }

  async getProjectProgress(): Promise<ProjectProgressResponse> {
    const rawProjects = await this.repository.listActiveProjectProgressRaw();

    let totalTargetRespondents = 0;
    let totalActualRespondents = 0;

    const items = rawProjects.map((proj) => {
      const respondentCount = proj.surveyResponses.length;
      const lowScoreResponseCount = proj.surveyResponses.filter((r) => r.hasLowScore).length;
      const target = Math.max(1, proj.targetRespondentCount);
      const progressPct = Math.min(100, Number(((respondentCount / target) * 100).toFixed(1)));

      totalTargetRespondents += proj.targetRespondentCount;
      totalActualRespondents += respondentCount;

      let csiTotal: number | null = null;
      if (respondentCount > 0) {
        const matrix = calculateCsiMatrix(
          proj.surveyResponses.map((r) => ({ answers: r.answers })),
        );
        csiTotal = matrix.hasData ? Number(matrix.csiTotal.toFixed(2)) : null;
      }

      return {
        projectId: proj.id,
        code: proj.code,
        name: proj.name,
        clientName: proj.clientName,
        status: proj.status,
        targetRespondentCount: proj.targetRespondentCount,
        respondentCount,
        progressPct,
        lowScoreResponseCount,
        csiTotal,
      };
    });

    return {
      items,
      totalProjects: items.length,
      totalTargetRespondents,
      totalActualRespondents,
    };
  }

  async updateSurveyMetadata(
    id: string,
    input: UpdateSurveyMetadataInput,
    actor: SurveysActorContext,
  ): Promise<SurveyDetailResponse> {
    const existingRow = await this.repository.findSurveyById(id);
    if (!existingRow) {
      throw new SurveysError(404, "SURVEY_NOT_FOUND", "Data responden survei tidak ditemukan.");
    }
    const beforeDto = toDetailDto(existingRow);

    let nextProjectId = input.projectId;
    let nextProjectCode: string | null | undefined = undefined;
    let nextProjectName: string | undefined = input.projectNameSnapshot?.trim();

    if (input.projectId !== undefined) {
      if (input.projectId === null) {
        nextProjectId = null;
        nextProjectCode = null;
        if (!nextProjectName) {
          nextProjectName = "Umum / General";
        }
      } else {
        const proj = await this.masterDataService.getProjectById(input.projectId);
        if (!proj) {
          throw new SurveysError(404, "PROJECT_NOT_FOUND", "Master proyek yang dipilih tidak ditemukan.");
        }
        nextProjectId = proj.id;
        nextProjectCode = proj.code;
        nextProjectName = proj.name;
      }
    }

    const updated = await this.repository.updateSurveyMetadata(id, {
      ...(input.clientName !== undefined ? { clientName: input.clientName.trim() } : {}),
      ...(input.clientInstitution !== undefined ? { clientInstitution: input.clientInstitution } : {}),
      ...(input.clientSection !== undefined ? { clientSection: input.clientSection } : {}),
      ...(input.clientRole !== undefined ? { clientRole: input.clientRole } : {}),
      ...(input.clientPhone !== undefined ? { clientPhone: input.clientPhone } : {}),
      ...(input.clientEmail !== undefined ? { clientEmail: input.clientEmail } : {}),
      ...(nextProjectId !== undefined ? { projectId: nextProjectId } : {}),
      ...(nextProjectCode !== undefined ? { projectCodeSnapshot: nextProjectCode } : {}),
      ...(nextProjectName !== undefined ? { projectNameSnapshot: nextProjectName } : {}),
      ...(input.accompanyingPersonnelName !== undefined
        ? { accompanyingPersonnelName: input.accompanyingPersonnelName }
        : {}),
      ...(input.generalNotes !== undefined ? { generalNotes: input.generalNotes } : {}),
    });

    const afterDto = toDetailDto(updated);

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "SURVEY",
        action: "SURVEY_METADATA_UPDATE",
        targetType: "SurveyResponse",
        targetId: afterDto.id,
        targetRef: afterDto.referenceNo,
        beforePayload: surveyMetadataSnapshot(beforeDto),
        afterPayload: surveyMetadataSnapshot(afterDto),
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    await invalidateCsiCache().catch(() => undefined);

    return afterDto;
  }

  // ===========================================================================
  // IMPORT EXCEL SURVEI & ROLLBACK 1-KLIK TERISOLASI
  // ===========================================================================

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

  /**
   * Helper lintas modul (read-only) untuk Lonceng Notifikasi Dashboard (`MOD-07`).
   */
  async listUnreadSurveyNotifications(limit: number = 15) {
    const { unreadCount, rows } = await this.repository.listUnreadForBell(limit);
    return {
      unreadCount,
      items: rows.map((row) => ({
        id: row.id,
        referenceNo: row.referenceNo,
        category: row.category,
        clientName: row.clientName,
        projectName: row.projectNameSnapshot,
        hasLowScore: row.hasLowScore,
        submittedAt: row.submittedAt,
        submittedAtWib: formatWibDateTime(row.submittedAt),
      })),
    };
  }

  /**
   * Helper lintas modul untuk menandai notifikasi survei sudah dibaca (`MOD-07`).
   */
  async markSurveysAsRead(surveyId?: string): Promise<number> {
    return this.repository.markAsRead(surveyId);
  }
}
