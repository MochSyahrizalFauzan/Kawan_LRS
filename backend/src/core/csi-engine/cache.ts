import type { Redis } from "ioredis";
import { ensureRedisConnected, getRedisClient } from "../redis.js";
import { normalizeCsiFilter, type CsiFilterParams, type CsiSummaryResult } from "./calculator.js";

export const DEFAULT_CSI_CACHE_PREFIX = "kawan:csi" as const;
export const DEFAULT_CSI_CACHE_TTL_SECONDS = 300 as const;

function versionKey(prefix: string): string {
  return `${prefix}:version`;
}

/**
 * Membangun cache key deterministik berbasis versi namespace + parameter filter terurut.
 */
export function buildCsiCacheKey(
  filter: CsiFilterParams = {},
  version = 1,
  prefix: string = DEFAULT_CSI_CACHE_PREFIX,
): string {
  const norm = normalizeCsiFilter(filter);
  const parts = [
    `proj=${norm.projectId ?? "all"}`,
    `cat=${norm.category ?? "all"}`,
    `from=${norm.fromYear !== null ? `${norm.fromYear}-${String(norm.fromMonth ?? 1).padStart(2, "0")}` : "all"}`,
    `to=${norm.toYear !== null ? `${norm.toYear}-${String(norm.toMonth ?? 12).padStart(2, "0")}` : "all"}`,
  ];
  return `${prefix}:v${version}:${parts.join(":")}`;
}

export interface CsiCacheOptions {
  readonly redisClient?: Redis | null;
  readonly prefix?: string;
  readonly ttlSeconds?: number;
}

async function getCurrentCacheVersion(redis: Redis, prefix: string): Promise<number> {
  const raw = await redis.get(versionKey(prefix));
  const parsed = raw ? Number.parseInt(raw, 10) : 1;
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

/**
 * Membaca hasil agregasi CSI dari cache Redis.
 * Mengembalikan `null` (graceful fallback) bila cache miss atau Redis tidak dapat dijangkau.
 */
export async function getCachedCsiSummary(
  filter: CsiFilterParams = {},
  options: CsiCacheOptions = {},
): Promise<{ key: string; data: CsiSummaryResult } | null> {
  const redis = options.redisClient === undefined ? getRedisClient() : options.redisClient;
  if (!redis) {
    return null;
  }

  const prefix = options.prefix ?? DEFAULT_CSI_CACHE_PREFIX;
  try {
    const connected = await ensureRedisConnected(redis);
    if (!connected) {
      return null;
    }

    const version = await getCurrentCacheVersion(redis, prefix);
    const key = buildCsiCacheKey(filter, version, prefix);
    const raw = await redis.get(key);
    if (!raw) {
      return null;
    }

    return {
      key,
      data: JSON.parse(raw) as CsiSummaryResult,
    };
  } catch {
    return null;
  }
}

/**
 * Menyimpan hasil agregasi CSI ke Redis dengan TTL terukur.
 * Mengembalikan `false` secara graceful jika Redis sedang tidak tersedia.
 */
export async function setCachedCsiSummary(
  filter: CsiFilterParams,
  summary: CsiSummaryResult,
  options: CsiCacheOptions = {},
): Promise<boolean> {
  const redis = options.redisClient === undefined ? getRedisClient() : options.redisClient;
  if (!redis) {
    return false;
  }

  const prefix = options.prefix ?? DEFAULT_CSI_CACHE_PREFIX;
  const ttlSeconds = options.ttlSeconds ?? DEFAULT_CSI_CACHE_TTL_SECONDS;

  try {
    const connected = await ensureRedisConnected(redis);
    if (!connected) {
      return false;
    }

    await redis.set(versionKey(prefix), "1", "NX");
    const version = await getCurrentCacheVersion(redis, prefix);
    const key = buildCsiCacheKey(filter, version, prefix);
    await redis.set(key, JSON.stringify(summary), "EX", ttlSeconds);
    return true;
  } catch {
    return false;
  }
}

export interface InvalidateCsiCacheResult {
  readonly invalidated: boolean;
  readonly newVersion: number | null;
  readonly deletedKeys: number;
}

/**
 * Menginvalidasi seluruh cache CSI di Redis secara otomatis (O(1) version bump + pembersihan key lama via SCAN).
 * Wajib dipanggil setiap kali ada mutasi survei (submit publik, edit metadata, import batch, atau rollback).
 * Tetap aman (tidak melempar error) bila Redis sedang tidak dapat dijangkau.
 */
export async function invalidateCsiCache(
  options: Pick<CsiCacheOptions, "redisClient" | "prefix"> = {},
): Promise<InvalidateCsiCacheResult> {
  const redis = options.redisClient === undefined ? getRedisClient() : options.redisClient;
  if (!redis) {
    return { invalidated: false, newVersion: null, deletedKeys: 0 };
  }

  const prefix = options.prefix ?? DEFAULT_CSI_CACHE_PREFIX;

  try {
    const connected = await ensureRedisConnected(redis);
    if (!connected) {
      return { invalidated: false, newVersion: null, deletedKeys: 0 };
    }

    let newVersion = await redis.incr(versionKey(prefix));
    if (newVersion <= 1) {
      newVersion = await redis.incr(versionKey(prefix));
    }

    // Bersihkan key cache versi sebelumnya secara non-blocking menggunakan SCAN
    let cursor = "0";
    let deletedKeys = 0;
    const pattern = `${prefix}:v*`;

    do {
      const [nextCursor, keys] = await redis.scan(cursor, "MATCH", pattern, "COUNT", 100);
      cursor = nextCursor;
      if (keys.length > 0) {
        deletedKeys += await redis.del(...keys);
      }
    } while (cursor !== "0");

    return {
      invalidated: true,
      newVersion,
      deletedKeys,
    };
  } catch {
    return { invalidated: false, newVersion: null, deletedKeys: 0 };
  }
}
