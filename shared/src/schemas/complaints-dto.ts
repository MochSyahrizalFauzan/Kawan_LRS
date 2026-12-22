import type {
  ComplaintSlaState,
  ComplaintSourceValue,
  ComplaintUrgencyValue,
} from "./complaints-filters.js";
import type { ImportBatchMode, SurveyImportAutoAdjustmentDto } from "./surveys.js";

// =============================================================================
// DTO RESPONSE MOD-04 (`complaints`)
// =============================================================================

export interface ComplaintTimelineEntry {
  readonly timestampWib: string;
  readonly actorName: string;
  readonly action: string;
  readonly fromStatus?: "OPEN" | "IN_PROGRESS" | "RESOLVED" | null;
  readonly toStatus?: "OPEN" | "IN_PROGRESS" | "RESOLVED" | null;
  readonly note: string;
}

export interface ComplaintAttachmentItem {
  readonly id: string;
  readonly originalName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly createdAtWib: string;
}

export interface ComplaintSlaInfo {
  readonly state: ComplaintSlaState;
  readonly slaHours: number;
  readonly slaDueAtWib: string;
  readonly remainingHours: number | null;
  readonly overdueHours: number | null;
  readonly label: string;
}

export interface ComplaintListItem {
  readonly id: string;
  readonly ticketNo: string;
  readonly source: ComplaintSourceValue;
  readonly projectId: string | null;
  readonly projectCode: string | null;
  readonly projectName: string;
  readonly reporterName: string;
  readonly reporterCompany: string | null;
  readonly reporterContact: string | null;
  readonly complaintType: "TEKNIS" | "NON_TEKNIS";
  readonly urgency: ComplaintUrgencyValue;
  readonly title: string;
  readonly description: string;
  readonly status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  readonly sla: ComplaintSlaInfo;
  readonly assignedPersonnelId: string | null;
  readonly picName: string | null;
  readonly hasRcaCapa: boolean;
  readonly attachmentCount: number;
  readonly isRead: boolean;
  readonly submittedAtWib: string;
  readonly periodYear: number;
  readonly periodMonth: number;
  readonly importBatchCode: string | null;
}

export interface ComplaintDetailResponse extends ComplaintListItem {
  readonly projectManagerName: string | null;
  readonly siteManagerName: string | null;
  readonly projectAdminName: string | null;
  readonly rootCauseAnalysis: string | null;
  readonly correctiveAction: string | null;
  readonly preventiveAction: string | null;
  readonly inProgressAtWib: string | null;
  readonly resolvedAtWib: string | null;
  readonly timelineNotes: readonly ComplaintTimelineEntry[];
  readonly attachments: readonly ComplaintAttachmentItem[];
}

export interface ComplaintBoardSummary {
  readonly total: number;
  readonly open: number;
  readonly inProgress: number;
  readonly resolved: number;
  readonly slaOnTrack: number;
  readonly slaNearBreach: number;
  readonly slaBreached: number;
}

export interface ComplaintListResponse {
  readonly items: readonly ComplaintListItem[];
  readonly summary: ComplaintBoardSummary;
  readonly meta: {
    readonly page: number;
    readonly pageSize: number;
    readonly total: number;
    readonly totalPages: number;
  };
}

export interface ComplaintAttachmentDownloadResponse {
  readonly attachmentId: string;
  readonly originalName: string;
  readonly mimeType: string;
  readonly downloadUrl: string;
  readonly expiresInSeconds: number;
}

export interface ComplaintImportPreviewSampleRow {
  readonly sourceRow: number;
  readonly projectName: string;
  readonly complaintType: "TEKNIS" | "NON_TEKNIS";
  readonly status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  readonly urgency: ComplaintUrgencyValue;
  readonly descriptionPreview: string;
  readonly periodLabel: string;
}

export interface ComplaintImportPreviewResponse {
  readonly previewToken: string;
  readonly expiresInSeconds: number;
  readonly fileName: string;
  readonly mode: ImportBatchMode;
  readonly detectedFormat: string;
  readonly primarySheet: string | null;
  readonly totalSourceRows: number;
  readonly validCount: number;
  readonly duplicateCount: number;
  readonly warningCount: number;
  readonly errorCount: number;
  readonly breakdown: Readonly<Record<"OPEN" | "IN_PROGRESS" | "RESOLVED", number>>;
  readonly autoAdjustments: readonly SurveyImportAutoAdjustmentDto[];
  readonly warnings: readonly { readonly row: number; readonly reason: string }[];
  readonly errors: readonly { readonly row: number; readonly reason: string }[];
  readonly sampleRows: readonly ComplaintImportPreviewSampleRow[];
}

export interface ComplaintImportCommitResponse {
  readonly batchId: string;
  readonly batchCode: string;
  readonly mode: ImportBatchMode;
  readonly importedCount: number;
  readonly replacedRecordCount: number;
  readonly replacedBatchCount: number;
}

export interface ComplaintImportBatchItem {
  readonly id: string;
  readonly batchCode: string;
  readonly mode: ImportBatchMode;
  readonly status: "COMMITTED" | "ROLLED_BACK";
  readonly fileName: string;
  readonly totalRows: number;
  readonly importedCount: number;
  readonly duplicateSkipped: number;
  readonly errorCount: number;
  readonly createdByName: string | null;
  readonly createdAtWib: string;
  readonly rolledBackAtWib: string | null;
  readonly rollbackReason: string | null;
}

export interface ComplaintImportBatchListResponse {
  readonly items: readonly ComplaintImportBatchItem[];
}

export interface ComplaintRollbackResponse {
  readonly batchId: string;
  readonly batchCode: string;
  readonly deletedRecordCount: number;
  readonly rolledBackAtWib: string;
}
