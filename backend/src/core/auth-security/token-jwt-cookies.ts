import type { CookieOptions, Response } from "express";
import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";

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
