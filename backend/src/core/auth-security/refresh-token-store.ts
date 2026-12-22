import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "../prisma.js";
import { generateOpaqueToken, sha256Hex } from "./password.js";
import {
  AuthSecurityError,
  getTokenConfig,
  parseDurationToMs,
  signAccessToken,
  type TokenConfig,
} from "./token-jwt-cookies.js";

export interface AuthSessionUserInput {
  readonly id: string;
  readonly username: string;
  readonly email: string;
  readonly roleCode: string;
  readonly isSuperAdmin: boolean;
}

export interface IssuedSessionTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly familyId: string;
  readonly refreshExpiresAt: Date;
}

export interface RotatedSessionResult extends IssuedSessionTokens {
  readonly user: AuthSessionUserInput;
}

/**
 * Menerbitkan pasangan Access Token (JWT) + Refresh Token (opaque) baru
 * dan menyimpan hash SHA-256 refresh token ke tabel `refresh_tokens`.
 */
export async function issueSessionTokens(
  params: {
    user: AuthSessionUserInput;
    ipAddress?: string | null;
    userAgent?: string | null;
    familyId?: string;
    config?: TokenConfig;
  },
  client: PrismaClient = defaultPrisma,
): Promise<IssuedSessionTokens> {
  const config = params.config ?? getTokenConfig();
  const familyId = params.familyId ?? randomUUID();
  const rawRefreshToken = generateOpaqueToken(48);
  const tokenHash = sha256Hex(rawRefreshToken);
  const refreshTtlMs = parseDurationToMs(config.refreshExpiresIn, 7 * 24 * 60 * 60 * 1000);
  const refreshExpiresAt = new Date(Date.now() + refreshTtlMs);

  await client.refreshToken.create({
    data: {
      userId: params.user.id,
      tokenHash,
      familyId,
      ipAddress: params.ipAddress ?? null,
      userAgent: params.userAgent ?? null,
      expiresAt: refreshExpiresAt,
    },
  });

  const accessToken = signAccessToken(
    {
      sub: params.user.id,
      username: params.user.username,
      email: params.user.email,
      roleCode: params.user.roleCode,
      isSuperAdmin: params.user.isSuperAdmin,
    },
    config,
  );

  return {
    accessToken,
    refreshToken: rawRefreshToken,
    familyId,
    refreshExpiresAt,
  };
}

/**
 * Merotasi refresh token berbasis `familyId`.
 * Jika refresh token yang sudah dicabut digunakan kembali (*token reuse*),
 * seluruh keluarga token dengan `familyId` yang sama langsung dicabut otomatis.
 */
export async function rotateRefreshToken(
  params: {
    rawRefreshToken: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    config?: TokenConfig;
  },
  client: PrismaClient = defaultPrisma,
): Promise<RotatedSessionResult> {
  const config = params.config ?? getTokenConfig();
  const tokenHash = sha256Hex(params.rawRefreshToken);
  const now = new Date();

  const existing = await client.refreshToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          role: true,
        },
      },
    },
  });

  if (!existing) {
    throw new AuthSecurityError(401, "INVALID_REFRESH_TOKEN", "Refresh token tidak dikenal.");
  }

  // Deteksi Token Reuse: cabut seluruh keluarga sesi (`familyId`) demi mencegah pembajakan sesi.
  if (existing.revokedAt !== null) {
    await client.refreshToken.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: now },
    });
    throw new AuthSecurityError(
      401,
      "REFRESH_TOKEN_REUSE_DETECTED",
      "Terdeteksi penggunaan ulang refresh token. Seluruh sesi terkait telah dicabut demi keamanan.",
    );
  }

  if (existing.expiresAt <= now) {
    await client.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: now },
    });
    throw new AuthSecurityError(401, "REFRESH_TOKEN_EXPIRED", "Refresh token telah kedaluwarsa.");
  }

  if (!existing.user.isActive) {
    await client.refreshToken.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: now },
    });
    throw new AuthSecurityError(401, "USER_INACTIVE", "Akun pengguna sudah dinonaktifkan.");
  }

  const nextRawRefreshToken = generateOpaqueToken(48);
  const nextTokenHash = sha256Hex(nextRawRefreshToken);
  const refreshTtlMs = parseDurationToMs(config.refreshExpiresIn, 7 * 24 * 60 * 60 * 1000);
  const nextExpiresAt = new Date(now.getTime() + refreshTtlMs);

  await client.$transaction([
    client.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: now },
    }),
    client.refreshToken.create({
      data: {
        userId: existing.userId,
        tokenHash: nextTokenHash,
        familyId: existing.familyId,
        ipAddress: params.ipAddress ?? existing.ipAddress,
        userAgent: params.userAgent ?? existing.userAgent,
        expiresAt: nextExpiresAt,
      },
    }),
  ]);

  const userSummary: AuthSessionUserInput = {
    id: existing.user.id,
    username: existing.user.username,
    email: existing.user.email,
    roleCode: existing.user.role.code,
    isSuperAdmin: existing.user.role.isSuperAdmin,
  };

  const accessToken = signAccessToken(
    {
      sub: userSummary.id,
      username: userSummary.username,
      email: userSummary.email,
      roleCode: userSummary.roleCode,
      isSuperAdmin: userSummary.isSuperAdmin,
    },
    config,
  );

  return {
    accessToken,
    refreshToken: nextRawRefreshToken,
    familyId: existing.familyId,
    refreshExpiresAt: nextExpiresAt,
    user: userSummary,
  };
}

export async function revokeRefreshToken(
  rawRefreshToken: string,
  client: PrismaClient = defaultPrisma,
): Promise<boolean> {
  const tokenHash = sha256Hex(rawRefreshToken);
  const updated = await client.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return updated.count > 0;
}

export async function revokeTokenFamily(
  familyId: string,
  client: PrismaClient = defaultPrisma,
): Promise<number> {
  const updated = await client.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return updated.count;
}

export async function revokeAllUserSessions(
  userId: string,
  client: PrismaClient = defaultPrisma,
): Promise<number> {
  const updated = await client.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return updated.count;
}
