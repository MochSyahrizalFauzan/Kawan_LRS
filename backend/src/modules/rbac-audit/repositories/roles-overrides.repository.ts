import type { Prisma, PrismaClient } from "@prisma/client";
import {
  ROLE_WITH_PERMISSIONS_INCLUDE,
  type RoleWithPermissionsRecord,
} from "./rbac-audit.types.js";

export class RbacRolesOverridesRepository {
  constructor(private readonly client: PrismaClient) {}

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

  async updateRole(id: string, data: Prisma.RoleUpdateInput): Promise<RoleWithPermissionsRecord> {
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
      await tx.rolePermission.deleteMany({ where: { roleId } });

      if (permissionIds.length > 0) {
        await tx.rolePermission.createMany({
          data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
        });
      }

      return tx.role.findUniqueOrThrow({
        where: { id: roleId },
        include: ROLE_WITH_PERMISSIONS_INCLUDE,
      });
    });
  }

  async deleteRole(id: string): Promise<void> {
    await this.client.role.delete({ where: { id } });
  }

  async listUserOverrides(userId: string) {
    return this.client.userPermissionOverride.findMany({
      where: { userId },
      include: { permission: true },
      orderBy: [{ permission: { moduleCode: "asc" } }, { permission: { key: "asc" } }],
    });
  }

  async findUserOverride(userId: string, permissionId: string) {
    return this.client.userPermissionOverride.findUnique({
      where: { userId_permissionId: { userId, permissionId } },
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
        userId_permissionId: { userId: params.userId, permissionId: params.permissionId },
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
}
