import type { PermissionKey, UpsertUserOverrideInput, UserOverridesResponse } from "@kawan-lrs/shared";
import {
  assertNotLastSuperAdmin,
  resolveUserPermissions,
  writeAuditLog,
  type ResolvedUserAccess,
} from "../../../core/auth-security/index.js";
import type { RbacAuditRepository } from "../rbac-audit.repository.js";
import {
  assertNoHardLockedPermissions,
  RbacAuditError,
  toRoleListItem,
  toUserProfile,
  VALID_PERMISSION_SET,
  type RequestMeta,
} from "./rbac-audit.helpers.js";

export class RbacOverridesService {
  constructor(private readonly repository: RbacAuditRepository) {}

  async getUserOverrides(userId: string): Promise<UserOverridesResponse> {
    const user = await this.repository.findUserById(userId);
    if (!user) {
      throw new RbacAuditError(404, "USER_NOT_FOUND", "Akun pengguna tidak ditemukan.");
    }

    const role = await this.repository.findRoleById(user.roleId);
    const rolePermissions = role ? toRoleListItem(role).permissionKeys : [];
    const overrides = await this.repository.listUserOverrides(user.id);
    const resolved = await resolveUserPermissions(user.id, this.repository.prismaClient);

    return {
      user: toUserProfile(user),
      rolePermissions,
      overrides: overrides
        .filter((o) => VALID_PERMISSION_SET.has(o.permission.key))
        .map((o) => ({
          id: o.id,
          permissionKey: o.permission.key as PermissionKey,
          moduleCode: o.permission.moduleCode,
          label: o.permission.label,
          allowed: o.allowed,
          reason: o.reason,
          updatedAt: o.updatedAt.toISOString(),
        })),
      effectivePermissions: resolved ? [...resolved.permissions].sort() : [],
    };
  }

  async upsertUserOverride(
    userId: string,
    input: UpsertUserOverrideInput,
    actor: ResolvedUserAccess,
    meta: RequestMeta = {},
  ): Promise<UserOverridesResponse> {
    assertNoHardLockedPermissions([input.permissionKey]);

    const user = await this.repository.findUserById(userId);
    if (!user) {
      throw new RbacAuditError(404, "USER_NOT_FOUND", "Akun pengguna tidak ditemukan.");
    }

    if (!input.allowed) {
      await assertNotLastSuperAdmin(
        {
          action: "REVOKE_RBAC_PERMISSION",
          targetUserId: user.id,
          revokedPermissionKey: input.permissionKey,
        },
        this.repository.prismaClient,
      );
    }

    const perm = await this.repository.findPermissionByKey(input.permissionKey);
    if (!perm) {
      throw new RbacAuditError(404, "PERMISSION_NOT_FOUND", `Permission "${input.permissionKey}" tidak ditemukan.`);
    }

    const previous = await this.repository.findUserOverride(user.id, perm.id);
    const saved = await this.repository.upsertUserOverride({
      userId: user.id,
      permissionId: perm.id,
      allowed: input.allowed,
      reason: input.reason ?? null,
      grantedById: actor.userId,
    });

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "RBAC",
        action: "UPSERT_USER_OVERRIDE",
        targetType: "UserPermissionOverride",
        targetId: saved.id,
        targetRef: `${user.username}:${perm.key}`,
        reason: input.reason ?? `Override izin "${perm.key}" menjadi ${input.allowed ? "ALLOW" : "DENY"}.`,
        beforePayload: previous ? { permissionKey: perm.key, allowed: previous.allowed, reason: previous.reason } : null,
        afterPayload: { permissionKey: perm.key, allowed: saved.allowed, reason: saved.reason },
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
      this.repository.prismaClient,
    );

    return this.getUserOverrides(user.id);
  }

  async deleteUserOverride(
    userId: string,
    permissionKey: string,
    actor: ResolvedUserAccess,
    meta: RequestMeta = {},
  ): Promise<UserOverridesResponse> {
    const user = await this.repository.findUserById(userId);
    if (!user) {
      throw new RbacAuditError(404, "USER_NOT_FOUND", "Akun pengguna tidak ditemukan.");
    }

    const perm = await this.repository.findPermissionByKey(permissionKey);
    if (!perm) {
      throw new RbacAuditError(404, "PERMISSION_NOT_FOUND", `Permission "${permissionKey}" tidak ditemukan.`);
    }

    const previous = await this.repository.findUserOverride(user.id, perm.id);
    if (previous) {
      await this.repository.deleteUserOverride(user.id, perm.id);

      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorName: actor.fullName,
          actorEmail: actor.email,
          module: "RBAC",
          action: "DELETE_USER_OVERRIDE",
          targetType: "UserPermissionOverride",
          targetId: previous.id,
          targetRef: `${user.username}:${perm.key}`,
          reason: `Penghapusan override izin "${perm.key}" (kembali ke default peran).`,
          beforePayload: { permissionKey: perm.key, allowed: previous.allowed, reason: previous.reason },
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
        },
        this.repository.prismaClient,
      );
    }

    return this.getUserOverrides(user.id);
  }
}
