import {
  AUDIT_HARD_LOCKED_PERMISSIONS,
  PERMISSION_KEYS,
  type AuditLogExportFormat,
  type AuditLogListItem,
  type AuditLogQuery,
  type AuthSessionResponse,
  type AuthUserProfile,
  type CreateRoleInput,
  type CreateUserInput,
  type PaginatedResult,
  type PermissionKey,
  type RbacPermissionItem,
  type RbacRoleListItem,
  type RbacUserListItem,
  type ResetUserPasswordInput,
  type UpdateRoleInput,
  type UpdateRolePermissionsInput,
  type UpdateUserInput,
  type UpsertUserOverrideInput,
  type UserListQuery,
  type UserOverridesResponse,
  type LoginRequest,
} from "@kawan-lrs/shared";
import type { Prisma } from "@prisma/client";
import {
  AuthSecurityError,
  assertNotLastSuperAdmin,
  getWibTimestampParts,
  hashPassword,
  issueSessionTokens,
  resolveUserPermissions,
  revokeAllUserSessions,
  revokeRefreshToken,
  rotateRefreshToken,
  verifyPassword,
  writeAuditLog,
  type IssuedSessionTokens,
  type ResolvedUserAccess,
} from "../../core/auth-security/index.js";
import { exportAuditLogsToCsv, exportAuditLogsToXlsx } from "../../core/excel-report/index.js";
import {
  RbacAuditRepository,
  type RoleWithPermissionsRecord,
  type UserWithRoleRecord,
} from "./rbac-audit.repository.js";

