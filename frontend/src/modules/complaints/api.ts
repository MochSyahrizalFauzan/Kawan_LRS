import type {
  CommitComplaintImportInput,
  ComplaintAttachmentDownloadResponse,
  ComplaintDetailResponse,
  ComplaintExportFormat,
  ComplaintImportBatchListResponse,
  ComplaintImportCommitResponse,
  ComplaintImportPreviewResponse,
  ComplaintListResponse,
  ComplaintRollbackResponse,
  ImportBatchMode,
  PersonnelListResponse,
  ProjectListResponse,
  UpdateComplaintWorkflowInput,
} from "@kawan-lrs/shared";
import { apiDownloadFile, apiFetch } from "@/lib/api-client";

export interface FetchComplaintsParams {
  readonly search?: string;
  readonly projectId?: string;
  readonly complaintType?: string;
  readonly status?: string;
  readonly urgency?: string;
  readonly slaState?: string;
  readonly fromYear?: string;
  readonly fromMonth?: string;
  readonly toYear?: string;
  readonly toMonth?: string;
  readonly page?: number;
  readonly pageSize?: number;
}

function buildComplaintQuery(params: FetchComplaintsParams): URLSearchParams {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.projectId && params.projectId !== "all") qs.set("projectId", params.projectId);
  if (params.complaintType && params.complaintType !== "all") qs.set("complaintType", params.complaintType);
  if (params.status && params.status !== "all") qs.set("status", params.status);
  if (params.urgency && params.urgency !== "all") qs.set("urgency", params.urgency);
  if (params.slaState && params.slaState !== "ALL") qs.set("slaState", params.slaState);
  if (params.fromYear) qs.set("fromYear", params.fromYear);
  if (params.fromMonth) qs.set("fromMonth", params.fromMonth);
  if (params.toYear) qs.set("toYear", params.toYear);
  if (params.toMonth) qs.set("toMonth", params.toMonth);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));
  return qs;
}

export function fetchComplaints(params: FetchComplaintsParams = {}): Promise<ComplaintListResponse> {
  const qs = buildComplaintQuery(params);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<ComplaintListResponse>(`/api/complaints${suffix}`);
}

export function fetchComplaintDetail(id: string): Promise<ComplaintDetailResponse> {
  return apiFetch<ComplaintDetailResponse>(`/api/complaints/${encodeURIComponent(id)}`);
}

export function fetchAttachmentDownloadUrl(
  complaintId: string,
  attachmentId: string,
): Promise<ComplaintAttachmentDownloadResponse> {
  return apiFetch<ComplaintAttachmentDownloadResponse>(
    `/api/complaints/${encodeURIComponent(complaintId)}/attachments/${encodeURIComponent(attachmentId)}/download`,
  );
}

export function createManualComplaint(formData: FormData): Promise<ComplaintDetailResponse> {
  return apiFetch<ComplaintDetailResponse>("/api/complaints", {
    method: "POST",
    body: formData,
  });
}

export function updateComplaintWorkflow(
  id: string,
  input: UpdateComplaintWorkflowInput,
): Promise<ComplaintDetailResponse> {
  return apiFetch<ComplaintDetailResponse>(`/api/complaints/${encodeURIComponent(id)}/workflow`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteComplaint(id: string): Promise<{ id: string; ticketNo: string }> {
  return apiFetch<{ id: string; ticketNo: string }>(`/api/complaints/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function exportComplaintsReport(
  format: ComplaintExportFormat,
  params: FetchComplaintsParams = {},
): Promise<void> {
  const qs = buildComplaintQuery(params);
  qs.set("format", format);
  return apiDownloadFile(
    `/api/complaints/export?${qs.toString()}`,
    `Rekap-Keluhan-KAWAN-LRS.${format}`,
  );
}

export function downloadComplaintImportTemplate(): Promise<void> {
  return apiDownloadFile(
    "/api/complaints/import/template",
    "Template-Import-Keluhan-KAWAN-LRS.xlsx",
  );
}

export function previewComplaintImport(
  file: File,
  mode: ImportBatchMode,
): Promise<ComplaintImportPreviewResponse> {
  const fd = new FormData();
  fd.set("mode", mode);
  fd.append("file", file, file.name);
  return apiFetch<ComplaintImportPreviewResponse>("/api/complaints/import/preview", {
    method: "POST",
    body: fd,
  });
}

export function commitComplaintImport(
  input: CommitComplaintImportInput,
): Promise<ComplaintImportCommitResponse> {
  return apiFetch<ComplaintImportCommitResponse>("/api/complaints/import/commit", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function fetchComplaintImportBatches(): Promise<ComplaintImportBatchListResponse> {
  return apiFetch<ComplaintImportBatchListResponse>("/api/complaints/import/batches");
}

export function rollbackComplaintImportBatch(
  batchId: string,
  reason: string,
): Promise<ComplaintRollbackResponse> {
  return apiFetch<ComplaintRollbackResponse>(
    `/api/complaints/import/batches/${encodeURIComponent(batchId)}/rollback`,
    {
      method: "POST",
      body: JSON.stringify({ reason }),
    },
  );
}

export function fetchActiveProjectsForDropdown(): Promise<ProjectListResponse> {
  return apiFetch<ProjectListResponse>("/api/master-data/projects?activeOnly=true&pageSize=100");
}

export function fetchActivePersonnelForDropdown(): Promise<PersonnelListResponse> {
  return apiFetch<PersonnelListResponse>("/api/master-data/personnel?activeOnly=true&pageSize=100");
}
