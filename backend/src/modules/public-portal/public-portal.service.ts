import { randomBytes } from "node:crypto";
import {
  COMPLAINT_SLA_HOURS,
  LOW_SATISFACTION_THRESHOLD,
  SMAP_ISO_37001_URL,
  type PublicContextResponse,
  type PublicQrContext,
  type SubmitPublicComplaintInput,
  type SubmitPublicComplaintResponse,
  type SubmitPublicSurveyInput,
  type SubmitPublicSurveyResponse,
} from "@kawan-lrs/shared";
import { Prisma, type PrismaClient } from "@prisma/client";
import { getWibTimestampParts } from "../../core/auth-security/index.js";
import { invalidateCsiCache } from "../../core/csi-engine/index.js";
import { enqueueNotificationEvent } from "../../core/notifications/index.js";
import { prisma as defaultPrisma } from "../../core/prisma.js";
import {
  deleteObject,
  uploadComplaintAttachments,
  validateAttachmentBatchCount,
  validateAttachmentFile,
  type AttachmentUploadInput,
  type UploadedAttachmentResult,
} from "../../core/storage/index.js";
import { MasterDataService } from "../master-data/master-data.service.js";
import { QrLinksError, QrLinksService } from "../qr-links/qr-links.service.js";
import { PublicPortalRepository } from "./public-portal.repository.js";

const DEFAULT_GENERAL_PROJECT_SNAPSHOT = "Umum / General" as const;

export class PublicPortalError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "PublicPortalError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function formatWibDateTime(date: Date): string {
  const p = getWibTimestampParts(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hours)}:${pad(p.minutes)}:${pad(p.seconds)} WIB`;
}

function generateReferenceCode(prefix: "SRV" | "KLH", now: Date): string {
  const p = getWibTimestampParts(now);
  const pad = (n: number) => String(n).padStart(2, "0");
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${p.year}${pad(p.month)}${pad(p.day)}-${suffix}`;
}

function resolveSmapUrl(): string {
  return (process.env.NEXT_PUBLIC_SMAP_URL ?? SMAP_ISO_37001_URL).trim() || SMAP_ISO_37001_URL;
}

/**
 * MOD-01 Service — Portal Publik Zero-Login (Gateway, Survei FRM-QOP-06-02, Keluhan Satu Arah).
 * Berkomunikasi lintas modul HANYA melalui `QrLinksService` (`MOD-05`), `MasterDataService` (`MOD-06`),
 * serta layanan inti `CORE-01`, `CORE-02`, `CORE-04`, dan `CORE-05`.
 */
export class PublicPortalService {
  constructor(
    private readonly repository: PublicPortalRepository = new PublicPortalRepository(),
    private readonly masterDataService: MasterDataService = new MasterDataService(),
    private readonly qrLinksService: QrLinksService = new QrLinksService(),
    private readonly db: PrismaClient = defaultPrisma,
  ) {}

