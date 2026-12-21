import {
  AuditLogExportFormatSchema,
  AuditLogQuerySchema,
  CreateRoleSchema,
  CreateUserSchema,
  LoginRequestSchema,
  ResetUserPasswordSchema,
  UpdateRolePermissionsSchema,
  UpdateRoleSchema,
  UpdateUserSchema,
  UpsertUserOverrideSchema,
  UserListQuerySchema,
} from "@kawan-lrs/shared";
import type { Request, Response } from "express";
import { ZodError } from "zod";
import {
  AuthSecurityError,
  REFRESH_TOKEN_COOKIE,
  clearAuthCookies,
  extractClientIp,
  setAuthCookies,
  type AuthenticatedRequest,
} from "../../core/auth-security/index.js";
import { RbacAuditError, RbacAuditService, type RequestMeta } from "./rbac-audit.service.js";

function extractMeta(req: Request): RequestMeta {
  const ua = req.headers["user-agent"];
  return {
    ipAddress: extractClientIp(req),
    userAgent: typeof ua === "string" ? ua : null,
  };
}

function getRefreshCookie(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const val = cookies?.[REFRESH_TOKEN_COOKIE];
  return typeof val === "string" && val.trim().length > 0 ? val.trim() : undefined;
}

function handleError(res: Response, error: unknown): void {
  if (error instanceof ZodError) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: error.issues[0]?.message ?? "Data masukan tidak valid.",
      issues: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
    return;
  }

  if (error instanceof AuthSecurityError || error instanceof RbacAuditError) {
    res.status(error.statusCode).json({
      error: error.code,
      message: error.message,
    });
    return;
  }

  console.error("[kawan-lrs:rbac-audit] Unexpected error:", error);
  res.status(500).json({
    error: "INTERNAL_SERVER_ERROR",
    message: "Terjadi kesalahan internal pada modul RBAC & Audit.",
  });
}

/**
 * MOD-08 Controller — Validasi input Zod dari `@kawan-lrs/shared` dan pemetaan respons HTTP.
 * DILARANG mengimpor Prisma atau Repository secara langsung.
 */
export class RbacAuditController {
  constructor(private readonly service: RbacAuditService = new RbacAuditService()) {}

  getStatus = (_req: Request, res: Response): void => {
    res.status(200).json(this.service.getModuleMetadata());
  };

  // ===========================================================================
  // Auth Endpoints (/api/auth/*)
  // ===========================================================================

  login = async (req: Request, res: Response): Promise<void> => {
    try {
      const payload = LoginRequestSchema.parse(req.body);
      const result = await this.service.login(payload, extractMeta(req));
      setAuthCookies(res, {
        accessToken: result.tokens.accessToken,
        refreshToken: result.tokens.refreshToken,
      });
      res.status(200).json(result.session);
    } catch (error) {
      handleError(res, error);
    }
  };

  refresh = async (req: Request, res: Response): Promise<void> => {
    try {
      const rawRefresh = getRefreshCookie(req);
      if (!rawRefresh) {
        clearAuthCookies(res);
        res.status(401).json({
          error: "MISSING_REFRESH_TOKEN",
          message: "Sesi refresh token tidak ditemukan.",
        });
        return;
      }

      const result = await this.service.refresh(rawRefresh, extractMeta(req));
      setAuthCookies(res, {
        accessToken: result.tokens.accessToken,
        refreshToken: result.tokens.refreshToken,
      });
      res.status(200).json(result.session);
    } catch (error) {
      if (error instanceof AuthSecurityError) {
        clearAuthCookies(res);
      }
      handleError(res, error);
    }
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    try {
      const rawRefresh = getRefreshCookie(req);
      const actor = (req as AuthenticatedRequest).auth;
      await this.service.logout(rawRefresh, actor, extractMeta(req));
      clearAuthCookies(res);
      res.status(200).json({ ok: true });
    } catch (error) {
      clearAuthCookies(res);
      handleError(res, error);
    }
  };

  me = async (req: Request, res: Response): Promise<void> => {
    try {
      const auth = (req as AuthenticatedRequest).auth;
      if (!auth) {
        res.status(401).json({ error: "UNAUTHORIZED", message: "Autentikasi diperlukan." });
        return;
      }

      const session = await this.service.getSessionByUserId(auth.userId);
      if (!session) {
        clearAuthCookies(res);
        res.status(401).json({ error: "UNAUTHORIZED", message: "Sesi tidak valid." });
        return;
      }
      res.status(200).json(session);
    } catch (error) {
      handleError(res, error);
    }
  };

  // ===========================================================================
  // Users Provisioning (/api/rbac/users)
  // ===========================================================================

