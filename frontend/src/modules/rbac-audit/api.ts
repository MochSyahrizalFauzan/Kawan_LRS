import type {
  AuditLogExportFormat,
  AuditLogListItem,
  CreateRoleInput,
  CreateUserInput,
  PaginatedResult,
  PermissionKey,
  RbacPermissionItem,
  RbacRoleListItem,
  RbacUserListItem,
  UpdateRoleInput,
  UpdateUserInput,
  UpsertUserOverrideInput,
  UserOverridesResponse,
} from "@kawan-lrs/shared";
import { apiDownloadFile, apiFetch } from "@/lib/api-client";

function toQueryString(params: Record<string, string | number | boolean | undefined | null>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== "") {
      qs.set(k, String(v));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : "";
}

export async function fetchPermissions(): Promise<RbacPermissionItem[]> {
  const res = await apiFetch<{ items: RbacPermissionItem[] }>("/api/rbac/permissions");
  return res.items;
}

export async function fetchRoles(): Promise<RbacRoleListItem[]> {
  const res = await apiFetch<{ items: RbacRoleListItem[] }>("/api/rbac/roles");
  return res.items;
}

export async function createRole(input: CreateRoleInput): Promise<RbacRoleListItem> {
  return apiFetch<RbacRoleListItem>("/api/rbac/roles", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateRole(roleId: string, input: UpdateRoleInput): Promise<RbacRoleListItem> {
  return apiFetch<RbacRoleListItem>(`/api/rbac/roles/${roleId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function updateRolePermissions(
  roleId: string,
  permissionKeys: readonly PermissionKey[],
): Promise<RbacRoleListItem> {
  return apiFetch<RbacRoleListItem>(`/api/rbac/roles/${roleId}/permissions`, {
    method: "PUT",
    body: JSON.stringify({ permissionKeys }),
  });
}

export async function deleteRole(roleId: string): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(`/api/rbac/roles/${roleId}`, { method: "DELETE" });
}

export async function fetchUsers(params: {
  search?: string;
  roleId?: string;
  isActive?: "true" | "false" | "";
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResult<RbacUserListItem>> {
  const qs = toQueryString({
    search: params.search,
    roleId: params.roleId,
    isActive: params.isActive || undefined,
    page: params.page ?? 1,
    pageSize: params.pageSize ?? 20,
  });
  return apiFetch<PaginatedResult<RbacUserListItem>>(`/api/rbac/users${qs}`);
}

export async function createUser(input: CreateUserInput): Promise<RbacUserListItem> {
  return apiFetch<RbacUserListItem>("/api/rbac/users", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateUser(userId: string, input: UpdateUserInput): Promise<RbacUserListItem> {
  return apiFetch<RbacUserListItem>(`/api/rbac/users/${userId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function resetUserPassword(userId: string, newPassword: string): Promise<{ ok: true; sessionsRevoked: number }> {
  return apiFetch<{ ok: true; sessionsRevoked: number }>(`/api/rbac/users/${userId}/reset-password`, {
    method: "POST",
    body: JSON.stringify({ newPassword }),
  });
}

export async function deleteUser(userId: string): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(`/api/rbac/users/${userId}`, { method: "DELETE" });
}

export async function fetchUserOverrides(userId: string): Promise<UserOverridesResponse> {
  return apiFetch<UserOverridesResponse>(`/api/rbac/users/${userId}/overrides`);
}

export async function upsertUserOverride(
  userId: string,
  input: UpsertUserOverrideInput,
): Promise<UserOverridesResponse> {
  return apiFetch<UserOverridesResponse>(`/api/rbac/users/${userId}/overrides`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export async function deleteUserOverride(
  userId: string,
  permissionKey: PermissionKey,
): Promise<UserOverridesResponse> {
  return apiFetch<UserOverridesResponse>(
    `/api/rbac/users/${userId}/overrides/${encodeURIComponent(permissionKey)}`,
    { method: "DELETE" },
  );
}

export interface AuditLogFilterParams {
  module?: string;
  action?: string;
  actor?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
}

export async function fetchAuditLogs(params: AuditLogFilterParams): Promise<PaginatedResult<AuditLogListItem>> {
  const qs = toQueryString({
    module: params.module,
    action: params.action,
    actor: params.actor,
    search: params.search,
    dateFrom: params.dateFrom,
    dateTo: params.dateTo,
    page: params.page ?? 1,
    pageSize: params.pageSize ?? 20,
  });
  return apiFetch<PaginatedResult<AuditLogListItem>>(`/api/audit-logs${qs}`);
}

export async function downloadAuditLogsExport(
  params: AuditLogFilterParams,
  format: AuditLogExportFormat,
): Promise<void> {
  const qs = toQueryString({
    module: params.module,
    action: params.action,
    actor: params.actor,
    search: params.search,
    dateFrom: params.dateFrom,
    dateTo: params.dateTo,
    format,
  });
  const ext = format === "xlsx" ? "xlsx" : "csv";
  await apiDownloadFile(`/api/audit-logs/export${qs}`, `KAWAN_LRS_Audit_Trail.${ext}`);
}
