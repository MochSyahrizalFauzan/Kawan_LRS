import { randomBytes } from "node:crypto";
import type {
  CommitComplaintImportInput,
  ComplaintAttachmentDownloadResponse,
  ComplaintDetailResponse,
  ComplaintExportQuery,
  ComplaintImportBatchListResponse,
  ComplaintImportCommitResponse,
  ComplaintImportPreviewResponse,
  ComplaintListItem,
  ComplaintListResponse,
  ComplaintRollbackResponse,
  ComplaintSlaInfo,
  ComplaintTimelineEntry,
  CreateManualComplaintInput,
  ImportBatchMode,
  ListComplaintsQuery,
  RollbackComplaintBatchInput,
  UpdateComplaintWorkflowInput,
} from "@kawan-lrs/shared";
import {
  ComplaintSource,
  ComplaintStatus,
  ImportBatchType,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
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
import { enqueueNotificationEvent } from "../../core/notifications/index.js";
import { prisma as defaultPrisma } from "../../core/prisma.js";
import {
  deleteObject,
  getAttachmentDownloadUrl,
  StorageSecurityError,
  uploadComplaintAttachments,
  type AttachmentUploadInput,
  type UploadedAttachmentResult,
} from "../../core/storage/index.js";
import { MasterDataError, MasterDataService } from "../master-data/master-data.service.js";
import { ComplaintsRepository } from "./complaints.repository.js";

export class ComplaintsError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ComplaintsError";
    this.status = status;
    this.code = code;
  }
}

export interface ComplaintsActorContext {
  readonly userId: string | null;
  readonly fullName: string;
  readonly email: string | null;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
}

const NEAR_BREACH_HOURS = 12;
const GENERAL_PROJECT_FALLBACK = "Umum / Non-Kontrak";