  getModuleMetadata(): { moduleCode: string; status: "active" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "active",
    };
  }

  // ===========================================================================
  // GET PUBLIC CONTEXT (READ-ONLY — TIDAK MENAIKKAN `openCount`)
  // ===========================================================================

  async getPublicContext(qrShortCode?: string | null): Promise<{
    httpStatus: number;
    payload: PublicContextResponse;
  }> {
    const projects = await this.masterDataService.listActiveProjectsForPublic();
    const smapUrl = resolveSmapUrl();

    if (!qrShortCode || qrShortCode.trim().length === 0) {
      return {
        httpStatus: 200,
        payload: {
          projects,
          qrContext: null,
          qrError: null,
          smapUrl,
        },
      };
    }

    try {
      const qrContext = await this.qrLinksService.getPublicQrContext(qrShortCode);
      return {
        httpStatus: 200,
        payload: {
          projects,
          qrContext,
          qrError: null,
          smapUrl,
        },
      };
    } catch (error) {
      if (error instanceof QrLinksError) {
        return {
          httpStatus: error.status,
          payload: {
            projects,
            qrContext: null,
            qrError: {
              code: error.code,
              message: error.message,
              details: error.details,
            },
            smapUrl,
          },
        };
      }
      throw error;
    }
  }

  // ===========================================================================
  // SUBMIT PUBLIC SURVEY (FRM-QOP-06-02)
  // ===========================================================================

  async submitSurvey(
    input: SubmitPublicSurveyInput,
    idempotencyKey: string,
  ): Promise<{ httpStatus: 200 | 201; payload: SubmitPublicSurveyResponse }> {
    const smapUrl = resolveSmapUrl();

    // 1. Cek idempotensi terlebih dahulu
    const existing = await this.repository.findSurveyByIdempotencyKey(idempotencyKey);
    if (existing) {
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

    // 2. Validasi konteks QR (jika dikirim) & konsistensi kategori terkunci
    let qrContext: PublicQrContext | null = null;
    if (input.qrShortCode) {
      try {
        qrContext = await this.qrLinksService.getPublicQrContext(input.qrShortCode);
      } catch (error) {
        if (error instanceof QrLinksError) {
          throw new PublicPortalError(error.status, error.code, error.message, error.details);
        }
        throw error;
      }

      if (qrContext.categoryMode === "LOCKED" && qrContext.lockedCategory !== input.category) {
        throw new PublicPortalError(
          400,
          "CATEGORY_LOCKED_MISMATCH",
          `Tautan QR ini terkunci khusus pada Kategori ${qrContext.lockedCategory}.`,
        );
      }
    }

    // 3. Tentukan proyek, personel, dan snapshot proyek
    let projectId: string | null = qrContext?.project?.id ?? input.projectId ?? null;
    let projectCodeSnapshot: string | null = qrContext?.project?.code ?? null;
    let projectNameSnapshot: string =
      qrContext?.project?.name ??
      input.customProjectName?.trim() ??
      DEFAULT_GENERAL_PROJECT_SNAPSHOT;

    if (!qrContext?.project && projectId) {
      const project = await this.masterDataService.getProjectById(projectId);
      if (!project) {
        throw new PublicPortalError(404, "PROJECT_NOT_FOUND", "Proyek yang dipilih tidak ditemukan.");
      }
      if (project.status !== "ACTIVE") {
        throw new PublicPortalError(
          409,
          "PROJECT_INACTIVE",
          "Proyek yang dipilih sudah tidak aktif.",
        );
      }
      projectId = project.id;
      projectCodeSnapshot = project.code;
      projectNameSnapshot = project.name;
    }

    const personnelId = qrContext?.personnel?.id ?? null;
    const accompanyingPersonnelName = qrContext?.personnel?.name ?? null;
    const source = qrContext && qrContext.type === "PROJECT" ? "PUBLIC_QR" : "PUBLIC_GENERAL";
    const clientName = input.isAnonymous ? "NN" : (input.clientName?.trim() || "NN");

    const now = new Date();
    const wib = getWibTimestampParts(now);
    const referenceNo = generateReferenceCode("SRV", now);
    const lowScoreAnswers = input.answers.filter((a) => a.satisfaction < LOW_SATISFACTION_THRESHOLD);
    const hasLowScore = lowScoreAnswers.length > 0;

    // 4. Simpan atomik survey_responses + survey_answers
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
          personnelId,
          accompanyingPersonnelName,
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
      // Tangani race condition idempotencyKey unik (P2002)
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const replayed = await this.repository.findSurveyByIdempotencyKey(idempotencyKey);
        if (replayed) {
          return {
            httpStatus: 200,
            payload: {
              idempotentReplay: true,
              referenceNo: replayed.referenceNo,
              category: replayed.category,
              projectName: replayed.projectNameSnapshot,
              submittedAtWib: formatWibDateTime(replayed.submittedAt),
              hasLowScore: replayed.hasLowScore,
              smapUrl,
            },
          };
        }
      }
      throw error;
    }

    // 5. Tandai konversi kunjungan QR (non-fatal jika visitCode tidak valid/tidak ada)
    if (input.visitCode) {
      await this.qrLinksService.markQrVisitSubmitted(input.visitCode, created.id).catch(() => undefined);
    }

    // 6. Invalidasi cache CSI Redis (`CORE-02`) — graceful fallback bila Redis down
    await invalidateCsiCache().catch(() => undefined);

    // 7. Notifikasi asinkron non-blocking (`CORE-05`): SURVEY_NEW + SURVEY_LOW_SCORE (jika skor < 4)
    const timestampWib = wib.isoWib;
    await enqueueNotificationEvent(
      {
        eventName: "SURVEY_NEW",
        referenceNo: created.referenceNo,
        payload: {
          referenceNo: created.referenceNo,
          projectName: created.projectNameSnapshot,
          projectCode: projectCodeSnapshot ?? undefined,
          respondentName: clientName,
          categoryCode: created.category,
          timestampWib,
        },
      },
      { prismaClient: this.db },
    ).catch(() => undefined);

    if (hasLowScore) {
      await enqueueNotificationEvent(
        {
          eventName: "SURVEY_LOW_SCORE",
          referenceNo: created.referenceNo,
          payload: {
            referenceNo: created.referenceNo,
            projectName: created.projectNameSnapshot,
            projectCode: projectCodeSnapshot ?? undefined,
            respondentName: clientName,
            categoryCode: created.category,
            lowScoreItems: lowScoreAnswers.map((a) => ({
              indicatorCode: a.indicatorCode,
              satisfactionScore: a.satisfaction,
              reason: a.reason ?? null,
            })),
            timestampWib,
          },
        },
        { prismaClient: this.db },
      ).catch(() => undefined);
    }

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

  // ===========================================================================
  // SUBMIT PUBLIC COMPLAINT — SATU ARAH (FR-03 + SLA 48 JAM WIB + S3 ANTI-ORPHAN)
  // ===========================================================================

  async submitComplaint(
    input: SubmitPublicComplaintInput,
    files: readonly AttachmentUploadInput[],
    idempotencyKey: string,
  ): Promise<{ httpStatus: 200 | 201; payload: SubmitPublicComplaintResponse }> {
    const smapUrl = resolveSmapUrl();

    // 1. Cek idempotensi SEBELUM upload berkas ke S3/RustFS
    const existing = await this.repository.findComplaintByIdempotencyKey(idempotencyKey);
    if (existing) {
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

    // 2. Validasi seluruh lampiran SEBELUM mengunggah satu berkas pun
    if (files.length > 0) {
      validateAttachmentBatchCount(files.length);
      for (const f of files) {
        validateAttachmentFile(f);
      }
    }

    // 3. Validasi konteks QR / proyek (read-only)
    let qrContext: PublicQrContext | null = null;
    if (input.qrShortCode) {
      try {
        qrContext = await this.qrLinksService.getPublicQrContext(input.qrShortCode);
      } catch (error) {
        if (error instanceof QrLinksError) {
          throw new PublicPortalError(error.status, error.code, error.message, error.details);
        }
        throw error;
      }
    }

    let projectId: string | null = qrContext?.project?.id ?? input.projectId ?? null;
    let projectCodeSnapshot: string | null = qrContext?.project?.code ?? null;
    let projectNameSnapshot: string =
      qrContext?.project?.name ??
      input.customProjectName?.trim() ??
      DEFAULT_GENERAL_PROJECT_SNAPSHOT;

    if (!qrContext?.project && projectId) {
      const project = await this.masterDataService.getProjectById(projectId);
      if (!project) {
        throw new PublicPortalError(404, "PROJECT_NOT_FOUND", "Proyek yang dipilih tidak ditemukan.");
      }
      if (project.status !== "ACTIVE") {
        throw new PublicPortalError(409, "PROJECT_INACTIVE", "Proyek yang dipilih sudah tidak aktif.");
      }
      projectId = project.id;
      projectCodeSnapshot = project.code;
      projectNameSnapshot = project.name;
    }

    // 4. Unggah lampiran aman via CORE-04 (Sharp EXIF strip + RustFS/S3 UUID)
    let uploaded: UploadedAttachmentResult[] = [];
    if (files.length > 0) {
      uploaded = await uploadComplaintAttachments(files);
    }

    const cleanupUploadedObjects = async () => {
      if (uploaded.length === 0) return;
      await Promise.allSettled(
        uploaded.map((obj) => deleteObject(obj.objectKey, { bucket: obj.storageBucket })),
      );
    };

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
      // Wajib bersihkan objek S3 yang baru diunggah agar 0 file yatim (termasuk saat race P2002!)
      await cleanupUploadedObjects();

      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const replayed = await this.repository.findComplaintByIdempotencyKey(idempotencyKey);
        if (replayed) {
          return {
            httpStatus: 200,
            payload: {
              idempotentReplay: true,
              projectName: replayed.projectNameSnapshot,
              complaintType: replayed.complaintType,
              attachmentCount: replayed._count.attachments,
              submittedAtWib: formatWibDateTime(replayed.submittedAt),
              smapUrl,
            },
          };
        }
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
