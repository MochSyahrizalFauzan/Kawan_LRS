import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "../../core/prisma.js";
import { RbacAuditLogsRepository } from "./repositories/audit-logs.repository.js";
import type { RoleWithPermissionsRecord, UserWithRoleRecord } from "./repositories/rbac-audit.types.js";
import { RbacRolesOverridesRepository } from "./repositories/roles-overrides.repository.js";
import { RbacUsersRepository } from "./repositories/users.repository.js";

export type { RoleWithPermissionsRecord, UserWithRoleRecord };

/**
 * MOD-08 Repository Facade — lapisan akses Prisma ORM murni & transaksi database.
 * DILARANG diimpor oleh modul lain (hanya diakses oleh `rbac-audit.service.ts` & sub-servicenya).
 */
export class RbacAuditRepository {
  readonly moduleCode = "MOD-08" as const;
  private readonly usersRepo: RbacUsersRepository;
  private readonly rolesOverridesRepo: RbacRolesOverridesRepository;
  private readonly auditLogsRepo: RbacAuditLogsRepository;

  constructor(private readonly client: PrismaClient = defaultPrisma) {
    this.usersRepo = new RbacUsersRepository(client);
    this.rolesOverridesRepo = new RbacRolesOverridesRepository(client);
    this.auditLogsRepo = new RbacAuditLogsRepository(client);
  }

  get prismaClient(): PrismaClient {
    return this.client;
  }

  findUserByIdentifier(identifier: string) {
    return this.usersRepo.findUserByIdentifier(identifier);
  }

  findUserById(id: string) {
    return this.usersRepo.findUserById(id);
  }

  findUserByEmailOrUsername(email: string, username: string, excludeUserId?: string) {
    return this.usersRepo.findUserByEmailOrUsername(email, username, excludeUserId);
  }

  listUsers(params: { search?: string; roleId?: string; isActive?: boolean; skip: number; take: number }) {
    return this.usersRepo.listUsers(params);
  }

  createUser(data: Prisma.UserUncheckedCreateInput) {
    return this.usersRepo.createUser(data);
  }

  updateUser(id: string, data: Prisma.UserUncheckedUpdateInput) {
    return this.usersRepo.updateUser(id, data);
  }

  updateLastLoginAt(id: string, at: Date) {
    return this.usersRepo.updateLastLoginAt(id, at);
  }

  deleteUser(id: string) {
    return this.usersRepo.deleteUser(id);
  }

  listPermissions() {
    return this.rolesOverridesRepo.listPermissions();
  }

  findPermissionsByKeys(keys: readonly string[]) {
    return this.rolesOverridesRepo.findPermissionsByKeys(keys);
  }

  findPermissionByKey(key: string) {
    return this.rolesOverridesRepo.findPermissionByKey(key);
  }

  listRoles() {
    return this.rolesOverridesRepo.listRoles();
  }

  findRoleById(id: string) {
    return this.rolesOverridesRepo.findRoleById(id);
  }

  findRoleByCode(code: string) {
    return this.rolesOverridesRepo.findRoleByCode(code);
  }

  createRoleWithPermissions(params: {
    code: string;
    name: string;
    unit: string | null;
    description: string | null;
    isInternal: boolean;
    permissionIds: readonly string[];
  }) {
    return this.rolesOverridesRepo.createRoleWithPermissions(params);
  }

  updateRole(id: string, data: Prisma.RoleUpdateInput) {
    return this.rolesOverridesRepo.updateRole(id, data);
  }

  replaceRolePermissions(roleId: string, permissionIds: readonly string[]) {
    return this.rolesOverridesRepo.replaceRolePermissions(roleId, permissionIds);
  }

  deleteRole(id: string) {
    return this.rolesOverridesRepo.deleteRole(id);
  }

  listUserOverrides(userId: string) {
    return this.rolesOverridesRepo.listUserOverrides(userId);
  }

  findUserOverride(userId: string, permissionId: string) {
    return this.rolesOverridesRepo.findUserOverride(userId, permissionId);
  }

  upsertUserOverride(params: {
    userId: string;
    permissionId: string;
    allowed: boolean;
    reason: string | null;
    grantedById: string | null;
  }) {
    return this.rolesOverridesRepo.upsertUserOverride(params);
  }

  deleteUserOverride(userId: string, permissionId: string) {
    return this.rolesOverridesRepo.deleteUserOverride(userId, permissionId);
  }

  buildAuditLogWhere(params: {
    module?: string;
    action?: string;
    actor?: string;
    search?: string;
    dateFrom?: Date;
    dateTo?: Date;
  }) {
    return this.auditLogsRepo.buildAuditLogWhere(params);
  }

  listAuditLogs(params: { where: Prisma.AuditLogWhereInput; skip: number; take: number }) {
    return this.auditLogsRepo.listAuditLogs(params);
  }

  listAuditLogsForExport(where: Prisma.AuditLogWhereInput, limit = 5000) {
    return this.auditLogsRepo.listAuditLogsForExport(where, limit);
  }
}
