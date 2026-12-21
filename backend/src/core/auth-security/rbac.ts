import {
  AUDIT_HARD_LOCKED_PERMISSIONS,
  PERMISSION_KEYS,
  resolveEffectivePermissions,
  type PermissionKey,
  type PermissionOverrides,
} from "@kawan-lrs/shared";
import type { PrismaClient } from "@prisma/client";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { prisma as defaultPrisma } from "../prisma.js";
import {
  ACCESS_TOKEN_COOKIE,
  AuthSecurityError,
  getTokenConfig,
  verifyAccessToken,
  type TokenConfig,
} from "./tokens.js";

const VALID_PERMISSION_SET = new Set<string>(PERMISSION_KEYS);
const HARD_LOCKED_SET = new Set<string>(AUDIT_HARD_LOCKED_PERMISSIONS);

export interface ResolvedUserAccess {
  readonly userId: string;
  readonly username: string;
  readonly email: string;
  readonly fullName: string;
  readonly roleId: string;
  readonly roleCode: string;
  readonly roleName: string;
  readonly isSuperAdmin: boolean;
  readonly isActive: boolean;
  readonly permissions: Set<PermissionKey>;
}

export interface AuthenticatedRequest extends Request {
  auth?: ResolvedUserAccess;
  idempotencyKey?: string;
}

/**
 * Menghitung izin efektif seorang pengguna dengan menggabungkan:
 * 1. `role_permissions` dari peran aktif pengguna
 * 2. `user_permission_overrides` (`allowed: true` menambah, `allowed: false` mencabut)
 * 3. **Audit Hard-Lock**: memaksa `survey.delete` SELALU `false`
 */
export async function resolveUserPermissions(
  userId: string,
  client: PrismaClient = defaultPrisma,
): Promise<ResolvedUserAccess | null> {
  const user = await client.user.findUnique({
    where: { id: userId },
    include: {
      role: {
        include: {
          rolePermissions: {
            include: {
              permission: true,
            },
          },
        },
      },
      permissionOverrides: {
        include: {
          permission: true,
        },
      },
    },
  });

  if (!user) {
    return null;
  }

  const rolePermissions: PermissionKey[] = [];
  for (const rp of user.role.rolePermissions) {
    if (VALID_PERMISSION_SET.has(rp.permission.key)) {
      rolePermissions.push(rp.permission.key as PermissionKey);
    }
  }

  const overrides: PermissionOverrides = {};
  for (const ov of user.permissionOverrides) {
    if (VALID_PERMISSION_SET.has(ov.permission.key)) {
      overrides[ov.permission.key as PermissionKey] = ov.allowed;
    }
  }

  const effective = resolveEffectivePermissions(rolePermissions, overrides);

  return {
    userId: user.id,
    username: user.username,
    email: user.email,
    fullName: user.fullName,
    roleId: user.role.id,
    roleCode: user.role.code,
    roleName: user.role.name,
    isSuperAdmin: user.role.isSuperAdmin,
    isActive: user.isActive,
    permissions: effective,
  };
}

function extractAccessToken(req: Request): string | null {
  const cookieMap = req.cookies as Record<string, unknown> | undefined;
  const fromCookie = cookieMap?.[ACCESS_TOKEN_COOKIE];
  if (typeof fromCookie === "string" && fromCookie.trim().length > 0) {
    return fromCookie.trim();
  }

  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer.length > 0) {
      return bearer;
    }
  }

  return null;
}

export interface RequireAuthOptions {
  readonly prismaClient?: PrismaClient;
  readonly tokenConfig?: TokenConfig;
  readonly resolveAccess?: (userId: string) => Promise<ResolvedUserAccess | null>;
}

/**
 * Express middleware `requireAuth`:
 * Memverifikasi JWT Access Token (dari HttpOnly cookie atau Bearer header)
 * dan memuat profil + izin efektif pengguna aktif ke `req.auth`.
 */
export function requireAuth(options: RequireAuthOptions = {}): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = extractAccessToken(req);
      if (!token) {
        res.status(401).json({
          error: "UNAUTHORIZED",
          message: "Autentikasi diperlukan untuk mengakses sumber daya ini.",
        });
        return;
      }

      const config = options.tokenConfig ?? getTokenConfig();
      const claims = verifyAccessToken(token, config);

      const access = options.resolveAccess
        ? await options.resolveAccess(claims.sub)
        : await resolveUserPermissions(claims.sub, options.prismaClient ?? defaultPrisma);

      if (!access || !access.isActive) {
        res.status(401).json({
          error: "UNAUTHORIZED",
          message: "Akun pengguna tidak ditemukan atau sudah dinonaktifkan.",
        });
        return;
      }

      (req as AuthenticatedRequest).auth = access;
      next();
    } catch (error) {
      if (error instanceof AuthSecurityError) {
        res.status(error.statusCode).json({
          error: error.code,
          message: error.message,
        });
        return;
      }
      res.status(401).json({
        error: "UNAUTHORIZED",
        message: "Sesi tidak valid atau telah berakhir.",
      });
    }
  };
}

