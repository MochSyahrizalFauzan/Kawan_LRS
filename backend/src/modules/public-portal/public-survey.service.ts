import {
  LOW_SATISFACTION_THRESHOLD,
  type PublicContextResponse,
  type SubmitPublicSurveyInput,
  type SubmitPublicSurveyResponse,
} from "@kawan-lrs/shared";
import { Prisma, type PrismaClient } from "@prisma/client";
import { getWibTimestampParts } from "../../core/auth-security/index.js";
import { invalidateCsiCache } from "../../core/csi-engine/index.js";
import { enqueueNotificationEvent } from "../../core/notifications/index.js";
import type { MasterDataService } from "../master-data/master-data.service.js";
import { QrLinksError, type QrLinksService } from "../qr-links/qr-links.service.js";
import {
  formatWibDateTime,
  generateReferenceCode,
  PublicPortalError,
  resolvePublicQrAndProject,
  resolveSmapUrl,
} from "./public-portal-helpers.js";
import type { PublicPortalRepository } from "./public-portal.repository.js";

function toSurveyReplayPayload(
  existing: {
    readonly referenceNo: string;
    readonly category: SubmitPublicSurveyResponse["category"];
    readonly projectNameSnapshot: string;
    readonly submittedAt: Date;
    readonly hasLowScore: boolean;
  },
  smapUrl: string,
): { httpStatus: 200; payload: SubmitPublicSurveyResponse } {
  return {
    httpStatus: 200,
    payload: {
      idempotentReplay: true,
      referenceNo: existing.referenceNo,
      category: existing.category,
      projectName: existing.projectNameSnapshot,
      submittedAtWib: formatWibDateTime(existing.submittedAt),
      hasLowScore: existing.hasLowScore,
      smapUrl,
    },
  };
}

export class PublicSurveyService {
  constructor(
    private readonly repository: PublicPortalRepository,
    private readonly masterDataService: MasterDataService,
    private readonly qrLinksService: QrLinksService,
    private readonly db: PrismaClient,
  ) {}

  async getPublicContext(qrShortCode?: string | null): Promise<{
    httpStatus: number;
    payload: PublicContextResponse;
  }> {
    const projects = await this.masterDataService.listActiveProjectsForPublic();
    const smapUrl = resolveSmapUrl();

    if (!qrShortCode || qrShortCode.trim().length === 0) {
      return {
        httpStatus: 200,
        payload: { projects, qrContext: null, qrError: null, smapUrl },
      };
    }

    try {
      const qrContext = await this.qrLinksService.getPublicQrContext(qrShortCode);
      return {
        httpStatus: 200,
        payload: { projects, qrContext, qrError: null, smapUrl },
      };
    } catch (error) {
      if (error instanceof QrLinksError) {
        return {
          httpStatus: error.status,
          payload: {
            projects,
            qrContext: null,
            qrError: { code: error.code, message: error.message, details: error.details },
            smapUrl,
          },
        };
      }
      throw error;
    }
  }

  private async enqueueSurveyNotifications(params: {
    readonly referenceNo: string;
    readonly projectName: string;
    readonly projectCode: string | null;
    readonly respondentName: string;
    readonly categoryCode: SubmitPublicSurveyInput["category"];
    readonly timestampWib: string;
    readonly lowScoreAnswers: SubmitPublicSurveyInput["answers"];
  }): Promise<void> {
    await enqueueNotificationEvent(
      {
        eventName: "SURVEY_NEW",
        referenceNo: params.referenceNo,
        payload: {
          referenceNo: params.referenceNo,
          projectName: params.projectName,
          projectCode: params.projectCode ?? undefined,
          respondentName: params.respondentName,
          categoryCode: params.categoryCode,
          timestampWib: params.timestampWib,
        },
      },
      { prismaClient: this.db },
    ).catch(() => undefined);

    if (params.lowScoreAnswers.length === 0) return;

    await enqueueNotificationEvent(
      {
        eventName: "SURVEY_LOW_SCORE",
        referenceNo: params.referenceNo,
        payload: {
          referenceNo: params.referenceNo,
          projectName: params.projectName,
          projectCode: params.projectCode ?? undefined,
          respondentName: params.respondentName,
          categoryCode: params.categoryCode,
          lowScoreItems: params.lowScoreAnswers.map((a) => ({
            indicatorCode: a.indicatorCode,
            satisfactionScore: a.satisfaction,
            reason: a.reason ?? null,
          })),
          timestampWib: params.timestampWib,
        },
      },
      { prismaClient: this.db },
    ).catch(() => undefined);
  }

