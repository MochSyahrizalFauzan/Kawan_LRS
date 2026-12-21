import type {
  AnalyticsExportFormat,
  AnalyticsExportScope,
  CsiMatrixResponse,
  ExecutiveDashboardResponse,
} from "@kawan-lrs/shared";
import { apiDownloadFile, apiFetch } from "@/lib/api-client";

export interface AnalyticsFilterParams {
  readonly projectId?: string;
  readonly category?: string;
  readonly fromYear?: string;
  readonly fromMonth?: string;
  readonly toYear?: string;
  readonly toMonth?: string;
}

function buildFilterQuery(params: AnalyticsFilterParams): URLSearchParams {
  const qs = new URLSearchParams();
  if (params.projectId && params.projectId !== "all") qs.set("projectId", params.projectId);
  if (params.category && params.category !== "all") qs.set("category", params.category);
  if (params.fromYear) qs.set("fromYear", params.fromYear);
  if (params.fromMonth) qs.set("fromMonth", params.fromMonth);
  if (params.toYear) qs.set("toYear", params.toYear);
  if (params.toMonth) qs.set("toMonth", params.toMonth);
  return qs;
}

export function fetchExecutiveDashboard(
  params: AnalyticsFilterParams = {},
): Promise<ExecutiveDashboardResponse> {
  const qs = buildFilterQuery(params).toString();
  return apiFetch<ExecutiveDashboardResponse>(`/api/analytics/dashboard${qs ? `?${qs}` : ""}`);
}

export function fetchCsiMatrix(params: AnalyticsFilterParams = {}): Promise<CsiMatrixResponse> {
  const qs = buildFilterQuery(params).toString();
  return apiFetch<CsiMatrixResponse>(`/api/analytics/csi-matrix${qs ? `?${qs}` : ""}`);
}

export function downloadAnalyticsReport(
  params: AnalyticsFilterParams,
  format: AnalyticsExportFormat,
  scope: AnalyticsExportScope = "summary",
): Promise<void> {
  const qs = buildFilterQuery(params);
  qs.set("format", format);
  qs.set("scope", scope);
  return apiDownloadFile(`/api/analytics/export?${qs.toString()}`, `KAWAN-LRS-Laporan.${format}`);
}
