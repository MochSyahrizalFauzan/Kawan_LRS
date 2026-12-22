import {
  AUDIT_HARD_LOCKED_PERMISSIONS,
  PERMISSION_KEYS,
  type AuthUserProfile,
  type PermissionKey,
  type RbacRoleListItem,
} from "@kawan-lrs/shared";
import type { Prisma } from "@prisma/client";
import type { RoleWithPermissionsRecord, UserWithRoleRecord } from "../rbac-audit.repository.js";

export const HARD_LOCKED_SET = new Set<string>(AUDIT_HARD_LOCKED_PERMISSIONS);
export const VALID_PERMISSION_SET = new Set<string>(PERMISSION_KEYS);
export const CRITICAL_SUPER_ADMIN_PERMISSIONS: readonly PermissionKey[] = [
  "rbac.roles.manage",
  "rbac.user_override.manage",
];

export class RbacAuditError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "RbacAuditError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface RequestMeta {
  readonly ipAddress?: string | null;
  readonly userAgent?: string | null;
}

export function toUserProfile(record: UserWithRoleRecord): AuthUserProfile {
  return {
    id: record.id,
    username: record.username,
    email: record.email,
    fullName: record.fullName,
    unit: record.unit,
    phone: record.phone,
    isActive: record.isActive,
    isProtected: record.isProtected,
    lastLoginAt: record.lastLoginAt ? record.lastLoginAt.toISOString() : null,
    role: {
      id: record.role.id,
      code: record.role.code,
      name: record.role.name,
      unit: record.role.unit,
      isSystem: record.role.isSystem,
      isInternal: record.role.isInternal,
      isSuperAdmin: record.role.isSuperAdmin,
    },
  };
}

/**
 * Snapshot profil aman untuk `audit_logs` — DIJAMIN tidak pernah menyertakan `passwordHash`.
 */
export function sanitizeUserAuditSnapshot(record: UserWithRoleRecord): Prisma.InputJsonObject {
  return {
    id: record.id,
    username: record.username,
    email: record.email,
    fullName: record.fullName,
    roleId: record.roleId,
    roleCode: record.role.code,
    unit: record.unit,
    phone: record.phone,
    isActive: record.isActive,
    isProtected: record.isProtected,
  };
}

export function toRoleListItem(record: RoleWithPermissionsRecord): RbacRoleListItem {
  const permissionKeys = record.rolePermissions
    .map((rp) => rp.permission.key)
    .filter((k): k is PermissionKey => VALID_PERMISSION_SET.has(k) && !HARD_LOCKED_SET.has(k))
    .sort();

  return {
    id: record.id,
    code: record.code,
    name: record.name,
    unit: record.unit,
    description: record.description,
    isSystem: record.isSystem,
    isInternal: record.isInternal,
    isSuperAdmin: record.isSuperAdmin,
    userCount: record._count.users,
    permissionKeys,
    createdAt: record.createdAt.toISOString(),
  };
}

export function assertNoHardLockedPermissions(keys: readonly string[]): void {
  const blocked = keys.filter((k) => HARD_LOCKED_SET.has(k));
  if (blocked.length > 0) {
    throw new RbacAuditError(
      403,
      "AUDIT_HARD_LOCKED",
      `Izin "${blocked.join(", ")}" terkunci permanen oleh Audit Hard-Lock (ISO 9001/37001) dan tidak dapat diaktifkan.`,
    );
  }
}

export function parseWibDayBound(ymd: string, endOfDay: boolean): Date {
  const suffix = endOfDay ? "T23:59:59.999+07:00" : "T00:00:00.000+07:00";
  return new Date(`${ymd}${suffix}`);
}
