import type {
  BellNotificationsResponse,
  CreateNotificationRecipientInput,
  EmailLogListResponse,
  MarkNotificationsReadInput,
  NotificationRecipientItem,
  NotificationRecipientListResponse,
  PurgeEmailLogsInput,
  PurgeEmailLogsResponse,
  SendTestEmailInput,
  SendTestEmailResponse,
  SystemSettingsResponse,
  UpdateNotificationRecipientInput,
  UpdateSystemSettingsInput,
} from "@kawan-lrs/shared";
import { apiFetch } from "@/lib/api-client";

export function fetchSystemSettings(): Promise<SystemSettingsResponse> {
  return apiFetch<SystemSettingsResponse>("/api/settings");
}

export function updateSystemSettings(
  input: UpdateSystemSettingsInput,
): Promise<SystemSettingsResponse> {
  return apiFetch<SystemSettingsResponse>("/api/settings", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function fetchNotificationRecipients(): Promise<NotificationRecipientListResponse> {
  return apiFetch<NotificationRecipientListResponse>("/api/settings/recipients");
}

export function createNotificationRecipient(
  input: CreateNotificationRecipientInput,
): Promise<NotificationRecipientItem> {
  return apiFetch<NotificationRecipientItem>("/api/settings/recipients", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateNotificationRecipient(
  id: string,
  input: UpdateNotificationRecipientInput,
): Promise<NotificationRecipientItem> {
  return apiFetch<NotificationRecipientItem>(`/api/settings/recipients/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteNotificationRecipient(id: string): Promise<{ id: string; email: string }> {
  return apiFetch<{ id: string; email: string }>(
    `/api/settings/recipients/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
    },
  );
}

export function sendTestEmail(input: SendTestEmailInput): Promise<SendTestEmailResponse> {
  return apiFetch<SendTestEmailResponse>("/api/settings/email/test", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export interface FetchEmailLogsParams {
  readonly eventType?: string;
  readonly status?: string;
  readonly search?: string;
  readonly page?: number;
  readonly pageSize?: number;
}

export function fetchEmailLogs(params: FetchEmailLogsParams = {}): Promise<EmailLogListResponse> {
  const qs = new URLSearchParams();
  if (params.eventType && params.eventType !== "all") qs.set("eventType", params.eventType);
  if (params.status && params.status !== "all") qs.set("status", params.status);
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<EmailLogListResponse>(`/api/settings/email-logs${suffix}`);
}

export function purgeEmailLogs(input: PurgeEmailLogsInput): Promise<PurgeEmailLogsResponse> {
  return apiFetch<PurgeEmailLogsResponse>("/api/settings/email-logs", {
    method: "DELETE",
    body: JSON.stringify(input),
  });
}

export function fetchBellNotifications(): Promise<BellNotificationsResponse> {
  return apiFetch<BellNotificationsResponse>("/api/settings/notifications/bell");
}

export function markBellNotificationsRead(
  input: MarkNotificationsReadInput,
): Promise<{ updatedCount: number }> {
  return apiFetch<{ updatedCount: number }>("/api/settings/notifications/bell/read", {
    method: "POST",
    body: JSON.stringify(input),
  });
}
