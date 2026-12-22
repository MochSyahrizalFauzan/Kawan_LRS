import type {
  CreateUserInput,
  PaginatedResult,
  RbacUserListItem,
  ResetUserPasswordInput,
  UpdateUserInput,
  UserListQuery,
} from "@kawan-lrs/shared";
import {
  assertNotLastSuperAdmin,
  hashPassword,
  revokeAllUserSessions,
  writeAuditLog,
  type ResolvedUserAccess,
} from "../../../core/auth-security/index.js";
import type { RbacAuditRepository, UserWithRoleRecord } from "../rbac-audit.repository.js";
import {
  RbacAuditError,
  sanitizeUserAuditSnapshot,
  toUserProfile,
  type RequestMeta,
} from "./rbac-audit.helpers.js";

export class RbacUsersService {
  constructor(private readonly repository: RbacAuditRepository) {}

  async listUsers(query: UserListQuery): Promise<PaginatedResult<RbacUserListItem>> {
    const skip = (query.page - 1) * query.pageSize;
    const { items, total } = await this.repository.listUsers({
      search: query.search,
      roleId: query.roleId,
      isActive: query.isActive,
      skip,
      take: query.pageSize,
    });

    return {
      items: items.map((u) => ({
        ...toUserProfile(u),
        overrideCount: u._count.permissionOverrides,
        createdAt: u.createdAt.toISOString(),
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  }

  async createUser(
    input: CreateUserInput,
    actor: ResolvedUserAccess,
    meta: RequestMeta = {},
  ): Promise<RbacUserListItem> {
    const role = await this.repository.findRoleById(input.roleId);
    if (!role) {
      throw new RbacAuditError(404, "ROLE_NOT_FOUND", "Peran yang dipilih tidak ditemukan.");
    }
    if (!role.isInternal) {
      throw new RbacAuditError(
        400,
        "INVALID_INTERNAL_ROLE",
        "Akun pengguna internal tidak dapat menggunakan peran non-internal (PUBLIC_CLIENT).",
      );
    }

    const existing = await this.repository.findUserByEmailOrUsername(input.email, input.username);
    if (existing) {
      throw new RbacAuditError(409, "USER_ALREADY_EXISTS", "Email atau username sudah terdaftar.");
    }

    const created = await this.repository.createUser({
      username: input.username,
      email: input.email.toLowerCase(),
      fullName: input.fullName,
      passwordHash: hashPassword(input.password),
      roleId: role.id,
      unit: input.unit ?? role.unit ?? null,
      phone: input.phone ?? null,
      isActive: input.isActive,
      isProtected: false,
    });

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "RBAC",
        action: "CREATE_USER",
        targetType: "User",
        targetId: created.id,
        targetRef: created.username,
        reason: `Pembuatan akun internal baru (${created.role.name}).`,
        afterPayload: sanitizeUserAuditSnapshot(created),
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
      this.repository.prismaClient,
    );

    return {
      ...toUserProfile(created),
      overrideCount: created._count.permissionOverrides,
      createdAt: created.createdAt.toISOString(),
    };
  }

  private async resolveTargetRoleForUpdate(existing: UserWithRoleRecord, nextRoleId?: string) {
    if (!nextRoleId || nextRoleId === existing.roleId) {
      return existing.role;
    }
    const nextRole = await this.repository.findRoleById(nextRoleId);
    if (!nextRole) {
      throw new RbacAuditError(404, "ROLE_NOT_FOUND", "Peran tujuan tidak ditemukan.");
    }
    if (!nextRole.isInternal) {
      throw new RbacAuditError(
        400,
        "INVALID_INTERNAL_ROLE",
        "Akun pengguna internal tidak dapat dipindahkan ke peran non-internal (PUBLIC_CLIENT).",
      );
    }
    await assertNotLastSuperAdmin(
      {
        action: "CHANGE_ROLE",
        targetUserId: existing.id,
        nextRoleIsSuperAdmin: nextRole.isSuperAdmin,
      },
      this.repository.prismaClient,
    );
    return nextRole;
  }

  async updateUser(
    userId: string,
    input: UpdateUserInput,
    actor: ResolvedUserAccess,
    meta: RequestMeta = {},
  ): Promise<RbacUserListItem> {
    const existing = await this.repository.findUserById(userId);
    if (!existing) {
      throw new RbacAuditError(404, "USER_NOT_FOUND", "Akun pengguna tidak ditemukan.");
    }

    const targetRole = await this.resolveTargetRoleForUpdate(existing, input.roleId);

    if (input.isActive === false && existing.isActive) {
      await assertNotLastSuperAdmin(
        { action: "DEACTIVATE_USER", targetUserId: existing.id },
        this.repository.prismaClient,
      );
    }

    if (input.email || input.username) {
      const conflict = await this.repository.findUserByEmailOrUsername(
        input.email ?? existing.email,
        input.username ?? existing.username,
        existing.id,
      );
      if (conflict) {
        throw new RbacAuditError(409, "USER_ALREADY_EXISTS", "Email atau username sudah digunakan akun lain.");
      }
    }

    const updated = await this.repository.updateUser(existing.id, {
      ...(input.username !== undefined ? { username: input.username } : {}),
      ...(input.email !== undefined ? { email: input.email.toLowerCase() } : {}),
      ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
      ...(input.roleId !== undefined ? { roleId: targetRole.id } : {}),
      ...(input.unit !== undefined ? { unit: input.unit } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    });

    if (input.isActive === false) {
      await revokeAllUserSessions(existing.id, this.repository.prismaClient);
    }

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "RBAC",
        action: "UPDATE_USER",
        targetType: "User",
        targetId: updated.id,
        targetRef: updated.username,
        reason: "Pembaruan profil, peran, atau status aktif akun internal.",
        beforePayload: sanitizeUserAuditSnapshot(existing),
        afterPayload: sanitizeUserAuditSnapshot(updated),
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
      this.repository.prismaClient,
    );

    return {
      ...toUserProfile(updated),
      overrideCount: updated._count.permissionOverrides,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async resetUserPassword(
    userId: string,
    input: ResetUserPasswordInput,
    actor: ResolvedUserAccess,
    meta: RequestMeta = {},
  ): Promise<{ ok: true; sessionsRevoked: number }> {
    const existing = await this.repository.findUserById(userId);
    if (!existing) {
      throw new RbacAuditError(404, "USER_NOT_FOUND", "Akun pengguna tidak ditemukan.");
    }

    await this.repository.updateUser(existing.id, {
      passwordHash: hashPassword(input.newPassword),
    });

    const sessionsRevoked = await revokeAllUserSessions(existing.id, this.repository.prismaClient);

    // Keamanan: passwordHash TIDAK PERNAH ditulis ke audit_logs
    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "RBAC",
        action: "RESET_USER_PASSWORD",
        targetType: "User",
        targetId: existing.id,
        targetRef: existing.username,
        reason: "Reset kata sandi akun internal oleh administrator RBAC.",
        afterPayload: {
          userId: existing.id,
          username: existing.username,
          passwordReset: true,
          sessionsRevoked,
        },
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
      this.repository.prismaClient,
    );

    return { ok: true, sessionsRevoked };
  }

  async deleteUser(
    userId: string,
    actor: ResolvedUserAccess,
    meta: RequestMeta = {},
  ): Promise<{ ok: true }> {
    const existing = await this.repository.findUserById(userId);
    if (!existing) {
      throw new RbacAuditError(404, "USER_NOT_FOUND", "Akun pengguna tidak ditemukan.");
    }

    if (existing.id === actor.userId) {
      throw new RbacAuditError(409, "SELF_DELETE_FORBIDDEN", "Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif.");
    }

    await assertNotLastSuperAdmin(
      { action: "DELETE_USER", targetUserId: existing.id },
      this.repository.prismaClient,
    );

    await this.repository.deleteUser(existing.id);

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "RBAC",
        action: "DELETE_USER",
        targetType: "User",
        targetId: existing.id,
        targetRef: existing.username,
        reason: "Penghapusan akun pengguna internal.",
        beforePayload: sanitizeUserAuditSnapshot(existing),
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
      this.repository.prismaClient,
    );

    return { ok: true };
  }
}
