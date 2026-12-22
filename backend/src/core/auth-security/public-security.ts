import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { Redis } from "ioredis";
import { ensureRedisConnected, getRedisClient } from "../redis.js";
import type { AuthenticatedRequest } from "./rbac.js";

export function extractClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim().length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || "unknown";
}

export interface RateLimiterOptions {
  readonly windowMs: number;
  readonly maxRequests: number;
  readonly keyPrefix?: string;
  readonly redisClient?: Redis | null;
}

interface MemoryRateBucket {
  count: number;
  resetAt: number;
}

/**
 * Rate Limiter per IP untuk endpoint publik & sensitif.
 * Memakai Redis (`INCR` + `PEXPIRE`) bila tersedia, dengan fallback memori aman
 * untuk unit test atau saat Redis sementara tidak dapat dijangkau.
 */
export function createIpRateLimiter(options: RateLimiterOptions): RequestHandler {
  const keyPrefix = options.keyPrefix ?? "kawan:rl";
  const memoryBuckets = new Map<string, MemoryRateBucket>();

  function consumeMemory(key: string, now: number): { count: number; resetAt: number } {
    // Pembersihan malas agar map tidak membengkak
    if (memoryBuckets.size > 5000) {
      for (const [k, bucket] of memoryBuckets.entries()) {
        if (bucket.resetAt <= now) {
          memoryBuckets.delete(k);
        }
      }
    }

    const existing = memoryBuckets.get(key);
    if (!existing || existing.resetAt <= now) {
      const created: MemoryRateBucket = { count: 1, resetAt: now + options.windowMs };
      memoryBuckets.set(key, created);
      return created;
    }

    existing.count += 1;
    return existing;
  }

  async function tryConsumeRedis(
    redis: Redis | null,
    redisKey: string,
    now: number,
  ): Promise<{ count: number; resetAt: number } | null> {
    if (!redis) return null;
    try {
      const connected = await ensureRedisConnected(redis);
      if (!connected) return null;
      const currentCount = await redis.incr(redisKey);
      if (currentCount === 1) {
        await redis.pexpire(redisKey, options.windowMs);
      }
      const ttlMs = await redis.pttl(redisKey);
      return { count: currentCount, resetAt: now + (ttlMs > 0 ? ttlMs : options.windowMs) };
    } catch {
      return null;
    }
  }

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const ip = extractClientIp(req);
    const redisKey = `${keyPrefix}:${ip}`;
    const now = Date.now();

    const redis = options.redisClient === undefined ? getRedisClient() : options.redisClient;
    const redisBucket = await tryConsumeRedis(redis, redisKey, now);
    const bucket = redisBucket ?? consumeMemory(redisKey, now);
    const { count, resetAt } = bucket;

    const remaining = Math.max(0, options.maxRequests - count);
    res.setHeader("X-RateLimit-Limit", String(options.maxRequests));
    res.setHeader("X-RateLimit-Remaining", String(remaining));

    if (count > options.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSeconds));
      res.status(429).json({
        error: "TOO_MANY_REQUESTS",
        message: "Terlalu banyak permintaan dari alamat IP Anda. Silakan coba beberapa saat lagi.",
        retryAfterSeconds,
      });
      return;
    }

    next();
  };
}

export interface TurnstileVerificationResult {
  readonly success: boolean;
  readonly bypassed: boolean;
  readonly errorCodes: readonly string[];
}

export interface TurnstileVerifyOptions {
  readonly secretKey?: string;
  readonly nodeEnv?: string;
  readonly allowDevBypass?: boolean;
  readonly fetchImpl?: typeof fetch;
}

const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Memverifikasi token Cloudflare Turnstile ke endpoint siteverify resmi.
 * Mendukung bypass terukur khusus `NODE_ENV=test` atau lingkungan non-production
 * apabila `TURNSTILE_SECRET_KEY` belum dikonfigurasi.
 */
export async function verifyTurnstileToken(
  token: string | undefined,
  remoteIp?: string,
  options: TurnstileVerifyOptions = {},
): Promise<TurnstileVerificationResult> {
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const secretKey = (options.secretKey ?? process.env.TURNSTILE_SECRET_KEY ?? "").trim();
  const allowDevBypass = options.allowDevBypass ?? true;

  if (!secretKey) {
    if (allowDevBypass && nodeEnv !== "production") {
      return { success: true, bypassed: true, errorCodes: [] };
    }
    return { success: false, bypassed: false, errorCodes: ["missing-input-secret"] };
  }

  if (allowDevBypass && nodeEnv === "test" && token === "test-bypass-token") {
    return { success: true, bypassed: true, errorCodes: [] };
  }

  if (!token || token.trim().length === 0) {
    return { success: false, bypassed: false, errorCodes: ["missing-input-response"] };
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    secret: secretKey,
    response: token.trim(),
  });
  if (remoteIp && remoteIp !== "unknown") {
    body.set("remoteip", remoteIp);
  }

  try {
    const response = await fetchFn(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    });

    if (!response.ok) {
      return { success: false, bypassed: false, errorCodes: [`http-${response.status}`] };
    }

    const data = (await response.json()) as {
      success?: boolean;
      "error-codes"?: string[];
    };

    return {
      success: Boolean(data.success),
      bypassed: false,
      errorCodes: Array.isArray(data["error-codes"]) ? data["error-codes"] : [],
    };
  } catch {
    return { success: false, bypassed: false, errorCodes: ["network-error"] };
  }
}

