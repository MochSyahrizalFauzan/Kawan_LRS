import type {
  ComplaintTimelineEntry,
  UpdateComplaintWorkflowInput,
} from "@kawan-lrs/shared";
import type { Prisma } from "@prisma/client";
import { MasterDataError, type MasterDataService } from "../master-data/master-data.service.js";
import type { ComplaintsRepository } from "./complaints.repository.js";
import {
  ComplaintsError,
  formatWibDateTime,
  GENERAL_PROJECT_FALLBACK,
  parseTimelineNotes,
  statusLabelId,
  type ComplaintsActorContext,
} from "./complaint-sla.js";

type ExistingComplaint = NonNullable<Awaited<ReturnType<ComplaintsRepository["findComplaintById"]>>>;

export async function resolveManualProject(
  masterDataService: MasterDataService,
  projectId: string | null | undefined,
  projectNameManual: string | null | undefined,
): Promise<{ projectId: string | null; projectCodeSnapshot: string | null; projectNameSnapshot: string }> {
  if (!projectId) {
    return {
      projectId: null,
      projectCodeSnapshot: null,
      projectNameSnapshot: projectNameManual?.trim() || GENERAL_PROJECT_FALLBACK,
    };
  }

  try {
    const project = await masterDataService.getProjectById(projectId);
    if (!project) {
      throw new ComplaintsError(404, "PROJECT_NOT_FOUND", "Proyek yang dipilih tidak ditemukan.");
    }
    return {
      projectId: project.id,
      projectCodeSnapshot: project.code,
      projectNameSnapshot: project.name,
    };
  } catch (err) {
    if (err instanceof MasterDataError && err.status === 404) {
      throw new ComplaintsError(404, "PROJECT_NOT_FOUND", "Proyek yang dipilih tidak ditemukan.");
    }
    throw err;
  }
}

export async function resolvePersonnelById(
  masterDataService: MasterDataService,
  personnelId: string,
  notFoundMessage: string,
): Promise<{ id: string; name: string }> {
  try {
    const personnel = await masterDataService.getPersonnelById(personnelId);
    if (!personnel) {
      throw new ComplaintsError(404, "PERSONNEL_NOT_FOUND", notFoundMessage);
    }
    return { id: personnel.id, name: personnel.name };
  } catch (err) {
    if (err instanceof MasterDataError && err.status === 404) {
      throw new ComplaintsError(404, "PERSONNEL_NOT_FOUND", notFoundMessage);
    }
    throw err;
  }
}

/**
 * Guard kualitas ISO: status RESOLVED mensyaratkan RCA + minimal satu Tindakan Koreksi atau CAPA.
 */
export function assertRcaCapaForResolution(params: {
  readonly nextStatus: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  readonly rootCauseAnalysis: string | null;
  readonly correctiveAction: string | null;
  readonly preventiveAction: string | null;
}): void {
  if (params.nextStatus !== "RESOLVED") return;

  const hasRca = Boolean(params.rootCauseAnalysis && params.rootCauseAnalysis.trim().length > 0);
  const hasAction = Boolean(
    (params.correctiveAction && params.correctiveAction.trim().length > 0) ||
      (params.preventiveAction && params.preventiveAction.trim().length > 0),
  );
  if (!hasRca || !hasAction) {
    throw new ComplaintsError(
      400,
      "RCA_CAPA_REQUIRED",
      "Analisa Penyebab (RCA) serta minimal satu Tindakan Koreksi atau Pencegahan (CAPA) wajib diisi sebelum menandai tiket Selesai.",
    );
  }
}

export function computeWorkflowTransition(params: {
  readonly existing: ExistingComplaint;
  readonly nextStatus: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  readonly timelineNote: string | null | undefined;
  readonly actor: ComplaintsActorContext;
  readonly now: Date;
}): {
  readonly nextInProgressAt: Date | null;
  readonly nextResolvedAt: Date | null;
  readonly timeline: ComplaintTimelineEntry[];
  readonly auditAction: string;
  readonly reason: string;
} {
  const { existing, nextStatus, actor, now } = params;
  let nextInProgressAt = existing.inProgressAt;
  let nextResolvedAt = existing.resolvedAt;

  if (nextStatus === "IN_PROGRESS") {
    nextInProgressAt = nextInProgressAt ?? now;
    if (existing.status === "RESOLVED") nextResolvedAt = null;
  } else if (nextStatus === "RESOLVED") {
    nextInProgressAt = nextInProgressAt ?? now;
    if (existing.status !== "RESOLVED" || !nextResolvedAt) nextResolvedAt = now;
  } else if (nextStatus === "OPEN" && existing.status === "RESOLVED") {
    nextResolvedAt = null;
  }

  const statusChanged = nextStatus !== existing.status;
  const isRevisionFromResolved = existing.status === "RESOLVED" && nextStatus !== "RESOLVED";
  const defaultNote = isRevisionFromResolved
    ? `Status direvisi dari ${statusLabelId(existing.status)} ke ${statusLabelId(nextStatus)}.`
    : statusChanged
      ? `Status diubah dari ${statusLabelId(existing.status)} menjadi ${statusLabelId(nextStatus)}.`
      : "Pembaruan penugasan PIC / analisa RCA & CAPA.";

  const reason = params.timelineNote ?? defaultNote;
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
    note: reason,
  });

  return {
    nextInProgressAt,
    nextResolvedAt,
    timeline,
    auditAction: isRevisionFromResolved ? "REVISE_COMPLAINT_STATUS" : "UPDATE_COMPLAINT_WORKFLOW",
    reason,
  };
}

export function buildWorkflowAuditPayloads(
  existing: ExistingComplaint,
  input: UpdateComplaintWorkflowInput,
  resolved: {
    readonly status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
    readonly assignedPersonnelId: string | null;
    readonly picName: string | null;
  },
): {
  readonly beforePayload: Prisma.InputJsonObject;
  readonly afterPayload: Prisma.InputJsonObject;
  readonly nextFields: {
    readonly urgency: ExistingComplaint["urgency"];
    readonly projectManagerName: string | null;
    readonly siteManagerName: string | null;
    readonly projectAdminName: string | null;
    readonly rootCauseAnalysis: string | null;
    readonly correctiveAction: string | null;
    readonly preventiveAction: string | null;
  };
} {
  const nextFields = {
    urgency: input.urgency ?? existing.urgency,
    projectManagerName:
      input.projectManagerName !== undefined ? input.projectManagerName : existing.projectManagerName,
    siteManagerName:
      input.siteManagerName !== undefined ? input.siteManagerName : existing.siteManagerName,
    projectAdminName:
      input.projectAdminName !== undefined ? input.projectAdminName : existing.projectAdminName,
    rootCauseAnalysis:
      input.rootCauseAnalysis !== undefined ? input.rootCauseAnalysis : existing.rootCauseAnalysis,
    correctiveAction:
      input.correctiveAction !== undefined ? input.correctiveAction : existing.correctiveAction,
    preventiveAction:
      input.preventiveAction !== undefined ? input.preventiveAction : existing.preventiveAction,
  };

  return {
    beforePayload: {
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
    },
    afterPayload: {
      status: resolved.status,
      assignedPersonnelId: resolved.assignedPersonnelId,
      picName: resolved.picName,
      ...nextFields,
    },
    nextFields,
  };
}
