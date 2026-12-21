import { Router } from "express";
import {
  createIpRateLimiter,
  requireAuth,
  requirePermission,
  type RateLimiterOptions,
} from "../../core/auth-security/index.js";
import { RbacAuditController } from "./rbac-audit.controller.js";

export interface AuthRouterOptions {
  readonly loginRateLimit?: Partial<RateLimiterOptions>;
}

/**
 * Router Autentikasi Internal (`/api/auth/*`).
 */
export function createAuthRouter(
  controller: RbacAuditController = new RbacAuditController(),
  options: AuthRouterOptions = {},
): Router {
  const router = Router();

  const loginRateLimiter = createIpRateLimiter({
    windowMs: options.loginRateLimit?.windowMs ?? 15 * 60 * 1000,
    maxRequests: options.loginRateLimit?.maxRequests ?? 20,
    keyPrefix: options.loginRateLimit?.keyPrefix ?? "kawan:rl:auth-login",
    redisClient: options.loginRateLimit?.redisClient,
  });

  router.post("/login", loginRateLimiter, controller.login);
  router.post("/refresh", controller.refresh);
  router.post("/logout", controller.logout);
  router.get("/me", requireAuth(), controller.me);

  return router;
}

/**
 * Router MOD-08 RBAC Dinamis (`/api/rbac/*`).
 */
export function createRbacRouter(
  controller: RbacAuditController = new RbacAuditController(),
): Router {
  const router = Router();

  router.use(requireAuth());

  router.get("/_status", controller.getStatus);

  // Katalog 31 Permission & Daftar Peran
  router.get(
    "/permissions",
    requirePermission(["rbac.roles.manage", "rbac.user_override.manage"], "any"),
    controller.listPermissions,
  );
  router.get(
    "/roles",
    requirePermission(["rbac.roles.manage", "rbac.user_override.manage"], "any"),
    controller.listRoles,
  );
  router.post("/roles", requirePermission("rbac.roles.manage"), controller.createRole);
  router.patch("/roles/:id", requirePermission("rbac.roles.manage"), controller.updateRole);
  router.put("/roles/:id/permissions", requirePermission("rbac.roles.manage"), controller.updateRolePermissions);
  router.delete("/roles/:id", requirePermission("rbac.roles.manage"), controller.deleteRole);

  // User Provisioning
  router.get(
    "/users",
    requirePermission(["rbac.roles.manage", "rbac.user_override.manage"], "any"),
    controller.listUsers,
  );
  router.post("/users", requirePermission("rbac.roles.manage"), controller.createUser);
  router.patch("/users/:id", requirePermission("rbac.roles.manage"), controller.updateUser);
  router.post("/users/:id/reset-password", requirePermission("rbac.roles.manage"), controller.resetUserPassword);
  router.delete("/users/:id", requirePermission("rbac.roles.manage"), controller.deleteUser);

  // Per-User Permission Overrides
  router.get(
    "/users/:id/overrides",
    requirePermission(["rbac.user_override.manage", "rbac.roles.manage"], "any"),
    controller.getUserOverrides,
  );
  router.put(
    "/users/:id/overrides",
    requirePermission("rbac.user_override.manage"),
    controller.upsertUserOverride,
  );
  router.delete(
    "/users/:id/overrides/:permissionKey",
    requirePermission("rbac.user_override.manage"),
    controller.deleteUserOverride,
  );

  return router;
}

/**
 * Router MOD-08 Audit Trail Global Read-Only (`/api/audit-logs/*`).
 * Sengaja tidak menyediakan endpoint mutasi/hapus demi kepatuhan ISO 9001/37001.
 */
export function createAuditLogsRouter(
  controller: RbacAuditController = new RbacAuditController(),
): Router {
  const router = Router();

  router.use(requireAuth(), requirePermission("audit.view"));
  router.get("/", controller.listAuditLogs);
  router.get("/export", controller.exportAuditLogs);

  return router;
}

export const createRbacAuditRouter = createRbacRouter;