export function createTurnstileMiddleware(options: TurnstileVerifyOptions = {}): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const headerToken = req.headers["x-turnstile-token"];
    const rawToken =
      (typeof body.turnstileToken === "string" && body.turnstileToken) ||
      (typeof body["cf-turnstile-response"] === "string" && body["cf-turnstile-response"]) ||
      (typeof headerToken === "string" ? headerToken : undefined);

    const result = await verifyTurnstileToken(rawToken, extractClientIp(req), options);
    if (!result.success) {
      res.status(403).json({
        error: "TURNSTILE_VERIFICATION_FAILED",
        message: "Verifikasi keamanan anti-bot gagal. Silakan muat ulang dan coba kembali.",
        errorCodes: result.errorCodes,
      });
      return;
    }

    next();
  };
}

/**
 * Middleware pengecekan honeypot field (kolom tersembunyi jebakan bot).
 */
export function createHoneypotMiddleware(fieldName = "website"): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const value = body[fieldName];
    if (typeof value === "string" && value.trim().length > 0) {
      res.status(400).json({
        error: "BOT_DETECTED",
        message: "Pengiriman formulir ditolak oleh validasi keamanan.",
      });
      return;
    }
    next();
  };
}

export interface MinFillTimeOptions {
  readonly minSeconds?: number;
  readonly fieldName?: string;
  readonly required?: boolean;
}

/**
 * Middleware validasi waktu minimum pengisian formulir publik (`MIN_FORM_FILL_SECONDS`, default 3 detik).
 */
export function createMinFillTimeMiddleware(options: MinFillTimeOptions = {}): RequestHandler {
  const defaultMin = Number(process.env.MIN_FORM_FILL_SECONDS ?? 3);
  const minSeconds =
    options.minSeconds ?? (Number.isFinite(defaultMin) && defaultMin >= 0 ? defaultMin : 3);
  const fieldName = options.fieldName ?? "formStartedAt";
  const required = options.required ?? true;

  return (req: Request, res: Response, next: NextFunction): void => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const raw = body[fieldName];

    if (raw === undefined || raw === null || raw === "") {
      if (!required) {
        next();
        return;
      }
      res.status(400).json({
        error: "MISSING_FORM_TIMING",
        message: "Stempel waktu mulai pengisian formulir wajib disertakan.",
      });
      return;
    }

    let startedAtMs: number;
    if (typeof raw === "number") {
      startedAtMs = raw;
    } else if (typeof raw === "string") {
      const asNum = Number(raw);
      startedAtMs = Number.isFinite(asNum) ? asNum : Date.parse(raw);
    } else {
      startedAtMs = Number.NaN;
    }

    if (!Number.isFinite(startedAtMs)) {
      res.status(400).json({
        error: "INVALID_FORM_TIMING",
        message: "Format stempel waktu mulai formulir tidak valid.",
      });
      return;
    }

    const elapsedMs = Date.now() - startedAtMs;
    if (elapsedMs < minSeconds * 1000) {
      res.status(400).json({
        error: "FORM_SUBMITTED_TOO_FAST",
        message: `Pengisian formulir terlalu cepat (minimal ${minSeconds} detik).`,
      });
      return;
    }

    next();
  };
}

export interface IdempotencyKeyOptions {
  readonly headerName?: string;
  readonly required?: boolean;
  readonly minLength?: number;
  readonly maxLength?: number;
}

const SAFE_IDEMPOTENCY_PATTERN = /^[a-zA-Z0-9._:-]+$/;

/**
 * Middleware validasi header `Idempotency-Key` untuk mencegah pengiriman ganda (double submit).
 */
export function createIdempotencyKeyMiddleware(options: IdempotencyKeyOptions = {}): RequestHandler {
  const headerName = (options.headerName ?? "idempotency-key").toLowerCase();
  const required = options.required ?? true;
  const minLength = options.minLength ?? 8;
  const maxLength = options.maxLength ?? 128;

  return (req: Request, res: Response, next: NextFunction): void => {
    const raw = req.headers[headerName];
    const key = typeof raw === "string" ? raw.trim() : "";

    if (!key) {
      if (!required) {
        next();
        return;
      }
      res.status(400).json({
        error: "MISSING_IDEMPOTENCY_KEY",
        message: "Header Idempotency-Key wajib disertakan.",
      });
      return;
    }

    if (key.length < minLength || key.length > maxLength || !SAFE_IDEMPOTENCY_PATTERN.test(key)) {
      res.status(400).json({
        error: "INVALID_IDEMPOTENCY_KEY",
        message: `Header Idempotency-Key harus ${minLength}–${maxLength} karakter alfanumerik aman.`,
      });
      return;
    }

    (req as AuthenticatedRequest).idempotencyKey = key;
    next();
  };
}
