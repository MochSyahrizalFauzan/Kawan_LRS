import type {
  ComplaintDetailResponse,
  ComplaintTimelineEntry,
  CreateManualComplaintInput,
} from "@kawan-lrs/shared";
import { ComplaintSource, ComplaintStatus, type Prisma, type PrismaClient } from "@prisma/client";
import { getWibTimestampParts, writeAuditLog } from "../../core/auth-security/index.js";
import { enqueueNotificationEvent } from "../../core/notifications/index.js";
import {
  deleteObject,
  StorageSecurityError,
  uploadComplaintAttachments,
  type AttachmentUploadInput,
  type UploadedAttachmentResult,
} from "../../core/storage/index.js";
import type { MasterDataService } from "../master-data/master-data.service.js";
import type { ComplaintsRepository } from "./complaints.repository.js";
import {
  ComplaintsError,
  formatWibDateTime,
  generateManualTicketNo,
  toDetailDto,
  type ComplaintsActorContext,
} from "./complaint-sla.js";
import { resolveManualProject, resolvePersonnelById } from "./complaint-workflow-helpers.js";

/**
 * Pencatatan keluhan non-portal manual oleh admin beserta upload lampiran aman (S3 anti-orphan)
 * dan notifikasi asinkron non-blocking.
 */
export class ComplaintManualCreateService {
  constructor(
    private readonly repository: ComplaintsRepository,
    private readonly masterDataService: MasterDataService,
    private readonly db: PrismaClient,
  ) {}

  private async uploadAttachments(
    files: readonly AttachmentUploadInput[],
  ): Promise<UploadedAttachmentResult[]> {
    if (files.length === 0) return [];
    try {
      return await uploadComplaintAttachments(files);
    } catch (err) {
      if (err instanceof StorageSecurityError) {
        throw new ComplaintsError(err.statusCode, err.code, err.message);
      }
      throw err;
    }
  }

  async createManualComplaint(
    input: CreateManualComplaintInput,
    files: readonly AttachmentUploadInput[],
    actor: ComplaintsActorContext,
  ): Promise<ComplaintDetailResponse> {
    const projectInfo = await resolveManualProject(
      this.masterDataService,
      input.projectId,
      input.projectNameManual,
    );

    let assignedPersonnelId: string | null = null;
    let picName: string | null = input.picName ?? null;
    if (input.assignedPersonnelId) {
      const personnel = await resolvePersonnelById(
        this.masterDataService,
        input.assignedPersonnelId,
        "Personel PIC yang dipilih tidak ditemukan.",
      );
      assignedPersonnelId = personnel.id;
      picName = picName ?? personnel.name;
    }

    const uploadedFiles = await this.uploadAttachments(files);
    const now = new Date();
    const wib = getWibTimestampParts(now);
    const slaHours = await this.repository.getConfiguredSlaHours();
    const slaDueAt = new Date(now.getTime() + slaHours * 60 * 60 * 1000);
    const ticketNo = generateManualTicketNo(now);

    const initialTimeline: ComplaintTimelineEntry[] = [
      {
        timestampWib: formatWibDateTime(now),
        actorName: actor.fullName,
        action: "CREATE_MANUAL",
        fromStatus: null,
        toStatus: "OPEN",
        note: `Keluhan non-portal dicatat oleh ${actor.fullName} (SLA ${slaHours} jam WIB).`,
      },
    ];

    try {
      const createdId = await this.db.$transaction(async (tx) => {
        const created = await tx.complaint.create({
          data: {
            ticketNo,
            source: ComplaintSource.MANUAL_ADMIN,
            language: "id",
            projectId: projectInfo.projectId,
            projectCodeSnapshot: projectInfo.projectCodeSnapshot,
            projectNameSnapshot: projectInfo.projectNameSnapshot.slice(0, 191),
            reporterName: input.reporterName.slice(0, 150),
            reporterCompany: input.reporterCompany?.slice(0, 191) ?? null,
            reporterContact: input.reporterContact?.slice(0, 100) ?? null,
            complaintType: input.complaintType,
            urgency: input.urgency,
            title: input.title.slice(0, 191),
            description: input.description,
            status: ComplaintStatus.OPEN,
            slaHours,
            slaDueAt,
            assignedPersonnelId,
            picName: picName?.slice(0, 150) ?? null,
            projectManagerName: input.projectManagerName?.slice(0, 150) ?? null,
            siteManagerName: input.siteManagerName?.slice(0, 150) ?? null,
            projectAdminName: input.projectAdminName?.slice(0, 150) ?? null,
            timelineNotes: initialTimeline as unknown as Prisma.InputJsonValue,
            consentAccepted: true,
            isRead: false,
            submittedAt: now,
            periodYear: wib.year,
            periodMonth: wib.month,
            attachments:
              uploadedFiles.length > 0
                ? {
                    create: uploadedFiles.map((f) => ({
                      storageBucket: f.storageBucket,
                      objectKey: f.objectKey,
                      originalName: f.originalName,
                      mimeType: f.mimeType,
                      sizeBytes: f.sizeBytes,
                      sha256Checksum: f.sha256Checksum,
                    })),
                  }
                : undefined,
          },
          select: { id: true },
        });

        await writeAuditLog(
          {
            actorUserId: actor.userId,
            actorName: actor.fullName,
            actorEmail: actor.email,
            module: "COMPLAINT",
            action: "CREATE_COMPLAINT_MANUAL",
            targetType: "Complaint",
            targetId: created.id,
            targetRef: ticketNo,
            afterPayload: {
              ticketNo,
              source: ComplaintSource.MANUAL_ADMIN,
              projectName: projectInfo.projectNameSnapshot,
              complaintType: input.complaintType,
              urgency: input.urgency,
              attachmentCount: uploadedFiles.length,
            },
            ipAddress: actor.ipAddress,
            userAgent: actor.userAgent,
          },
          tx as unknown as PrismaClient,
        );

        return created.id;
      });

      // Notifikasi asinkron non-blocking (kegagalan SMTP/Redis tidak boleh membatalkan penyimpanan)
      await enqueueNotificationEvent(
        {
          eventName: "COMPLAINT_NEW",
          referenceNo: ticketNo,
          payload: {
            ticketNo,
            projectName: projectInfo.projectNameSnapshot,
            reporterName: input.reporterName,
            complaintType: input.complaintType,
            description: input.description.slice(0, 400),
            slaDueAtWib: formatWibDateTime(slaDueAt),
          },
        },
        { prismaClient: this.db },
      ).catch(() => undefined);

      const row = await this.repository.findComplaintById(createdId);
      if (!row) {
        throw new ComplaintsError(404, "COMPLAINT_NOT_FOUND", "Tiket keluhan tidak ditemukan.");
      }
      return toDetailDto(row, new Date());
    } catch (error) {
      // Kompensasi anti-orphan S3 jika transaksi DB gagal setelah upload berhasil
      for (const file of uploadedFiles) {
        await deleteObject(file.objectKey, { bucket: file.storageBucket }).catch(() => undefined);
      }
      throw error;
    }
  }
}
