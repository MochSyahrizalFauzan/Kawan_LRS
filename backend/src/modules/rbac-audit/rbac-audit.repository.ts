import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "../../core/prisma.js";

const USER_WITH_ROLE_INCLUDE = {
  role: true,
  _count: {
    select: {
      permissionOverrides: true,
    },
  },
} as const;

export type UserWithRoleRecord = Prisma.UserGetPayload<{
  include: typeof USER_WITH_ROLE_INCLUDE;
}>;

const ROLE_WITH_PERMISSIONS_INCLUDE = {
  rolePermissions: {
    include: {
      permission: true,
    },
  },
  _count: {
    select: {
      users: true,
    },
  },
} as const;

export type RoleWithPermissionsRecord = Prisma.RoleGetPayload<{
  include: typeof ROLE_WITH_PERMISSIONS_INCLUDE;
}>;

/**
 * MOD-08 Repository — User provisioning, 5 role + custom role, 31 permission, Anti-Lockout, dan Audit Trail.
 * Lapisan akses Prisma ORM murni & transaksi database.
 * DILARANG diimpor oleh modul lain (hanya diakses oleh `rbac-audit.service.ts`).
 */
export class RbacAuditRepository {
  readonly moduleCode = "MOD-08" as const;

  constructor(private readonly client: PrismaClient = defaultPrisma) {}

  get prismaClient(): PrismaClient {
    return this.client;
  }

  // ===========================================================================
  // Users
  // ===========================================================================

  async findUserByIdentifier(identifier: string): Promise<UserWithRoleRecord | null> {
    const cleaned = identifier.trim();
    return this.client.user.findFirst({
      where: {
        OR: [{ email: cleaned.toLowerCase() }, { username: cleaned }],
      },
      include: USER_WITH_ROLE_INCLUDE,
    });
  }

  async findUserById(id: string): Promise<UserWithRoleRecord | null> {
    return this.client.user.findUnique({
      where: { id },
      include: USER_WITH_ROLE_INCLUDE,
    });
  }

  async findUserByEmailOrUsername(
    email: string,
    username: string,
    excludeUserId?: string,
  ): Promise<{ id: string; email: string; username: string } | null> {
    return this.client.user.findFirst({
      where: {
        ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
        OR: [{ email: email.toLowerCase() }, { username }],
      },
      select: { id: true, email: true, username: true },
    });
  }