  async submitSurvey(
    input: SubmitPublicSurveyInput,
    idempotencyKey: string,
  ): Promise<{ httpStatus: 200 | 201; payload: SubmitPublicSurveyResponse }> {
    const smapUrl = resolveSmapUrl();

    const existing = await this.repository.findSurveyByIdempotencyKey(idempotencyKey);
    if (existing) {
      return toSurveyReplayPayload(existing, smapUrl);
    }

    const { qrContext, projectId, projectCodeSnapshot, projectNameSnapshot } =
      await resolvePublicQrAndProject({
        qrShortCode: input.qrShortCode,
        projectId: input.projectId,
        customProjectName: input.customProjectName,
        qrLinksService: this.qrLinksService,
        masterDataService: this.masterDataService,
      });

    if (qrContext?.categoryMode === "LOCKED" && qrContext.lockedCategory !== input.category) {
      throw new PublicPortalError(
        400,
        "CATEGORY_LOCKED_MISMATCH",
        `Tautan QR ini terkunci khusus pada Kategori ${qrContext.lockedCategory}.`,
      );
    }

    const source = qrContext && qrContext.type === "PROJECT" ? "PUBLIC_QR" : "PUBLIC_GENERAL";
    const clientName = input.isAnonymous ? "NN" : (input.clientName?.trim() || "NN");
    const now = new Date();
    const wib = getWibTimestampParts(now);
    const referenceNo = generateReferenceCode("SRV", now);
    const lowScoreAnswers = input.answers.filter((a) => a.satisfaction < LOW_SATISFACTION_THRESHOLD);
    const hasLowScore = lowScoreAnswers.length > 0;

    let created: Awaited<ReturnType<PublicPortalRepository["createSurveyWithAnswersTransaction"]>>;
    try {
      created = await this.repository.createSurveyWithAnswersTransaction(
        {
          referenceNo,
          idempotencyKey,
          source,
          category: input.category,
          language: input.language,
          projectId,
          projectCodeSnapshot,
          projectNameSnapshot,
          personnelId: qrContext?.personnel?.id ?? null,
          accompanyingPersonnelName: qrContext?.personnel?.name ?? null,
          qrLinkId: qrContext?.qrLinkId ?? null,
          clientName,
          clientInstitution: input.clientInstitution ?? qrContext?.prefill.clientInstitution ?? null,
          clientSection: input.clientSection ?? null,
          clientRole: input.clientRole ?? qrContext?.prefill.clientRole ?? null,
          clientPhone: input.clientPhone ?? qrContext?.prefill.clientPhone ?? null,
          clientEmail: input.clientEmail ?? null,
          generalNotes: input.generalNotes ?? null,
          hasLowScore,
          consentAccepted: true,
          submittedAt: now,
          periodYear: wib.year,
          periodMonth: wib.month,
          datePrecision: "exact",
        },
        input.answers.map((a) => ({
          category: input.category,
          indicatorCode: a.indicatorCode,
          importanceScore: a.importance,
          satisfactionScore: a.satisfaction,
          lowScoreReason: a.satisfaction < LOW_SATISFACTION_THRESHOLD ? (a.reason?.trim() ?? null) : null,
        })),
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const replayed = await this.repository.findSurveyByIdempotencyKey(idempotencyKey);
        if (replayed) return toSurveyReplayPayload(replayed, smapUrl);
      }
      throw error;
    }

    if (input.visitCode) {
      await this.qrLinksService.markQrVisitSubmitted(input.visitCode, created.id).catch(() => undefined);
    }

    await invalidateCsiCache().catch(() => undefined);

    await this.enqueueSurveyNotifications({
      referenceNo: created.referenceNo,
      projectName: created.projectNameSnapshot,
      projectCode: projectCodeSnapshot,
      respondentName: clientName,
      categoryCode: created.category,
      timestampWib: wib.isoWib,
      lowScoreAnswers,
    });

    return {
      httpStatus: 201,
      payload: {
        idempotentReplay: false,
        referenceNo: created.referenceNo,
        category: created.category,
        projectName: created.projectNameSnapshot,
        submittedAtWib: formatWibDateTime(created.submittedAt),
        hasLowScore: created.hasLowScore,
        smapUrl,
      },
    };
  }
}
