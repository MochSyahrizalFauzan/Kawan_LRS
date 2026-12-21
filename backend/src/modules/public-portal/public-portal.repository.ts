import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "../../core/prisma.js";

/**
 * MOD-01 Repository — Portal Publik Zero-Login (`survey_responses`, `survey_answers`,
 * `complaints`, `complaint_attachments`).
 */
export class PublicPortalRepository {
  readonly moduleCode = "MOD-01";

  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  async findSurveyByIdempotencyKey(idempotencyKey: string) {
    return this.db.surveyResponse.findUnique({
      where: { idempotencyKey },
      select: {
        id: true,
        referenceNo: true,
        category: true,
        projectNameSnapshot: true,
        submittedAt: true,
        hasLowScore: true,
      },
    });
  }

  async createSurveyWithAnswersTransaction(
    surveyData: Prisma.SurveyResponseUncheckedCreateInput,
    answersData: readonly Omit<Prisma.SurveyAnswerCreateManyInput, "surveyResponseId">[],
  ) {
    return this.db.$transaction(async (tx) => {
      const created = await tx.surveyResponse.create({
        data: surveyData,
        select: {
          id: true,
          referenceNo: true,
          category: true,
          projectNameSnapshot: true,
          submittedAt: true,
          hasLowScore: true,
        },
      });

      await tx.surveyAnswer.createMany({
        data: answersData.map((a) => ({
          ...a,
          surveyResponseId: created.id,
        })),
      });

      return created;
    });
  }

  async findComplaintByIdempotencyKey(idempotencyKey: string) {
    return this.db.complaint.findUnique({
      where: { idempotencyKey },
      select: {
        id: true,
        ticketNo: true,
        projectNameSnapshot: true,
        complaintType: true,
        submittedAt: true,
        _count: {
          select: { attachments: true },
        },
      },
    });
  }

  async createComplaintWithAttachmentsTransaction(
    complaintData: Prisma.ComplaintUncheckedCreateInput,
    attachmentsData: readonly Omit<Prisma.ComplaintAttachmentCreateManyInput, "complaintId">[],
  ) {
    return this.db.$transaction(async (tx) => {
      const created = await tx.complaint.create({
        data: complaintData,
        select: {
          id: true,
          ticketNo: true,
          projectNameSnapshot: true,
          complaintType: true,
          submittedAt: true,
          slaDueAt: true,
        },
      });

      if (attachmentsData.length > 0) {
        await tx.complaintAttachment.createMany({
          data: attachmentsData.map((att) => ({
            ...att,
            complaintId: created.id,
          })),
        });
      }

      return {
        ...created,
        attachmentCount: attachmentsData.length,
      };
    });
  }
}
