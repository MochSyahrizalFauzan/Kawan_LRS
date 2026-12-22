import { randomBytes } from "node:crypto";
import type {
  ComplaintDetailResponse,
  ComplaintListItem,
  ComplaintSlaInfo,
  ComplaintTimelineEntry,
} from "@kawan-lrs/shared";
import type { Prisma } from "@prisma/client";
import { getWibTimestampParts } from "../../core/auth-security/index.js";
import type { ComplaintsRepository } from "./complaints.repository.js";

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
export const GENERAL_PROJECT_FALLBACK = "Umum / Non-Kontrak";

export function formatWibDateTime(date: Date): string {
  const p = getWibTimestampParts(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hours)}:${pad(p.minutes)} WIB`;
}

export function generateManualTicketNo(now: Date): string {
  const p = getWibTimestampParts(now);
  const pad = (n: number) => String(n).padStart(2, "0");
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `KLH-${p.year}${pad(p.month)}${pad(p.day)}-${suffix}`;
}

export function statusLabelId(status: "OPEN" | "IN_PROGRESS" | "RESOLVED"): string {
  if (status === "RESOLVED") return "Selesai (Resolved)";
  if (status === "IN_PROGRESS") return "Dalam Proses (In Progress)";
  return "Masuk (Open)";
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

export function parseTimelineNotes(raw: Prisma.JsonValue | null): ComplaintTimelineEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: ComplaintTimelineEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    entries.push({
      timestampWib: typeof obj.timestampWib === "string" ? obj.timestampWib : "",
      actorName: typeof obj.actorName === "string" ? obj.actorName : "Sistem",
      action: typeof obj.action === "string" ? obj.action : "UPDATE",
      fromStatus:
        obj.fromStatus === "OPEN" || obj.fromStatus === "IN_PROGRESS" || obj.fromStatus === "RESOLVED"
          ? obj.fromStatus
          : null,
      toStatus:
        obj.toStatus === "OPEN" || obj.toStatus === "IN_PROGRESS" || obj.toStatus === "RESOLVED"
          ? obj.toStatus
          : null,
      note: typeof obj.note === "string" ? obj.note : "",
    });
  }
  return entries;
}

export function toListItemDto(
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

export function toDetailDto(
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
