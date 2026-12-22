import type {
  AuditLogExportFormat,
  AuditLogQuery,
  CreateRoleInput,
  CreateUserInput,
  LoginRequest,
  ResetUserPasswordInput,
  UpdateRoleInput,
  UpdateRolePermissionsInput,
  UpdateUserInput,
  UpsertUserOverrideInput,
  UserListQuery,
} from "@kawan-lrs/shared";
import type { ResolvedUserAccess } from "../../core/auth-security/index.js";
import { RbacAuditRepository } from "./rbac-audit.repository.js";
import { RbacAuditLogsService } from "./services/audit-logs.service.js";
import { RbacAuthService } from "./services/auth.service.js";
import { RbacOverridesService } from "./services/overrides.service.js";
import { RbacAuditError, type RequestMeta } from "./services/rbac-audit.helpers.js";
import { RbacRolesService } from "./services/roles.service.js";
import { RbacUsersService } from "./services/users.service.js";

export { RbacAuditError, type RequestMeta };

/**
 * MOD-08 Service Facade — mendelegasikan Autentikasi Admin (`/api/auth/*`),
 * User Provisioning, Peran & Matriks 31 Permission, Override per User,
 * serta Audit Trail Global ke sub-service kohesif di `services/`.
 */
export class RbacAuditService {
  private readonly auth: RbacAuthService;
  private readonly users: RbacUsersService;
  private readonly roles: RbacRolesService;
  private readonly overrides: RbacOverridesService;
  private readonly auditLogs: RbacAuditLogsService;

  constructor(private readonly repository: RbacAuditRepository = new RbacAuditRepository()) {
    this.auth = new RbacAuthService(repository);
    this.users = new RbacUsersService(repository);
    this.roles = new RbacRolesService(repository);
    this.overrides = new RbacOverridesService(repository);
    this.auditLogs = new RbacAuditLogsService(repository);
  }

  getModuleMetadata(): { moduleCode: string; status: "implemented" } {
    return { moduleCode: this.repository.moduleCode, status: "implemented" };
  }

  login(input: LoginRequest, meta: RequestMeta = {}) {
    return this.auth.login(input, meta);
  }

  refresh(rawRefreshToken: string, meta: RequestMeta = {}) {
    return this.auth.refresh(rawRefreshToken, meta);
  }

  logout(rawRefreshToken: string | undefined, actor: ResolvedUserAccess | undefined, meta: RequestMeta = {}) {
    return this.auth.logout(rawRefreshToken, actor, meta);
  }

  getSessionByUserId(userId: string) {
    return this.auth.getSessionByUserId(userId);
  }

  listUsers(query: UserListQuery) {
    return this.users.listUsers(query);
  }

  createUser(input: CreateUserInput, actor: ResolvedUserAccess, meta: RequestMeta = {}) {
    return this.users.createUser(input, actor, meta);
  }

  updateUser(userId: string, input: UpdateUserInput, actor: ResolvedUserAccess, meta: RequestMeta = {}) {
    return this.users.updateUser(userId, input, actor, meta);
  }

  resetUserPassword(userId: string, input: ResetUserPasswordInput, actor: ResolvedUserAccess, meta: RequestMeta = {}) {
    return this.users.resetUserPassword(userId, input, actor, meta);
  }

  deleteUser(userId: string, actor: ResolvedUserAccess, meta: RequestMeta = {}) {
    return this.users.deleteUser(userId, actor, meta);
  }

  listPermissions() {
    return this.roles.listPermissions();
  }

  listRoles() {
    return this.roles.listRoles();
  }

  createRole(input: CreateRoleInput, actor: ResolvedUserAccess, meta: RequestMeta = {}) {
    return this.roles.createRole(input, actor, meta);
  }

  updateRole(roleId: string, input: UpdateRoleInput, actor: ResolvedUserAccess, meta: RequestMeta = {}) {
    return this.roles.updateRole(roleId, input, actor, meta);
  }

  updateRolePermissions(roleId: string, input: UpdateRolePermissionsInput, actor: ResolvedUserAccess, meta: RequestMeta = {}) {
    return this.roles.updateRolePermissions(roleId, input, actor, meta);
  }

  deleteRole(roleId: string, actor: ResolvedUserAccess, meta: RequestMeta = {}) {
    return this.roles.deleteRole(roleId, actor, meta);
  }

  getUserOverrides(userId: string) {
    return this.overrides.getUserOverrides(userId);
  }

  upsertUserOverride(userId: string, input: UpsertUserOverrideInput, actor: ResolvedUserAccess, meta: RequestMeta = {}) {
    return this.overrides.upsertUserOverride(userId, input, actor, meta);
  }

  deleteUserOverride(userId: string, permissionKey: string, actor: ResolvedUserAccess, meta: RequestMeta = {}) {
    return this.overrides.deleteUserOverride(userId, permissionKey, actor, meta);
  }

  listAuditLogs(query: AuditLogQuery) {
    return this.auditLogs.listAuditLogs(query);
  }

  exportAuditLogs(query: AuditLogQuery, format: AuditLogExportFormat, actor: ResolvedUserAccess, meta: RequestMeta = {}) {
    return this.auditLogs.exportAuditLogs(query, format, actor, meta);
  }
}
