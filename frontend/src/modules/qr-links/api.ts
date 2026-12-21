import type {
  CreateQrLinkInput,
  QrComputedStatus,
  QrLinkListItem,
  QrLinkListResponse,
  QrLinkType,
  QrScanLogListResponse,
  QrVisitStatus,
  RevokeQrLinkInput,
} from "@kawan-lrs/shared";
import { apiDownloadFile, apiFetch, apiFetchText } from "@/lib/api-client";

export function fetchQrLinks(params: {
  search?: string;
  type?: QrLinkType | "";
  projectId?: string;
  status?: QrComputedStatus | "";
  page?: number;
  pageSize?: number;
} = {}): Promise<QrLinkListResponse> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.type) qs.set("type", params.type);
  if (params.projectId) qs.set("projectId", params.projectId);
  if (params.status) qs.set("status", params.status);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<QrLinkListResponse>(`/api/qr-links${suffix}`);
}

export function createQrLink(input: CreateQrLinkInput): Promise<QrLinkListItem> {
  return apiFetch<QrLinkListItem>("/api/qr-links", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function revokeQrLink(id: string, input: RevokeQrLinkInput): Promise<QrLinkListItem> {
  return apiFetch<QrLinkListItem>(`/api/qr-links/${encodeURIComponent(id)}/revoke`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function deleteQrLink(id: string): Promise<{ deletedId: string }> {
  return apiFetch<{ deletedId: string }>(`/api/qr-links/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function fetchQrScanLogs(
  id: string,
  params: { status?: QrVisitStatus | ""; page?: number; pageSize?: number } = {},
): Promise<QrScanLogListResponse> {
  const qs = new URLSearchParams();
  if (params.status) qs.set("status", params.status);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<QrScanLogListResponse>(`/api/qr-links/${encodeURIComponent(id)}/logs${suffix}`);
}

export function fetchQrSvg(id: string): Promise<string> {
  return apiFetchText(`/api/qr-links/${encodeURIComponent(id)}/qr-svg`);
}

export function downloadQrCardPng(id: string, shortCode: string): Promise<void> {
  return apiDownloadFile(
    `/api/qr-links/${encodeURIComponent(id)}/card-png`,
    `KAWAN-LRS-QR-${shortCode}.png`,
  );
}
