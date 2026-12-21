import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import type { CookieOptions, Response } from "express";
import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import { prisma as defaultPrisma } from "../prisma.js";
import { generateOpaqueToken, sha256Hex } from "./password.js";

export const ACCESS_TOKEN_COOKIE = "kawan_access_token" as const;
export const REFRESH_TOKEN_COOKIE = "kawan_refresh_token" as const;

export class AuthSecurityError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "AuthSecurityError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface AccessTokenClaims {
  readonly sub: string;
  readonly username: string;
  readonly email: string;
  readonly roleCode: string;
  readonly isSuperAdmin: boolean;
  readonly type: "access";
}

export interface TokenConfig {
  readonly accessSecret: string;
  readonly accessExpiresIn: string;
  readonly refreshExpiresIn: string;
  readonly cookieSecure: boolean;
}

export function getTokenConfig(env: NodeJS.ProcessEnv = process.env): TokenConfig {
  const accessSecret = (env.JWT_ACCESS_SECRET ?? "").trim() || "kawan-lrs-dev-access-secret";
  const accessExpiresIn = (env.JWT_ACCESS_EXPIRES_IN ?? "15m").trim() || "15m";
  const refreshExpiresIn = (env.JWT_REFRESH_EXPIRES_IN ?? "7d").trim() || "7d";
  const cookieSecure =
    env.COOKIE_SECURE === "true" || (env.COOKIE_SECURE !== "false" && env.NODE_ENV === "production");

  return {
    accessSecret,
    accessExpiresIn,
    refreshExpiresIn,
    cookieSecure,
  };
}

/**
 * Mengonversi string durasi singkat (`15m`, `7d`, `3600s`, `24h`) menjadi milidetik.
 */
export function parseDurationToMs(duration: string, fallbackMs: number): number {
  const trimmed = duration.trim();
  const match = /^(\d+)\s*(ms|s|m|h|d)$/i.exec(trimmed);
  if (!match) {
    const numeric = Number(trimmed);
    return Number.isFinite(numeric) && numeric > 0 ? numeric * 1000 : fallbackMs;
  }
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  switch (unit) {
    case "ms":
      return value;
    case "s":
      return value * 1000;
    case "m":
      return value * 60 * 1000;
    case "h":
      return value * 60 * 60 * 1000;
    case "d":
      return value * 24 * 60 * 60 * 1000;
    default:
      return fallbackMs;
  }
}

export function signAccessToken(
  claims: Omit<AccessTokenClaims, "type">,
  config: TokenConfig = getTokenConfig(),
): string {
  const payload: AccessTokenClaims = {
    ...claims,
    type: "access",
  };
  return jwt.sign(payload, config.accessSecret, {
    expiresIn: config.accessExpiresIn as SignOptions["expiresIn"],
    issuer: "kawan-lrs",
  });
}

export function verifyAccessToken(
  token: string,
  config: TokenConfig = getTokenConfig(),
): AccessTokenClaims {
  try {
    const decoded = jwt.verify(token, config.accessSecret, {
      issuer: "kawan-lrs",
    }) as JwtPayload & Partial<AccessTokenClaims>;

    if (
      decoded.type !== "access" ||
      typeof decoded.sub !== "string" ||
      typeof decoded.username !== "string" ||
      typeof decoded.email !== "string" ||
      typeof decoded.roleCode !== "string"
    ) {
      throw new AuthSecurityError(401, "INVALID_ACCESS_TOKEN", "Access token tidak valid.");
    }

    return {
      sub: decoded.sub,
      username: decoded.username,
      email: decoded.email,
      roleCode: decoded.roleCode,
      isSuperAdmin: Boolean(decoded.isSuperAdmin),
      type: "access",
    };
  } catch (error) {
    if (error instanceof AuthSecurityError) {
      throw error;
    }
    throw new AuthSecurityError(401, "INVALID_ACCESS_TOKEN", "Sesi tidak valid atau telah kedaluwarsa.");
  }
}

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

export interface RotatedSessionResult extends IssuedSessionTokens {
  readonly user: AuthSessionUserInput;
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

  // Deteksi Token Reuse: jika token lama yang sudah pernah dipakai/dicabut dipakai lagi,
  // cabut seluruh keluarga sesi (`familyId`) demi mencegah pembajakan sesi.
  if (existing.revokedAt !== null) {
    await client.refreshToken.updateMany({
      where: {
        familyId: existing.familyId,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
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
      where: {
        familyId: existing.familyId,
        revokedAt: null,
      },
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
    where: {
      tokenHash,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
  return updated.count > 0;
}

export async function revokeTokenFamily(
  familyId: string,
  client: PrismaClient = defaultPrisma,
): Promise<number> {
  const updated = await client.refreshToken.updateMany({
    where: {
      familyId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
  return updated.count;
}

export async function revokeAllUserSessions(
  userId: string,
  client: PrismaClient = defaultPrisma,
): Promise<number> {
  const updated = await client.refreshToken.updateMany({
    where: {
      userId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
  return updated.count;
}

function buildCookieOptions(maxAgeMs: number, config: TokenConfig): CookieOptions {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "lax",
    path: "/",
    maxAge: maxAgeMs,
  };
}

export function setAuthCookies(
  res: Response,
  tokens: { accessToken: string; refreshToken: string },
  config: TokenConfig = getTokenConfig(),
): void {
  const accessMaxAgeMs = parseDurationToMs(config.accessExpiresIn, 15 * 60 * 1000);
  const refreshMaxAgeMs = parseDurationToMs(config.refreshExpiresIn, 7 * 24 * 60 * 60 * 1000);

  res.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, buildCookieOptions(accessMaxAgeMs, config));
  res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, buildCookieOptions(refreshMaxAgeMs, config));
}

export function clearAuthCookies(res: Response, config: TokenConfig = getTokenConfig()): void {
  const clearOpts: CookieOptions = {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "lax",
    path: "/",
  };
  res.clearCookie(ACCESS_TOKEN_COOKIE, clearOpts);
  res.clearCookie(REFRESH_TOKEN_COOKIE, clearOpts);
}
