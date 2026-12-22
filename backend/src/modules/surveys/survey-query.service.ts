import {
  LOW_SATISFACTION_THRESHOLD,
  type ListSurveysQuery,
  type ProjectProgressResponse,
  type SurveyDetailResponse,
  type SurveyListItem,
  type SurveyListResponse,
  type UpdateSurveyMetadataInput,
} from "@kawan-lrs/shared";
import type { PrismaClient } from "@prisma/client";
import { getWibTimestampParts, writeAuditLog } from "../../core/auth-security/index.js";
import { calculateCsiMatrix, invalidateCsiCache } from "../../core/csi-engine/index.js";
import type { MasterDataService } from "../master-data/master-data.service.js";
import {
  formatWibDateTime,
  surveyMetadataSnapshot,
  SurveysError,
  toDetailDto,
  type SurveysActorContext,
} from "./survey-helpers.js";
import type { SurveysRepository } from "./surveys.repository.js";

export class SurveyQueryService {
  constructor(
    private readonly repository: SurveysRepository,
    private readonly masterDataService: MasterDataService,
    private readonly db: PrismaClient,
  ) {}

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

  private async resolveProjectUpdateFields(input: UpdateSurveyMetadataInput): Promise<{
    nextProjectId: string | null | undefined;
    nextProjectCode: string | null | undefined;
    nextProjectName: string | undefined;
  }> {
    const nextProjectId = input.projectId;
    const nextProjectCode: string | null | undefined = undefined;
    const nextProjectName: string | undefined = input.projectNameSnapshot?.trim();

    if (input.projectId === undefined) {
      return { nextProjectId, nextProjectCode, nextProjectName };
    }
    if (input.projectId === null) {
      return {
        nextProjectId: null,
        nextProjectCode: null,
        nextProjectName: nextProjectName || "Umum / General",
      };
    }

    const proj = await this.masterDataService.getProjectById(input.projectId);
    if (!proj) {
      throw new SurveysError(404, "PROJECT_NOT_FOUND", "Master proyek yang dipilih tidak ditemukan.");
    }
    return {
      nextProjectId: proj.id,
      nextProjectCode: proj.code,
      nextProjectName: proj.name,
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
    const { nextProjectId, nextProjectCode, nextProjectName } =
      await this.resolveProjectUpdateFields(input);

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
