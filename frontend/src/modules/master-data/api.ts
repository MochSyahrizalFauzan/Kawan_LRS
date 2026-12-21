import type {
  CreatePersonnelInput,
  CreateProjectInput,
  PersonnelListItem,
  PersonnelListResponse,
  ProjectListItem,
  ProjectListResponse,
  ProjectStatus,
  UpdatePersonnelInput,
  UpdateProjectInput,
} from "@kawan-lrs/shared";
import { apiFetch } from "@/lib/api-client";

export function fetchProjects(params: {
  search?: string;
  status?: ProjectStatus | "";
  activeOnly?: boolean;
  page?: number;
  pageSize?: number;
} = {}): Promise<ProjectListResponse> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.status) qs.set("status", params.status);
  if (params.activeOnly) qs.set("activeOnly", "true");
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<ProjectListResponse>(`/api/master-data/projects${suffix}`);
}

export function createProject(input: CreateProjectInput): Promise<ProjectListItem> {
  return apiFetch<ProjectListItem>("/api/master-data/projects", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateProject(id: string, input: UpdateProjectInput): Promise<ProjectListItem> {
  return apiFetch<ProjectListItem>(`/api/master-data/projects/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteProject(id: string): Promise<{ deletedId: string }> {
  return apiFetch<{ deletedId: string }>(`/api/master-data/projects/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function fetchPersonnel(params: {
  search?: string;
  isActive?: "" | "true" | "false";
  activeOnly?: boolean;
  page?: number;
  pageSize?: number;
} = {}): Promise<PersonnelListResponse> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.isActive) qs.set("isActive", params.isActive);
  if (params.activeOnly) qs.set("activeOnly", "true");
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<PersonnelListResponse>(`/api/master-data/personnel${suffix}`);
}

export function createPersonnel(input: CreatePersonnelInput): Promise<PersonnelListItem> {
  return apiFetch<PersonnelListItem>("/api/master-data/personnel", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updatePersonnel(id: string, input: UpdatePersonnelInput): Promise<PersonnelListItem> {
  return apiFetch<PersonnelListItem>(`/api/master-data/personnel/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deletePersonnel(id: string): Promise<{ deletedId: string }> {
  return apiFetch<{ deletedId: string }>(`/api/master-data/personnel/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