function formatWibDateTime(date: Date): string {
  const p = getWibTimestampParts(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hours)}:${pad(p.minutes)} WIB`;
}

function generateManualTicketNo(now: Date): string {
  const p = getWibTimestampParts(now);
  const pad = (n: number) => String(n).padStart(2, "0");
  const suffix = randomBytes(2).toString("hex").toUpperCase();
  return `TKT-${p.year}${pad(p.month)}${pad(p.day)}-${suffix}`;
}

export function computeComplaintSlaInfo(
  params: {
    readonly status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
    readonly slaHours: number;
    readonly slaDueAt: Date;
    readonly resolvedAt: Date | null;
    readonly updatedAt: Date;
  },
  now: Date = new Date(),
): ComplaintSlaInfo {
  const slaDueAtWib = formatWibDateTime(params.slaDueAt);

  if (params.status === "RESOLVED") {
    const closedAt = params.resolvedAt ?? params.updatedAt;
    if (closedAt.getTime() <= params.slaDueAt.getTime()) {
      return {
        state: "MET",
        slaHours: params.slaHours,
        slaDueAtWib,
        remainingHours: 0,
        overdueHours: null,
        label: "Selesai Tepat SLA",
      };
    }
    const overdueHours = Number(
      ((closedAt.getTime() - params.slaDueAt.getTime()) / (60 * 60 * 1000)).toFixed(1),
    );
    return {
      state: "OVERDUE_RESOLVED",
      slaHours: params.slaHours,
      slaDueAtWib,
      remainingHours: null,
      overdueHours,
      label: `Selesai Lewat SLA (+${overdueHours} jam)`,
    };
  }

  const diffHours = (params.slaDueAt.getTime() - now.getTime()) / (60 * 60 * 1000);
  if (diffHours < 0) {
    const overdueHours = Number(Math.abs(diffHours).toFixed(1));
    return {
      state: "BREACHED",
      slaHours: params.slaHours,
      slaDueAtWib,
      remainingHours: null,
      overdueHours,
      label: `Melewati SLA (+${overdueHours} jam)`,
    };
  }

  const remainingHours = Number(diffHours.toFixed(1));
  if (remainingHours <= NEAR_BREACH_HOURS) {
    return {
      state: "NEAR_BREACH",
      slaHours: params.slaHours,
      slaDueAtWib,
      remainingHours,
      overdueHours: null,
      label: `Mendekati Batas (${remainingHours} jam lagi)`,
    };
  }

  return {
    state: "ON_TRACK",
    slaHours: params.slaHours,
    slaDueAtWib,
    remainingHours,
    overdueHours: null,
    label: `Tepat Waktu (${remainingHours} jam lagi)`,
  };
}

function parseTimelineNotes(raw: Prisma.JsonValue | null): ComplaintTimelineEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: ComplaintTimelineEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const timestampWib = typeof obj.timestampWib === "string" ? obj.timestampWib : "";
    const actorName = typeof obj.actorName === "string" ? obj.actorName : "Sistem";
    const action = typeof obj.action === "string" ? obj.action : "UPDATE";
    const note = typeof obj.note === "string" ? obj.note : "";
    const fromStatus =
      obj.fromStatus === "OPEN" || obj.fromStatus === "IN_PROGRESS" || obj.fromStatus === "RESOLVED"
        ? obj.fromStatus
        : null;
    const toStatus =
      obj.toStatus === "OPEN" || obj.toStatus === "IN_PROGRESS" || obj.toStatus === "RESOLVED"
        ? obj.toStatus
        : null;
    entries.push({ timestampWib, actorName, action, fromStatus, toStatus, note });
  }
  return entries;
}

function toListItemDto(
  row: Awaited<ReturnType<ComplaintsRepository["listComplaints"]>>["rows"][number],
  now: Date,
): ComplaintListItem {
  const hasRcaCapa = Boolean(
    row.rootCauseAnalysis?.trim() && (row.correctiveAction?.trim() || row.preventiveAction?.trim()),
  );
  return {
    id: row.id,
    ticketNo: row.ticketNo,
    source: row.source,
    projectId: row.projectId,
    projectCode: row.projectCodeSnapshot,
    projectName: row.projectNameSnapshot,
    reporterName: row.reporterName,
    reporterCompany: row.reporterCompany,
    reporterContact: row.reporterContact,
    complaintType: row.complaintType,
    urgency: row.urgency,
    title: row.title,
    description: row.description,
    status: row.status,
    sla: computeComplaintSlaInfo(row, now),
    assignedPersonnelId: row.assignedPersonnelId,
    picName: row.picName,
    hasRcaCapa,
    attachmentCount: row._count.attachments,
    isRead: row.isRead,
    submittedAtWib: formatWibDateTime(row.submittedAt),
    periodYear: row.periodYear,
    periodMonth: row.periodMonth,
    importBatchCode: row.importBatch?.batchCode ?? null,
  };
}

function toDetailDto(
  row: NonNullable<Awaited<ReturnType<ComplaintsRepository["findComplaintById"]>>>,
  now: Date,
): ComplaintDetailResponse {
  return {
    ...toListItemDto(row, now),
    projectManagerName: row.projectManagerName,
    siteManagerName: row.siteManagerName,
    projectAdminName: row.projectAdminName,
    rootCauseAnalysis: row.rootCauseAnalysis,
    correctiveAction: row.correctiveAction,
    preventiveAction: row.preventiveAction,
    inProgressAtWib: row.inProgressAt ? formatWibDateTime(row.inProgressAt) : null,
    resolvedAtWib: row.resolvedAt ? formatWibDateTime(row.resolvedAt) : null,
    timelineNotes: parseTimelineNotes(row.timelineNotes),
    attachments: row.attachments.map((att) => ({
      id: att.id,
      originalName: att.originalName,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      createdAtWib: formatWibDateTime(att.createdAt),
    })),
  };
}

function statusLabelId(status: "OPEN" | "IN_PROGRESS" | "RESOLVED"): string {
  if (status === "RESOLVED") return "Selesai (Resolved)";
  if (status === "IN_PROGRESS") return "Dalam Proses (In Progress)";
  return "Masuk (Open)";
}

/**
 * MOD-04 Service — Manajemen Keluhan (Tabel & Kanban SLA 48 Jam), RCA/CAPA,
 * Lampiran RustFS Pre-signed URL, dan Import/Rollback Excel Terisolasi.
 */
export class ComplaintsService {
  constructor(
    private readonly repository: ComplaintsRepository = new ComplaintsRepository(),
    private readonly masterDataService: MasterDataService = new MasterDataService(),
    private readonly db: PrismaClient = defaultPrisma,
  ) {}

  getModuleMetadata(): { moduleCode: string; status: "active" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "active",
    };
  }

  async listComplaints(query: ListComplaintsQuery): Promise<ComplaintListResponse> {
    const now = new Date();
    const { total, rows, summary } = await this.repository.listComplaints(query, now);
    const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
    return {
      items: rows.map((row) => toListItemDto(row, now)),
      summary,
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages,
      },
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

  async createManualComplaint(
    input: CreateManualComplaintInput,
    files: readonly AttachmentUploadInput[],
    actor: ComplaintsActorContext,
  ): Promise<ComplaintDetailResponse> {
    let projectId: string | null = null;
    let projectCodeSnapshot: string | null = null;
    let projectNameSnapshot = input.projectNameManual?.trim() || GENERAL_PROJECT_FALLBACK;

    if (input.projectId) {
      try {
        const project = await this.masterDataService.getProjectById(input.projectId);
        if (!project) {
          throw new ComplaintsError(404, "PROJECT_NOT_FOUND", "Proyek yang dipilih tidak ditemukan.");
        }
        projectId = project.id;
        projectCodeSnapshot = project.code;
        projectNameSnapshot = project.name;
      } catch (err) {
        if (err instanceof MasterDataError && err.status === 404) {
          throw new ComplaintsError(404, "PROJECT_NOT_FOUND", "Proyek yang dipilih tidak ditemukan.");
        }
        throw err;
      }
    }

    let assignedPersonnelId: string | null = null;
    let picName: string | null = input.picName ?? null;
    if (input.assignedPersonnelId) {
      try {
        const personnel = await this.masterDataService.getPersonnelById(input.assignedPersonnelId);
        if (!personnel) {
          throw new ComplaintsError(404, "PERSONNEL_NOT_FOUND", "Personel PIC yang dipilih tidak ditemukan.");
        }
        assignedPersonnelId = personnel.id;
        if (!picName) {
          picName = personnel.name;
        }
      } catch (err) {
        if (err instanceof MasterDataError && err.status === 404) {
          throw new ComplaintsError(404, "PERSONNEL_NOT_FOUND", "Personel PIC yang dipilih tidak ditemukan.");
        }
        throw err;
      }
    }

    let uploadedFiles: UploadedAttachmentResult[] = [];
    if (files.length > 0) {
      try {
        uploadedFiles = await uploadComplaintAttachments(files);
      } catch (err) {
        if (err instanceof StorageSecurityError) {
          throw new ComplaintsError(err.statusCode, err.code, err.message);
        }
        throw err;
      }
    }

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
            projectId,
            projectCodeSnapshot,
            projectNameSnapshot: projectNameSnapshot.slice(0, 191),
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
              projectName: projectNameSnapshot,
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
            projectName: projectNameSnapshot,
            reporterName: input.reporterName,
            complaintType: input.complaintType,
            description: input.description.slice(0, 400),
            slaDueAtWib: formatWibDateTime(slaDueAt),
          },
        },
        { prismaClient: this.db },
      ).catch(() => undefined);

      return this.getComplaintDetail(createdId);
    } catch (error) {
      // Kompensasi anti-orphan S3 jika transaksi DB gagal setelah upload berhasil
      for (const file of uploadedFiles) {
        await deleteObject(file.objectKey, { bucket: file.storageBucket }).catch(() => undefined);
      }
      throw error;
    }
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

    if (input.assignedPersonnelId !== undefined) {
      if (input.assignedPersonnelId === null) {
        resolvedPersonnelId = null;
      } else {
        try {
          const personnel = await this.masterDataService.getPersonnelById(input.assignedPersonnelId);
          if (!personnel) {
            throw new ComplaintsError(404, "PERSONNEL_NOT_FOUND", "Personel PIC tidak ditemukan.");
          }
          resolvedPersonnelId = personnel.id;
          if (input.picName === undefined) {
            resolvedPicName = personnel.name;
          }
        } catch (err) {
          if (err instanceof MasterDataError && err.status === 404) {
            throw new ComplaintsError(404, "PERSONNEL_NOT_FOUND", "Personel PIC tidak ditemukan.");
          }
          throw err;
        }
      }
    }

    if (input.picName !== undefined) {
      resolvedPicName = input.picName;
    }

    const nextStatus = input.status ?? existing.status;
    const nextRca =
      input.rootCauseAnalysis !== undefined ? input.rootCauseAnalysis : existing.rootCauseAnalysis;
    const nextCorrective =
      input.correctiveAction !== undefined ? input.correctiveAction : existing.correctiveAction;
    const nextPreventive =
      input.preventiveAction !== undefined ? input.preventiveAction : existing.preventiveAction;

    // Guard kualitas ISO: status RESOLVED mensyaratkan RCA + minimal satu Tindakan Koreksi atau CAPA
    if (nextStatus === "RESOLVED") {
      const hasRca = Boolean(nextRca && nextRca.trim().length > 0);
      const hasAction = Boolean(
        (nextCorrective && nextCorrective.trim().length > 0) ||
          (nextPreventive && nextPreventive.trim().length > 0),
      );
      if (!hasRca || !hasAction) {
        throw new ComplaintsError(
          400,
          "RCA_CAPA_REQUIRED",
          "Analisa Penyebab (RCA) serta minimal satu Tindakan Koreksi atau Pencegahan (CAPA) wajib diisi sebelum menandai tiket Selesai.",
        );
      }
    }

    const now = new Date();
    let nextInProgressAt = existing.inProgressAt;
    let nextResolvedAt = existing.resolvedAt;

    if (nextStatus === "IN_PROGRESS") {
      if (!nextInProgressAt) {
        nextInProgressAt = now;
      }
      if (existing.status === "RESOLVED") {
        nextResolvedAt = null;
      }
    } else if (nextStatus === "RESOLVED") {
      if (!nextInProgressAt) {
        nextInProgressAt = now;
      }
      if (existing.status !== "RESOLVED" || !nextResolvedAt) {
        nextResolvedAt = now;
      }
    } else if (nextStatus === "OPEN") {
      if (existing.status === "RESOLVED") {
        nextResolvedAt = null;
      }
    }

    const statusChanged = nextStatus !== existing.status;
    const isRevisionFromResolved = existing.status === "RESOLVED" && nextStatus !== "RESOLVED";
    const defaultNote = isRevisionFromResolved
      ? `Status direvisi dari ${statusLabelId(existing.status)} ke ${statusLabelId(nextStatus)}.`
      : statusChanged
        ? `Status diubah dari ${statusLabelId(existing.status)} menjadi ${statusLabelId(nextStatus)}.`
        : "Pembaruan penugasan PIC / analisa RCA & CAPA.";

    const timeline = parseTimelineNotes(existing.timelineNotes);
    timeline.push({
      timestampWib: formatWibDateTime(now),
      actorName: actor.fullName,
      action: isRevisionFromResolved
        ? "REOPEN_REVISION"
        : statusChanged
          ? "STATUS_CHANGE"
          : "UPDATE_RCA_CAPA",
      fromStatus: existing.status,
      toStatus: nextStatus,
      note: input.timelineNote ?? defaultNote,
    });

    const beforePayload: Prisma.InputJsonObject = {
      status: existing.status,
      urgency: existing.urgency,
      assignedPersonnelId: existing.assignedPersonnelId,
      picName: existing.picName,
      projectManagerName: existing.projectManagerName,
      siteManagerName: existing.siteManagerName,
      projectAdminName: existing.projectAdminName,
      rootCauseAnalysis: existing.rootCauseAnalysis,
      correctiveAction: existing.correctiveAction,
      preventiveAction: existing.preventiveAction,
    };

    const nextUrgency = input.urgency ?? existing.urgency;
    const nextPm =
      input.projectManagerName !== undefined ? input.projectManagerName : existing.projectManagerName;
    const nextSm =
      input.siteManagerName !== undefined ? input.siteManagerName : existing.siteManagerName;
    const nextPa =
      input.projectAdminName !== undefined ? input.projectAdminName : existing.projectAdminName;

    const afterPayload: Prisma.InputJsonObject = {
      status: nextStatus,
      urgency: nextUrgency,
      assignedPersonnelId: resolvedPersonnelId,
      picName: resolvedPicName,
      projectManagerName: nextPm,
      siteManagerName: nextSm,
      projectAdminName: nextPa,
      rootCauseAnalysis: nextRca,
      correctiveAction: nextCorrective,
      preventiveAction: nextPreventive,
    };

    await this.db.$transaction(async (tx) => {
      await tx.complaint.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          urgency: nextUrgency,
          assignedPersonnelId: resolvedPersonnelId,
          picName: resolvedPicName,
          projectManagerName: nextPm,
          siteManagerName: nextSm,
          projectAdminName: nextPa,
          rootCauseAnalysis: nextRca,
          correctiveAction: nextCorrective,
          preventiveAction: nextPreventive,
          inProgressAt: nextInProgressAt,
          resolvedAt: nextResolvedAt,
          isRead: true,
          timelineNotes: timeline as unknown as Prisma.InputJsonValue,
        },
      });

      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorName: actor.fullName,
          actorEmail: actor.email,
          module: "COMPLAINT",
          action: isRevisionFromResolved ? "REVISE_COMPLAINT_STATUS" : "UPDATE_COMPLAINT_WORKFLOW",
          targetType: "Complaint",
          targetId: existing.id,
          targetRef: existing.ticketNo,
          reason: input.timelineNote ?? defaultNote,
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

  /**
   * Helper lintas modul (read-only) untuk Lonceng Notifikasi Dashboard (`MOD-07`).
   */
  async listUnreadComplaintNotifications(limit: number = 15) {
    const now = new Date();
    const { unreadCount, rows } = await this.repository.listUnreadForBell(limit);
    return {
      unreadCount,
      items: rows.map((row) => ({
        id: row.id,
        ticketNo: row.ticketNo,
        title: row.title,
        projectName: row.projectNameSnapshot,
        complaintType: row.complaintType,
        urgency: row.urgency,
        status: row.status,
        isBreached:
          (row.status === "OPEN" || row.status === "IN_PROGRESS") &&
          row.slaDueAt.getTime() < now.getTime(),
        submittedAt: row.submittedAt,
        submittedAtWib: formatWibDateTime(row.submittedAt),
      })),
    };
  }

  /**
   * Helper lintas modul untuk menandai notifikasi keluhan sudah dibaca (`MOD-07`).
   */
  async markComplaintsAsRead(complaintId?: string): Promise<number> {
    return this.repository.markAsRead(complaintId);
  }
}