const HARD_LOCKED_SET = new Set<string>(AUDIT_HARD_LOCKED_PERMISSIONS);
const VALID_PERMISSION_SET = new Set<string>(PERMISSION_KEYS);
const CRITICAL_SUPER_ADMIN_PERMISSIONS: readonly PermissionKey[] = [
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

function toUserProfile(record: UserWithRoleRecord): AuthUserProfile {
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
function sanitizeUserAuditSnapshot(record: UserWithRoleRecord): Prisma.InputJsonObject {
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

function toRoleListItem(record: RoleWithPermissionsRecord): RbacRoleListItem {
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

function assertNoHardLockedPermissions(keys: readonly string[]): void {
  const blocked = keys.filter((k) => HARD_LOCKED_SET.has(k));
  if (blocked.length > 0) {
    throw new RbacAuditError(
      403,
      "AUDIT_HARD_LOCKED",
      `Izin "${blocked.join(", ")}" terkunci permanen oleh Audit Hard-Lock (ISO 9001/37001) dan tidak dapat diaktifkan.`,
    );
  }
}

function parseWibDayBound(ymd: string, endOfDay: boolean): Date {
  const suffix = endOfDay ? "T23:59:59.999+07:00" : "T00:00:00.000+07:00";
  return new Date(`${ymd}${suffix}`);
}

/**
 * MOD-08 Service — Autentikasi Admin (`/api/auth/*`), User Provisioning,
 * 5 peran + peran custom, 31 permission key, Override per user,
 * Audit Hard-Lock (`survey.delete`), Anti-Lockout, dan Audit Trail Global Read-Only.
 */
export class RbacAuditService {
  constructor(private readonly repository: RbacAuditRepository = new RbacAuditRepository()) {}

  getModuleMetadata(): { moduleCode: string; status: "implemented" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "implemented",
    };
  }

  // ===========================================================================
  // Autentikasi Admin (/api/auth/*)
  // ===========================================================================

  async login(
    input: LoginRequest,
    meta: RequestMeta = {},
  ): Promise<{ tokens: IssuedSessionTokens; session: AuthSessionResponse }> {
    const user = await this.repository.findUserByIdentifier(input.identifier);
    if (!user || !verifyPassword(input.password, user.passwordHash)) {
      throw new AuthSecurityError(401, "INVALID_CREDENTIALS", "Email/username atau kata sandi salah.");
    }

    if (!user.isActive) {
      throw new AuthSecurityError(401, "USER_INACTIVE", "Akun Anda sedang dinonaktifkan. Hubungi Super Admin (Dep. SI).");
    }

    if (!user.role.isInternal) {
      throw new AuthSecurityError(
        403,
        "NON_INTERNAL_ROLE",
        "Peran akun ini bukan peran internal dan tidak diizinkan masuk ke Portal Admin.",
      );
    }

    const tokens = await issueSessionTokens(
      {
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          roleCode: user.role.code,
          isSuperAdmin: user.role.isSuperAdmin,
        },
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
      this.repository.prismaClient,
    );

    const now = new Date();
    await this.repository.updateLastLoginAt(user.id, now);

    const resolved = await resolveUserPermissions(user.id, this.repository.prismaClient);
    const permissions = resolved ? [...resolved.permissions] : [];

    await writeAuditLog(
      {
        actorUserId: user.id,
        actorName: user.fullName,
        actorEmail: user.email,
        module: "SECURITY",
        action: "USER_LOGIN",
        targetType: "User",
        targetId: user.id,
        targetRef: user.username,
        reason: `Login Portal Internal (${user.role.name}).`,
        afterPayload: {
          roleCode: user.role.code,
          loginAtWib: getWibTimestampParts(now).isoWib,
        },
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
      this.repository.prismaClient,
    );

    return {
      tokens,
      session: {
        user: {
          ...toUserProfile(user),
          lastLoginAt: now.toISOString(),
        },
        permissions,
      },
    };
  }

  async refresh(
    rawRefreshToken: string,
    meta: RequestMeta = {},
  ): Promise<{ tokens: IssuedSessionTokens; session: AuthSessionResponse }> {
    const rotated = await rotateRefreshToken(
      {
        rawRefreshToken,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
      this.repository.prismaClient,
    );

    const session = await this.getSessionByUserId(rotated.user.id);
    if (!session) {
      throw new AuthSecurityError(401, "UNAUTHORIZED", "Akun pengguna tidak ditemukan.");
    }
    if (!session.user.role.isInternal) {
      throw new AuthSecurityError(403, "NON_INTERNAL_ROLE", "Akses portal internal ditolak untuk peran non-internal.");
    }

    return {
      tokens: {
        accessToken: rotated.accessToken,
        refreshToken: rotated.refreshToken,
        familyId: rotated.familyId,
        refreshExpiresAt: rotated.refreshExpiresAt,
      },
      session,
    };
  }

  async logout(
    rawRefreshToken: string | undefined,
    actor: ResolvedUserAccess | undefined,
    meta: RequestMeta = {},
  ): Promise<void> {
    if (rawRefreshToken) {
      await revokeRefreshToken(rawRefreshToken, this.repository.prismaClient);
    }

    if (actor) {
      await writeAuditLog(
        {
          actorUserId: actor.userId,
          actorName: actor.fullName,
          actorEmail: actor.email,
          module: "SECURITY",
          action: "USER_LOGOUT",
          targetType: "User",
          targetId: actor.userId,
          targetRef: actor.username,
          reason: "Pengguna keluar dari Portal Internal.",
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
        },
        this.repository.prismaClient,
      );
    }
  }

  async getSessionByUserId(userId: string): Promise<AuthSessionResponse | null> {
    const user = await this.repository.findUserById(userId);
    if (!user || !user.isActive) {
      return null;
    }
    const resolved = await resolveUserPermissions(user.id, this.repository.prismaClient);
    if (!resolved) {
      return null;
    }

    return {
      user: toUserProfile(user),
      permissions: [...resolved.permissions],
    };
  }

  // ===========================================================================
  // MOD-08: User Provisioning
  // ===========================================================================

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

    let targetRole = existing.role;
    if (input.roleId && input.roleId !== existing.roleId) {
      const nextRole = await this.repository.findRoleById(input.roleId);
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
      targetRole = nextRole;
    }

    if (input.isActive === false && existing.isActive) {
      await assertNotLastSuperAdmin(
        {
          action: "DEACTIVATE_USER",
          targetUserId: existing.id,
        },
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
      {
        action: "DELETE_USER",
        targetUserId: existing.id,
      },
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

  // ===========================================================================
  // MOD-08: Roles & 31-Permission Matrix
  // ===========================================================================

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
          {
            action: "DEMOTE_ROLE",
            targetRoleId: existing.id,
          },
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

  // ===========================================================================
  // MOD-08: Per-User Permission Overrides
  // ===========================================================================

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

  // ===========================================================================
  // MOD-08: Audit Trail Global (Read-Only + Export CSV/XLSX)
  // ===========================================================================

  async listAuditLogs(query: AuditLogQuery): Promise<PaginatedResult<AuditLogListItem>> {
    const where = this.repository.buildAuditLogWhere({
      module: query.module,
      action: query.action,
      actor: query.actor,
      search: query.search,
      dateFrom: query.dateFrom ? parseWibDayBound(query.dateFrom, false) : undefined,
      dateTo: query.dateTo ? parseWibDayBound(query.dateTo, true) : undefined,
    });

    const skip = (query.page - 1) * query.pageSize;
    const { items, total } = await this.repository.listAuditLogs({
      where,
      skip,
      take: query.pageSize,
    });

    return {
      items: items.map((row) => ({
        id: row.id,
        actorUserId: row.actorUserId,
        actorName: row.actorName,
        actorEmail: row.actorEmail,
        module: row.module,
        action: row.action,
        targetType: row.targetType,
        targetId: row.targetId,
        targetRef: row.targetRef,
        reason: row.reason,
        beforePayload: row.beforePayload,
        afterPayload: row.afterPayload,
        ipAddress: row.ipAddress,
        userAgent: row.userAgent,
        createdAt: row.createdAt.toISOString(),
        timestampWib: getWibTimestampParts(row.createdAt).isoWib,
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  }

  async exportAuditLogs(
    query: AuditLogQuery,
    format: AuditLogExportFormat,
    actor: ResolvedUserAccess,
    meta: RequestMeta = {},
  ): Promise<{ buffer: Buffer; contentType: string; fileName: string; rowCount: number }> {
    const where = this.repository.buildAuditLogWhere({
      module: query.module,
      action: query.action,
      actor: query.actor,
      search: query.search,
      dateFrom: query.dateFrom ? parseWibDayBound(query.dateFrom, false) : undefined,
      dateTo: query.dateTo ? parseWibDayBound(query.dateTo, true) : undefined,
    });

    const rows = await this.repository.listAuditLogsForExport(where);
    const wib = getWibTimestampParts(new Date());
    const pad = (n: number) => String(n).padStart(2, "0");
    const stamp = `${wib.year}${pad(wib.month)}${pad(wib.day)}-${pad(wib.hours)}${pad(wib.minutes)}`;

    let buffer: Buffer;
    let contentType: string;
    let fileName: string;

    if (format === "xlsx") {
      buffer = await exportAuditLogsToXlsx(rows);
      contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      fileName = `KAWAN_LRS_Audit_Trail_${stamp}.xlsx`;
    } else {
      const csv = exportAuditLogsToCsv(rows);
      buffer = Buffer.from(csv, "utf8");
      contentType = "text/csv; charset=utf-8";
      fileName = `KAWAN_LRS_Audit_Trail_${stamp}.csv`;
    }

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "EXPORT",
        action: `EXPORT_AUDIT_LOGS_${format.toUpperCase()}`,
        targetType: "AuditLog",
        targetRef: fileName,
        reason: `Ekspor ${rows.length} entri Audit Trail (${format.toUpperCase()}).`,
        afterPayload: {
          format,
          rowCount: rows.length,
          moduleFilter: query.module ?? null,
          dateFrom: query.dateFrom ?? null,
          dateTo: query.dateTo ?? null,
        },
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
      this.repository.prismaClient,
    );

    return {
      buffer,
      contentType,
      fileName,
      rowCount: rows.length,
    };
  }
}
