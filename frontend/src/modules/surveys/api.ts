import type {
  CommitSurveyImportInput,
  ImportBatchMode,
  ProjectProgressResponse,
  SurveyDetailResponse,
  SurveyImportBatchListResponse,
  SurveyImportCommitResponse,
  SurveyImportPreviewResponse,
  SurveyListResponse,
  SurveyRollbackResponse,
  UpdateSurveyMetadataInput,
} from "@kawan-lrs/shared";
import { apiDownloadFile, apiFetch } from "@/lib/api-client";

export interface FetchSurveysParams {
  readonly search?: string;
  readonly projectId?: string;
  readonly category?: string;
  readonly source?: string;
  readonly onlyLowScore?: boolean;
  readonly fromYear?: string;
  readonly fromMonth?: string;
  readonly toYear?: string;
  readonly toMonth?: string;
  readonly page?: number;
  readonly pageSize?: number;
}

export function fetchSurveys(params: FetchSurveysParams = {}): Promise<SurveyListResponse> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.projectId && params.projectId !== "all") qs.set("projectId", params.projectId);
  if (params.category && params.category !== "all") qs.set("category", params.category);
  if (params.source) qs.set("source", params.source);
  if (params.onlyLowScore) qs.set("onlyLowScore", "true");
  if (params.fromYear) qs.set("fromYear", params.fromYear);
  if (params.fromMonth) qs.set("fromMonth", params.fromMonth);
  if (params.toYear) qs.set("toYear", params.toYear);
  if (params.toMonth) qs.set("toMonth", params.toMonth);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<SurveyListResponse>(`/api/surveys${suffix}`);
}

export function fetchSurveyDetail(id: string): Promise<SurveyDetailResponse> {
  return apiFetch<SurveyDetailResponse>(`/api/surveys/${encodeURIComponent(id)}`);
}

export function updateSurveyMetadata(
  id: string,
  input: UpdateSurveyMetadataInput,
): Promise<SurveyDetailResponse> {
  return apiFetch<SurveyDetailResponse>(`/api/surveys/${encodeURIComponent(id)}/metadata`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function fetchProjectProgress(): Promise<ProjectProgressResponse> {
  return apiFetch<ProjectProgressResponse>("/api/surveys/project-progress");
}

export function downloadSurveyImportTemplate(): Promise<void> {
  return apiDownloadFile("/api/surveys/import/template", "Template-Import-Survei-KAWAN-LRS.xlsx");
}

export function previewSurveyImport(
  file: File,
  mode: ImportBatchMode,
): Promise<SurveyImportPreviewResponse> {
  const fd = new FormData();
  fd.set("mode", mode);
  fd.append("file", file, file.name);
  return apiFetch<SurveyImportPreviewResponse>("/api/surveys/import/preview", {
    method: "POST",
    body: fd,
  });
}

export function commitSurveyImport(
  input: CommitSurveyImportInput,
): Promise<SurveyImportCommitResponse> {
  return apiFetch<SurveyImportCommitResponse>("/api/surveys/import/commit", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function fetchSurveyImportBatches(): Promise<SurveyImportBatchListResponse> {
  return apiFetch<SurveyImportBatchListResponse>("/api/surveys/import/batches");
}

export function rollbackSurveyImportBatch(
  batchId: string,
  reason: string,
): Promise<SurveyRollbackResponse> {
  return apiFetch<SurveyRollbackResponse>(
    `/api/surveys/import/batches/${encodeURIComponent(batchId)}/rollback`,
    {
      method: "POST",
      body: JSON.stringify({ reason }),
    },
  );
}