  listUsers = async (req: Request, res: Response): Promise<void> => {
    try {
      const query = UserListQuerySchema.parse(req.query);
      const result = await this.service.listUsers(query);
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  createUser = async (req: Request, res: Response): Promise<void> => {
    try {
      const actor = (req as AuthenticatedRequest).auth!;
      const body = CreateUserSchema.parse(req.body);
      const created = await this.service.createUser(body, actor, extractMeta(req));
      res.status(201).json(created);
    } catch (error) {
      handleError(res, error);
    }
  };

  updateUser = async (req: Request, res: Response): Promise<void> => {
    try {
      const actor = (req as AuthenticatedRequest).auth!;
      const body = UpdateUserSchema.parse(req.body);
      const updated = await this.service.updateUser(String(req.params.id), body, actor, extractMeta(req));
      res.status(200).json(updated);
    } catch (error) {
      handleError(res, error);
    }
  };

  resetUserPassword = async (req: Request, res: Response): Promise<void> => {
    try {
      const actor = (req as AuthenticatedRequest).auth!;
      const body = ResetUserPasswordSchema.parse(req.body);
      const result = await this.service.resetUserPassword(String(req.params.id), body, actor, extractMeta(req));
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  deleteUser = async (req: Request, res: Response): Promise<void> => {
    try {
      const actor = (req as AuthenticatedRequest).auth!;
      const result = await this.service.deleteUser(String(req.params.id), actor, extractMeta(req));
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  // ===========================================================================
  // Permissions & Roles (/api/rbac/permissions & /api/rbac/roles)
  // ===========================================================================

  listPermissions = async (_req: Request, res: Response): Promise<void> => {
    try {
      const items = await this.service.listPermissions();
      res.status(200).json({ items });
    } catch (error) {
      handleError(res, error);
    }
  };

  listRoles = async (_req: Request, res: Response): Promise<void> => {
    try {
      const items = await this.service.listRoles();
      res.status(200).json({ items });
    } catch (error) {
      handleError(res, error);
    }
  };

  createRole = async (req: Request, res: Response): Promise<void> => {
    try {
      const actor = (req as AuthenticatedRequest).auth!;
      const body = CreateRoleSchema.parse(req.body);
      const created = await this.service.createRole(body, actor, extractMeta(req));
      res.status(201).json(created);
    } catch (error) {
      handleError(res, error);
    }
  };

  updateRole = async (req: Request, res: Response): Promise<void> => {
    try {
      const actor = (req as AuthenticatedRequest).auth!;
      const body = UpdateRoleSchema.parse(req.body);
      const updated = await this.service.updateRole(String(req.params.id), body, actor, extractMeta(req));
      res.status(200).json(updated);
    } catch (error) {
      handleError(res, error);
    }
  };

  updateRolePermissions = async (req: Request, res: Response): Promise<void> => {
    try {
      const actor = (req as AuthenticatedRequest).auth!;
      const body = UpdateRolePermissionsSchema.parse(req.body);
      const updated = await this.service.updateRolePermissions(String(req.params.id), body, actor, extractMeta(req));
      res.status(200).json(updated);
    } catch (error) {
      handleError(res, error);
    }
  };

  deleteRole = async (req: Request, res: Response): Promise<void> => {
    try {
      const actor = (req as AuthenticatedRequest).auth!;
      const result = await this.service.deleteRole(String(req.params.id), actor, extractMeta(req));
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  // ===========================================================================
  // Per-User Overrides (/api/rbac/users/:id/overrides)
  // ===========================================================================

  getUserOverrides = async (req: Request, res: Response): Promise<void> => {
    try {
      const result = await this.service.getUserOverrides(String(req.params.id));
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  upsertUserOverride = async (req: Request, res: Response): Promise<void> => {
    try {
      const actor = (req as AuthenticatedRequest).auth!;
      const body = UpsertUserOverrideSchema.parse(req.body);
      const result = await this.service.upsertUserOverride(String(req.params.id), body, actor, extractMeta(req));
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  deleteUserOverride = async (req: Request, res: Response): Promise<void> => {
    try {
      const actor = (req as AuthenticatedRequest).auth!;
      const result = await this.service.deleteUserOverride(
        String(req.params.id),
        String(req.params.permissionKey),
        actor,
        extractMeta(req),
      );
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  // ===========================================================================
  // Audit Trail Global Read-Only (/api/audit-logs)
  // ===========================================================================

  listAuditLogs = async (req: Request, res: Response): Promise<void> => {
    try {
      const query = AuditLogQuerySchema.parse(req.query);
      const result = await this.service.listAuditLogs(query);
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  exportAuditLogs = async (req: Request, res: Response): Promise<void> => {
    try {
      const actor = (req as AuthenticatedRequest).auth!;
      const query = AuditLogQuerySchema.parse(req.query);
      const format = AuditLogExportFormatSchema.parse(req.query.format ?? "csv");
      const exported = await this.service.exportAuditLogs(query, format, actor, extractMeta(req));

      res.setHeader("Content-Type", exported.contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${exported.fileName}"`);
      res.status(200).send(exported.buffer);
    } catch (error) {
      handleError(res, error);
    }
  };
}
