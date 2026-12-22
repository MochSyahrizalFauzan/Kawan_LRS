import type { AuthSessionResponse, LoginRequest } from "@kawan-lrs/shared";
import {
  AuthSecurityError,
  getWibTimestampParts,
  issueSessionTokens,
  resolveUserPermissions,
  revokeRefreshToken,
  rotateRefreshToken,
  verifyPassword,
  writeAuditLog,
  type IssuedSessionTokens,
  type ResolvedUserAccess,
} from "../../../core/auth-security/index.js";
import type { RbacAuditRepository } from "../rbac-audit.repository.js";
import { toUserProfile, type RequestMeta } from "./rbac-audit.helpers.js";

export class RbacAuthService {
  constructor(private readonly repository: RbacAuditRepository) {}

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
}
