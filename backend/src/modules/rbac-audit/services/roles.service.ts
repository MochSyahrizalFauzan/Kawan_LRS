import type {
  CreateRoleInput,
  PermissionKey,
  RbacPermissionItem,
  RbacRoleListItem,
  UpdateRoleInput,
  UpdateRolePermissionsInput,
} from "@kawan-lrs/shared";
import {
  assertNotLastSuperAdmin,
  writeAuditLog,
  type ResolvedUserAccess,
} from "../../../core/auth-security/index.js";
import type { RbacAuditRepository } from "../rbac-audit.repository.js";
import {
  assertNoHardLockedPermissions,
  CRITICAL_SUPER_ADMIN_PERMISSIONS,
  HARD_LOCKED_SET,
  RbacAuditError,
  toRoleListItem,
  VALID_PERMISSION_SET,
  type RequestMeta,
} from "./rbac-audit.helpers.js";

export class RbacRolesService {
  constructor(private readonly repository: RbacAuditRepository) {}

  async listPermissions(): Promise<RbacPermissionItem[]> {
    const rows = await this.repository.listPermissions();
    return rows
      .filter((r) => VALID_PERMISSION_SET.has(r.key))
      .map((r) => ({
        id: r.id,
        key: r.key as PermissionKey,
        moduleCode: r.moduleCode,
        label: r.label,
        description: r.description,
        isAuditHardLocked: r.isAuditHardLocked || HARD_LOCKED_SET.has(r.key),
      }));
  }

  async listRoles(): Promise<RbacRoleListItem[]> {
    const rows = await this.repository.listRoles();
    return rows.map(toRoleListItem);
  }

  async createRole(
    input: CreateRoleInput,
    actor: ResolvedUserAccess,
    meta: RequestMeta = {},
  ): Promise<RbacRoleListItem> {
    assertNoHardLockedPermissions(input.permissionKeys);

    const existing = await this.repository.findRoleByCode(input.code);
    if (existing) {
      throw new RbacAuditError(409, "ROLE_CODE_EXISTS", `Kode peran "${input.code}" sudah digunakan.`);
    }

    const perms = await this.repository.findPermissionsByKeys(input.permissionKeys);
    const created = await this.repository.createRoleWithPermissions({
      code: input.code,
      name: input.name,
      unit: input.unit ?? null,
      description: input.description ?? null,
      isInternal: input.isInternal,
      permissionIds: perms.map((p) => p.id),
    });

    const dto = toRoleListItem(created);

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "RBAC",
        action: "CREATE_ROLE",
        targetType: "Role",
        targetId: created.id,
        targetRef: created.code,
        reason: `Pembuatan peran custom "${created.name}".`,
        afterPayload: {
          code: dto.code,
          name: dto.name,
          unit: dto.unit,
          isInternal: dto.isInternal,
          permissionKeys: [...dto.permissionKeys],
        },
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
      this.repository.prismaClient,
    );

    return dto;
  }

  async updateRole(
    roleId: string,
    input: UpdateRoleInput,
    actor: ResolvedUserAccess,
    meta: RequestMeta = {},
  ): Promise<RbacRoleListItem> {
    const existing = await this.repository.findRoleById(roleId);
    if (!existing) {
      throw new RbacAuditError(404, "ROLE_NOT_FOUND", "Peran tidak ditemukan.");
    }

    if (existing.isSuperAdmin && input.isInternal === false) {
      throw new RbacAuditError(409, "ANTI_LOCKOUT_PROTECTED", "Peran Super Admin wajib tetap bersifat internal.");
    }

    const updated = await this.repository.updateRole(existing.id, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.unit !== undefined ? { unit: input.unit } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.isInternal !== undefined && !existing.isSystem ? { isInternal: input.isInternal } : {}),
    });

    const beforeDto = toRoleListItem(existing);
    const afterDto = toRoleListItem(updated);

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "RBAC",
        action: "UPDATE_ROLE",
        targetType: "Role",
        targetId: updated.id,
        targetRef: updated.code,
        reason: `Pembaruan metadata peran "${updated.name}".`,
        beforePayload: { name: beforeDto.name, unit: beforeDto.unit, description: beforeDto.description },
        afterPayload: { name: afterDto.name, unit: afterDto.unit, description: afterDto.description },
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
      this.repository.prismaClient,
    );

    return afterDto;
  }

  async updateRolePermissions(
    roleId: string,
    input: UpdateRolePermissionsInput,
    actor: ResolvedUserAccess,
    meta: RequestMeta = {},
  ): Promise<RbacRoleListItem> {
    assertNoHardLockedPermissions(input.permissionKeys);

    const existing = await this.repository.findRoleById(roleId);
    if (!existing) {
      throw new RbacAuditError(404, "ROLE_NOT_FOUND", "Peran tidak ditemukan.");
    }

    const uniqueKeys = [...new Set(input.permissionKeys)];

    // Proteksi Anti-Lockout: peran Super Admin yang menampung satu-satunya Super Admin aktif
    // tidak boleh kehilangan izin inti tata kelola RBAC (`rbac.roles.manage` / `rbac.user_override.manage`).
    if (existing.isSuperAdmin) {
      const missingCritical = CRITICAL_SUPER_ADMIN_PERMISSIONS.filter((key) => !uniqueKeys.includes(key));
      if (missingCritical.length > 0) {
        await assertNotLastSuperAdmin(
          { action: "DEMOTE_ROLE", targetRoleId: existing.id },
          this.repository.prismaClient,
        );
      }
    }

    const perms = await this.repository.findPermissionsByKeys(uniqueKeys);
    const updated = await this.repository.replaceRolePermissions(
      existing.id,
      perms.map((p) => p.id),
    );

    const beforeDto = toRoleListItem(existing);
    const afterDto = toRoleListItem(updated);

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "RBAC",
        action: "UPDATE_ROLE_PERMISSIONS",
        targetType: "Role",
        targetId: updated.id,
        targetRef: updated.code,
        reason: `Pembaruan matriks izin peran "${updated.name}".`,
        beforePayload: { permissionKeys: [...beforeDto.permissionKeys] },
        afterPayload: { permissionKeys: [...afterDto.permissionKeys] },
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
      this.repository.prismaClient,
    );

    return afterDto;
  }

  async deleteRole(
    roleId: string,
    actor: ResolvedUserAccess,
    meta: RequestMeta = {},
  ): Promise<{ ok: true }> {
    const existing = await this.repository.findRoleById(roleId);
    if (!existing) {
      throw new RbacAuditError(404, "ROLE_NOT_FOUND", "Peran tidak ditemukan.");
    }
    if (existing.isSystem) {
      throw new RbacAuditError(400, "SYSTEM_ROLE_LOCKED", "Peran bawaan sistem tidak dapat dihapus.");
    }
    if (existing._count.users > 0) {
      throw new RbacAuditError(
        409,
        "ROLE_IN_USE",
        `Peran "${existing.name}" masih digunakan oleh ${existing._count.users} akun pengguna.`,
      );
    }

    const beforeDto = toRoleListItem(existing);
    await this.repository.deleteRole(existing.id);

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "RBAC",
        action: "DELETE_ROLE",
        targetType: "Role",
        targetId: existing.id,
        targetRef: existing.code,
        reason: `Penghapusan peran custom "${existing.name}".`,
        beforePayload: {
          code: beforeDto.code,
          name: beforeDto.name,
          permissionKeys: [...beforeDto.permissionKeys],
        },
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
      this.repository.prismaClient,
    );

    return { ok: true };
  }
}
