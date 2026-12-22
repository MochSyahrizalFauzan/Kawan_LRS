import type {
  ComplaintAttachmentDownloadResponse,
  ComplaintDetailResponse,
  ComplaintListResponse,
  CreateManualComplaintInput,
  ListComplaintsQuery,
  UpdateComplaintWorkflowInput,
} from "@kawan-lrs/shared";
import type { Prisma, PrismaClient } from "@prisma/client";
import { writeAuditLog } from "../../core/auth-security/index.js";
import {
  deleteObject,
  getAttachmentDownloadUrl,
  type AttachmentUploadInput,
} from "../../core/storage/index.js";
import type { MasterDataService } from "../master-data/master-data.service.js";
import { ComplaintManualCreateService } from "./complaint-manual-create.service.js";
import type { ComplaintsRepository } from "./complaints.repository.js";
import {
  ComplaintsError,
  toDetailDto,
  toListItemDto,
  type ComplaintsActorContext,
} from "./complaint-sla.js";
import {
  assertRcaCapaForResolution,
  buildWorkflowAuditPayloads,
  computeWorkflowTransition,
  resolvePersonnelById,
} from "./complaint-workflow-helpers.js";

export class ComplaintWorkflowService {
  private readonly manualCreate: ComplaintManualCreateService;

  constructor(
    private readonly repository: ComplaintsRepository,
    private readonly masterDataService: MasterDataService,
    private readonly db: PrismaClient,
  ) {
    this.manualCreate = new ComplaintManualCreateService(repository, masterDataService, db);
  }

  async listComplaints(query: ListComplaintsQuery): Promise<ComplaintListResponse> {
    const now = new Date();
    const { total, rows, summary } = await this.repository.listComplaints(query, now);
    const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
    return {
      items: rows.map((row) => toListItemDto(row, now)),
      summary,
      meta: { page: query.page, pageSize: query.pageSize, total, totalPages },
    };
  }

  async getComplaintDetail(id: string): Promise<ComplaintDetailResponse> {
    const row = await this.repository.findComplaintById(id);
    if (!row) {
      throw new ComplaintsError(404, "COMPLAINT_NOT_FOUND", "Tiket keluhan tidak ditemukan.");
    }
    return toDetailDto(row, new Date());
  }

  async getAttachmentDownload(
    complaintId: string,
    attachmentId: string,
  ): Promise<ComplaintAttachmentDownloadResponse> {
    const attachment = await this.repository.findAttachmentById(complaintId, attachmentId);
    if (!attachment) {
      throw new ComplaintsError(404, "ATTACHMENT_NOT_FOUND", "Lampiran keluhan tidak ditemukan.");
    }

    const expiresInSeconds = 300;
    const downloadUrl = await getAttachmentDownloadUrl({
      objectKey: attachment.objectKey,
      originalName: attachment.originalName,
      bucket: attachment.storageBucket,
      expiresInSeconds,
    });

    return {
      attachmentId: attachment.id,
      originalName: attachment.originalName,
      mimeType: attachment.mimeType,
      downloadUrl,
      expiresInSeconds,
    };
  }

  createManualComplaint(
    input: CreateManualComplaintInput,
    files: readonly AttachmentUploadInput[],
    actor: ComplaintsActorContext,
  ): Promise<ComplaintDetailResponse> {
    return this.manualCreate.createManualComplaint(input, files, actor);
  }

  async updateComplaintWorkflow(
    id: string,
    input: UpdateComplaintWorkflowInput,
    actor: ComplaintsActorContext,
  ): Promise<ComplaintDetailResponse> {
    const existing = await this.repository.findComplaintById(id);
    if (!existing) {
      throw new ComplaintsError(404, "COMPLAINT_NOT_FOUND", "Tiket keluhan tidak ditemukan.");
    }

    let resolvedPersonnelId = existing.assignedPersonnelId;
    let resolvedPicName = existing.picName;

    if (input.assignedPersonnelId === null) {
      resolvedPersonnelId = null;
    } else if (input.assignedPersonnelId !== undefined) {
      const personnel = await resolvePersonnelById(
        this.masterDataService,
        input.assignedPersonnelId,
        "Personel PIC tidak ditemukan.",
      );
      resolvedPersonnelId = personnel.id;
      if (input.picName === undefined) resolvedPicName = personnel.name;
    }

    if (input.picName !== undefined) {
      resolvedPicName = input.picName;
    }

    const nextStatus = input.status ?? existing.status;
    const { beforePayload, afterPayload, nextFields } = buildWorkflowAuditPayloads(existing, input, {
      status: nextStatus,
      assignedPersonnelId: resolvedPersonnelId,
      picName: resolvedPicName,
    });

    assertRcaCapaForResolution({
      nextStatus,
      rootCauseAnalysis: nextFields.rootCauseAnalysis,
      correctiveAction: nextFields.correctiveAction,
      preventiveAction: nextFields.preventiveAction,
    });

    const transition = computeWorkflowTransition({
      existing,
      nextStatus,
      timelineNote: input.timelineNote,
      actor,
      now: new Date(),
    });

    await this.db.$transaction(async (tx) => {
      await tx.complaint.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          assignedPersonnelId: resolvedPersonnelId,
          picName: resolvedPicName,
          ...nextFields,
          inProgressAt: transition.nextInProgressAt,
          resolvedAt: transition.nextResolvedAt,
          isRead: true,
          timelineNotes: transition.timeline as unknown as Prisma.InputJsonValue,
        },
      });

      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorName: actor.fullName,
          actorEmail: actor.email,
          module: "COMPLAINT",
          action: transition.auditAction,
          targetType: "Complaint",
          targetId: existing.id,
          targetRef: existing.ticketNo,
          reason: transition.reason,
          beforePayload,
          afterPayload,
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx as unknown as PrismaClient,
      );
    });

    return this.getComplaintDetail(existing.id);
  }

  async deleteComplaint(
    id: string,
    actor: ComplaintsActorContext,
  ): Promise<{ id: string; ticketNo: string; deletedAttachmentCount: number }> {
    const existing = await this.repository.findComplaintById(id);
    if (!existing) {
      throw new ComplaintsError(404, "COMPLAINT_NOT_FOUND", "Tiket keluhan tidak ditemukan.");
    }

    const attachmentsToDelete = existing.attachments.map((att) => ({
      bucket: att.storageBucket,
      objectKey: att.objectKey,
    }));

    await this.db.$transaction(async (tx) => {
      await tx.complaint.delete({ where: { id: existing.id } });
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorName: actor.fullName,
          actorEmail: actor.email,
          module: "COMPLAINT",
          action: "DELETE_COMPLAINT",
          targetType: "Complaint",
          targetId: existing.id,
          targetRef: existing.ticketNo,
          beforePayload: {
            ticketNo: existing.ticketNo,
            source: existing.source,
            status: existing.status,
            projectName: existing.projectNameSnapshot,
            reporterName: existing.reporterName,
            attachmentCount: attachmentsToDelete.length,
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx as unknown as PrismaClient,
      );
    });

    // Hapus seluruh objek lampiran di RustFS/S3 agar tidak ada file yatim
    for (const att of attachmentsToDelete) {
      await deleteObject(att.objectKey, { bucket: att.bucket }).catch(() => undefined);
    }

    return {
      id: existing.id,
      ticketNo: existing.ticketNo,
      deletedAttachmentCount: attachmentsToDelete.length,
    };
  }
}