/**
 * Express middleware `requirePermission`:
 * Memastikan pengguna terautentikasi memiliki permission key yang disyaratkan
 * (atau salah satu jika diberikan array dengan mode `any`).
 * `survey.delete` selalu ditolak dengan 403 (`AUDIT_HARD_LOCKED`).
 */
export function requirePermission(
  required: PermissionKey | readonly PermissionKey[],
  mode: "all" | "any" = "all",
): RequestHandler {
  const requiredList: readonly PermissionKey[] = Array.isArray(required) ? required : [required];

  return (req: Request, res: Response, next: NextFunction): void => {
    const auth = (req as AuthenticatedRequest).auth;
    if (!auth) {
      res.status(401).json({
        error: "UNAUTHORIZED",
        message: "Autentikasi diperlukan.",
      });
      return;
    }

    if (mode === "all" && requiredList.some((key) => HARD_LOCKED_SET.has(key))) {
      res.status(403).json({
        error: "AUDIT_HARD_LOCKED",
        message: "Akses ditolak permanen (Audit Hard-Lock ISO 9001/37001).",
      });
      return;
    }

    const allowed =
      mode === "any"
        ? requiredList.some((key) => !HARD_LOCKED_SET.has(key) && auth.permissions.has(key))
        : requiredList.every((key) => !HARD_LOCKED_SET.has(key) && auth.permissions.has(key));

    if (!allowed) {
      res.status(403).json({
        error: "FORBIDDEN",
        message: "Anda tidak memiliki hak akses untuk tindakan ini.",
        requiredPermissions: requiredList,
      });
      return;
    }

    next();
  };
}

export type SuperAdminMutationAction =
  | "DELETE_USER"
  | "DEACTIVATE_USER"
  | "CHANGE_ROLE"
  | "REVOKE_RBAC_PERMISSION"
  | "DEMOTE_ROLE";

export interface AntiLockoutCheckInput {
  readonly action: SuperAdminMutationAction;
  readonly targetUserId?: string;
  readonly nextRoleIsSuperAdmin?: boolean;
  readonly targetRoleId?: string;
  readonly revokedPermissionKey?: PermissionKey;
}

const CRITICAL_RBAC_PERMISSIONS = new Set<PermissionKey>([
  "rbac.roles.manage",
  "rbac.user_override.manage",
]);

/**
 * Proteksi Anti-Lockout Super Admin:
 * Memblokir penghapusan, penonaktifan, perubahan peran, atau pencabutan izin RBAC
 * pada satu-satunya akun Super Admin aktif terakhir di sistem.
 */
export async function assertNotLastSuperAdmin(
  input: AntiLockoutCheckInput,
  client: PrismaClient = defaultPrisma,
): Promise<void> {
  if (input.action === "DEMOTE_ROLE" && input.targetRoleId) {
    const targetRole = await client.role.findUnique({
      where: { id: input.targetRoleId },
    });
    if (!targetRole || !targetRole.isSuperAdmin) {
      return;
    }

    const otherActiveSuperAdmins = await client.user.count({
      where: {
        isActive: true,
        roleId: { not: input.targetRoleId },
        role: { isSuperAdmin: true },
      },
    });

    if (otherActiveSuperAdmins < 1) {
      throw new AuthSecurityError(
        409,
        "ANTI_LOCKOUT_PROTECTED",
        "Operasi ditolak (Anti-Lockout): peran ini menampung satu-satunya akun Super Admin aktif terakhir.",
      );
    }
    return;
  }

  if (!input.targetUserId) {
    return;
  }

  const targetUser = await client.user.findUnique({
    where: { id: input.targetUserId },
    include: { role: true },
  });

  if (!targetUser || !targetUser.isActive || !targetUser.role.isSuperAdmin) {
    return;
  }

  if (input.action === "CHANGE_ROLE" && input.nextRoleIsSuperAdmin === true) {
    return;
  }

  if (
    input.action === "REVOKE_RBAC_PERMISSION" &&
    input.revokedPermissionKey &&
    !CRITICAL_RBAC_PERMISSIONS.has(input.revokedPermissionKey)
  ) {
    return;
  }

  const remainingActiveSuperAdmins = await client.user.count({
    where: {
      id: { not: targetUser.id },
      isActive: true,
      role: { isSuperAdmin: true },
    },
  });

  if (remainingActiveSuperAdmins < 1) {
    throw new AuthSecurityError(
      409,
      "ANTI_LOCKOUT_PROTECTED",
      "Operasi ditolak (Anti-Lockout): sistem wajib mempertahankan minimal 1 akun Super Admin aktif.",
    );
  }
}