  async listUsers(params: {
    search?: string;
    roleId?: string;
    isActive?: boolean;
    skip: number;
    take: number;
  }): Promise<{ items: UserWithRoleRecord[]; total: number }> {
    const where: Prisma.UserWhereInput = {
      ...(params.roleId ? { roleId: params.roleId } : {}),
      ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
      ...(params.search
        ? {
            OR: [
              { fullName: { contains: params.search } },
              { email: { contains: params.search } },
              { username: { contains: params.search } },
              { unit: { contains: params.search } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.client.$transaction([
      this.client.user.findMany({
        where,
        include: USER_WITH_ROLE_INCLUDE,
        orderBy: [{ createdAt: "asc" }],
        skip: params.skip,
        take: params.take,
      }),
      this.client.user.count({ where }),
    ]);

    return { items, total };
  }

  async createUser(data: Prisma.UserUncheckedCreateInput): Promise<UserWithRoleRecord> {
    return this.client.user.create({
      data,
      include: USER_WITH_ROLE_INCLUDE,
    });
  }

  async updateUser(id: string, data: Prisma.UserUncheckedUpdateInput): Promise<UserWithRoleRecord> {
    return this.client.user.update({
      where: { id },
      data,
      include: USER_WITH_ROLE_INCLUDE,
    });
  }

  async updateLastLoginAt(id: string, at: Date): Promise<void> {
    await this.client.user.update({
      where: { id },
      data: { lastLoginAt: at },
    });
  }

  async deleteUser(id: string): Promise<void> {
    await this.client.user.delete({
      where: { id },
    });
  }

  // ===========================================================================
  // Permissions & Roles
  // ===========================================================================

  async listPermissions() {
    return this.client.permission.findMany({
      orderBy: [{ moduleCode: "asc" }, { key: "asc" }],
    });
  }

  async findPermissionsByKeys(keys: readonly string[]) {
    if (keys.length === 0) return [];
    return this.client.permission.findMany({
      where: { key: { in: [...keys] } },
    });
  }

  async findPermissionByKey(key: string) {
    return this.client.permission.findUnique({
      where: { key },
    });
  }

  async listRoles(): Promise<RoleWithPermissionsRecord[]> {
    return this.client.role.findMany({
      include: ROLE_WITH_PERMISSIONS_INCLUDE,
      orderBy: [{ isSystem: "desc" }, { createdAt: "asc" }],
    });
  }

  async findRoleById(id: string): Promise<RoleWithPermissionsRecord | null> {
    return this.client.role.findUnique({
      where: { id },
      include: ROLE_WITH_PERMISSIONS_INCLUDE,
    });
  }

  async findRoleByCode(code: string) {
    return this.client.role.findUnique({
      where: { code },
    });
  }

  async createRoleWithPermissions(params: {
    code: string;
    name: string;
    unit: string | null;
    description: string | null;
    isInternal: boolean;
    permissionIds: readonly string[];
  }): Promise<RoleWithPermissionsRecord> {
    return this.client.role.create({
      data: {
        code: params.code,
        name: params.name,
        unit: params.unit,
        description: params.description,
        isSystem: false,
        isInternal: params.isInternal,
        isSuperAdmin: false,
        rolePermissions:
          params.permissionIds.length > 0
            ? {
                createMany: {
                  data: params.permissionIds.map((permissionId) => ({ permissionId })),
                },
              }
            : undefined,
      },
      include: ROLE_WITH_PERMISSIONS_INCLUDE,
    });
  }

  async updateRole(
    id: string,
    data: Prisma.RoleUpdateInput,
  ): Promise<RoleWithPermissionsRecord> {
    return this.client.role.update({
      where: { id },
      data,
      include: ROLE_WITH_PERMISSIONS_INCLUDE,
    });
  }

  async replaceRolePermissions(
    roleId: string,
    permissionIds: readonly string[],
  ): Promise<RoleWithPermissionsRecord> {
    return this.client.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({
        where: { roleId },
      });

      if (permissionIds.length > 0) {
        await tx.rolePermission.createMany({
          data: permissionIds.map((permissionId) => ({
            roleId,
            permissionId,
          })),
        });
      }

      return tx.role.findUniqueOrThrow({
        where: { id: roleId },
        include: ROLE_WITH_PERMISSIONS_INCLUDE,
      });
    });
  }

  async deleteRole(id: string): Promise<void> {
    await this.client.role.delete({
      where: { id },
    });
  }

  // ===========================================================================
  // Per-User Permission Overrides
  // ===========================================================================

  async listUserOverrides(userId: string) {
    return this.client.userPermissionOverride.findMany({
      where: { userId },
      include: { permission: true },
      orderBy: [{ permission: { moduleCode: "asc" } }, { permission: { key: "asc" } }],
    });
  }

  async findUserOverride(userId: string, permissionId: string) {
    return this.client.userPermissionOverride.findUnique({
      where: {
        userId_permissionId: { userId, permissionId },
      },
      include: { permission: true },
    });
  }

  async upsertUserOverride(params: {
    userId: string;
    permissionId: string;
    allowed: boolean;
    reason: string | null;
    grantedById: string | null;
  }) {
    return this.client.userPermissionOverride.upsert({
      where: {
        userId_permissionId: {
          userId: params.userId,
          permissionId: params.permissionId,
        },
      },
      create: {
        userId: params.userId,
        permissionId: params.permissionId,
        allowed: params.allowed,
        reason: params.reason,
        grantedById: params.grantedById,
      },
      update: {
        allowed: params.allowed,
        reason: params.reason,
        grantedById: params.grantedById,
      },
      include: { permission: true },
    });
  }

  async deleteUserOverride(userId: string, permissionId: string): Promise<number> {
    const res = await this.client.userPermissionOverride.deleteMany({
      where: { userId, permissionId },
    });
    return res.count;
  }

  // ===========================================================================
  // Audit Logs (Read-Only Queries)
  // ===========================================================================

  buildAuditLogWhere(params: {
    module?: string;
    action?: string;
    actor?: string;
    search?: string;
    dateFrom?: Date;
    dateTo?: Date;
  }): Prisma.AuditLogWhereInput {
    const andClauses: Prisma.AuditLogWhereInput[] = [];

    if (params.module) {
      andClauses.push({ module: params.module });
    }
    if (params.action) {
      andClauses.push({ action: { contains: params.action } });
    }
    if (params.actor) {
      andClauses.push({
        OR: [{ actorName: { contains: params.actor } }, { actorEmail: { contains: params.actor } }],
      });
    }
    if (params.search) {
      andClauses.push({
        OR: [
          { actorName: { contains: params.search } },
          { actorEmail: { contains: params.search } },
          { action: { contains: params.search } },
          { targetRef: { contains: params.search } },
          { reason: { contains: params.search } },
        ],
      });
    }
    if (params.dateFrom || params.dateTo) {
      andClauses.push({
        createdAt: {
          ...(params.dateFrom ? { gte: params.dateFrom } : {}),
          ...(params.dateTo ? { lte: params.dateTo } : {}),
        },
      });
    }

    return andClauses.length > 0 ? { AND: andClauses } : {};
  }

  async listAuditLogs(params: {
    where: Prisma.AuditLogWhereInput;
    skip: number;
    take: number;
  }) {
    const [items, total] = await this.client.$transaction([
      this.client.auditLog.findMany({
        where: params.where,
        orderBy: [{ createdAt: "desc" }],
        skip: params.skip,
        take: params.take,
      }),
      this.client.auditLog.count({ where: params.where }),
    ]);

    return { items, total };
  }

  async listAuditLogsForExport(where: Prisma.AuditLogWhereInput, limit = 5000) {
    return this.client.auditLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      take: limit,
    });
  }
}
