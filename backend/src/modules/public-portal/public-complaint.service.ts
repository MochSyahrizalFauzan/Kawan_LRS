import {
  COMPLAINT_SLA_HOURS,
  type SubmitPublicComplaintInput,
  type SubmitPublicComplaintResponse,
} from "@kawan-lrs/shared";
import { Prisma, type PrismaClient } from "@prisma/client";
import { getWibTimestampParts } from "../../core/auth-security/index.js";
import { enqueueNotificationEvent } from "../../core/notifications/index.js";
import {
  deleteObject,
  uploadComplaintAttachments,
  validateAttachmentBatchCount,
  validateAttachmentFile,
  type AttachmentUploadInput,
  type UploadedAttachmentResult,
} from "../../core/storage/index.js";
import type { MasterDataService } from "../master-data/master-data.service.js";
import type { QrLinksService } from "../qr-links/qr-links.service.js";
import {
  formatWibDateTime,
  generateReferenceCode,
  resolvePublicQrAndProject,
  resolveSmapUrl,
} from "./public-portal-helpers.js";
import type { PublicPortalRepository } from "./public-portal.repository.js";

function toComplaintReplayPayload(
  existing: {
    readonly projectNameSnapshot: string;
    readonly complaintType: SubmitPublicComplaintResponse["complaintType"];
    readonly submittedAt: Date;
    readonly _count: { readonly attachments: number };
  },
  smapUrl: string,
): { httpStatus: 200; payload: SubmitPublicComplaintResponse } {
  return {
    httpStatus: 200,
    payload: {
      idempotentReplay: true,
      projectName: existing.projectNameSnapshot,
      complaintType: existing.complaintType,
      attachmentCount: existing._count.attachments,
      submittedAtWib: formatWibDateTime(existing.submittedAt),
      smapUrl,
    },
  };
}

/**
 * Pengiriman Keluhan Satu Arah (FR-03 + SLA 48 Jam WIB + S3 Anti-Orphan + Notifikasi).
 */
export class PublicComplaintService {
  constructor(
    private readonly repository: PublicPortalRepository,
    private readonly masterDataService: MasterDataService,
    private readonly qrLinksService: QrLinksService,
    private readonly db: PrismaClient,
  ) {}

  async submitComplaint(
    input: SubmitPublicComplaintInput,
    files: readonly AttachmentUploadInput[],
    idempotencyKey: string,
  ): Promise<{ httpStatus: 200 | 201; payload: SubmitPublicComplaintResponse }> {
    const smapUrl = resolveSmapUrl();

    // 1. Cek idempotensi SEBELUM upload berkas ke S3/RustFS
    const existing = await this.repository.findComplaintByIdempotencyKey(idempotencyKey);
    if (existing) {
      return toComplaintReplayPayload(existing, smapUrl);
    }

    // 2. Validasi seluruh lampiran SEBELUM mengunggah satu berkas pun
    if (files.length > 0) {
      validateAttachmentBatchCount(files.length);
      for (const f of files) {
        validateAttachmentFile(f);
      }
    }

    // 3. Validasi konteks QR / proyek (read-only)
    const { qrContext, projectId, projectCodeSnapshot, projectNameSnapshot } =
      await resolvePublicQrAndProject({
        qrShortCode: input.qrShortCode,
        projectId: input.projectId,
        customProjectName: input.customProjectName,
        qrLinksService: this.qrLinksService,
        masterDataService: this.masterDataService,
      });

    // 4. Unggah lampiran aman via CORE-04 (Sharp EXIF strip + RustFS/S3 UUID)
    const uploaded: UploadedAttachmentResult[] =
      files.length > 0 ? await uploadComplaintAttachments(files) : [];

    const now = new Date();
    const wib = getWibTimestampParts(now);
    const slaDueAt = new Date(now.getTime() + COMPLAINT_SLA_HOURS * 60 * 60 * 1000);
    const ticketNo = generateReferenceCode("KLH", now);

    // 5. Simpan atomik complaints + complaint_attachments dengan kompensasi S3 anti-orphan
    let created: Awaited<ReturnType<PublicPortalRepository["createComplaintWithAttachmentsTransaction"]>>;
    try {
      created = await this.repository.createComplaintWithAttachmentsTransaction(
        {
          ticketNo,
          idempotencyKey,
          source: "PUBLIC_FORM",
          language: input.language,
          projectId,
          projectCodeSnapshot,
          projectNameSnapshot,
          qrLinkId: qrContext?.qrLinkId ?? null,
          reporterName: input.reporterName.trim(),
          reporterCompany: input.reporterCompany ?? qrContext?.prefill.clientInstitution ?? null,
          reporterContact: input.reporterContact.trim(),
          complaintType: input.complaintType,
          urgency: input.urgency,
          title: input.title.trim(),
          description: input.description.trim(),
          status: "OPEN",
          slaHours: COMPLAINT_SLA_HOURS,
          slaDueAt,
          assignedPersonnelId: qrContext?.personnel?.id ?? null,
          picName: qrContext?.personnel?.name ?? null,
          consentAccepted: true,
          submittedAt: now,
          periodYear: wib.year,
          periodMonth: wib.month,
        },
        uploaded.map((att) => ({
          storageBucket: att.storageBucket,
          objectKey: att.objectKey,
          originalName: att.originalName,
          mimeType: att.mimeType,
          sizeBytes: att.sizeBytes,
          sha256Checksum: att.sha256Checksum,
        })),
      );
    } catch (error) {
      if (uploaded.length > 0) {
        await Promise.allSettled(
          uploaded.map((obj) => deleteObject(obj.objectKey, { bucket: obj.storageBucket })),
        );
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const replayed = await this.repository.findComplaintByIdempotencyKey(idempotencyKey);
        if (replayed) return toComplaintReplayPayload(replayed, smapUrl);
      }
      throw error;
    }

    // 6. Notifikasi asinkron non-blocking `COMPLAINT_NEW` via CORE-05
    await enqueueNotificationEvent(
      {
        eventName: "COMPLAINT_NEW",
        referenceNo: created.ticketNo,
        payload: {
          ticketNo: created.ticketNo,
          projectName: created.projectNameSnapshot,
          projectCode: projectCodeSnapshot ?? undefined,
          reporterName: input.reporterName.trim(),
          complaintType: created.complaintType,
          description: input.description.trim(),
          slaDueAtWib: formatWibDateTime(created.slaDueAt),
          timestampWib: wib.isoWib,
        },
      },
      { prismaClient: this.db },
    ).catch(() => undefined);

    // 7. Respons satu arah (tanpa membocorkan ticketNo internal)
    return {
      httpStatus: 201,
      payload: {
        idempotentReplay: false,
        projectName: created.projectNameSnapshot,
        complaintType: created.complaintType,
        attachmentCount: created.attachmentCount,
        submittedAtWib: formatWibDateTime(created.submittedAt),
        smapUrl,
      },
    };
  }
}
