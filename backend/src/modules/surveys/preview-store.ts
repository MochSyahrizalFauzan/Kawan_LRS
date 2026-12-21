import { randomBytes } from "node:crypto";
import type { ImportBatchMode } from "@kawan-lrs/shared";
import type { Redis } from "ioredis";
import type { SurveyImportPreview } from "../../core/excel-report/index.js";
import { ensureRedisConnected, getRedisClient } from "../../core/redis.js";

const PREVIEW_KEY_PREFIX = "kawan:import-preview";
export const IMPORT_PREVIEW_TTL_SECONDS = 900; // 15 menit

export interface StoredSurveyImportPreview {
  readonly userId: string;
  readonly fileName: string;
  readonly mode: ImportBatchMode;
  readonly preview: SurveyImportPreview;
  readonly expiresAtMs: number;
}

const memoryPreviewStore = new Map<string, StoredSurveyImportPreview>();

function rehydrateSurveyPreview(raw: SurveyImportPreview): SurveyImportPreview {
  return {
    ...raw,
    validRecords: raw.validRecords.map((rec) => ({
      ...rec,
      submittedAt: rec.submittedAt instanceof Date ? rec.submittedAt : new Date(rec.submittedAt),
    })),
  };
}

function pruneExpiredMemory(): void {
  const now = Date.now();
  for (const [token, entry] of memoryPreviewStore.entries()) {
    if (entry.expiresAtMs <= now) {
      memoryPreviewStore.delete(token);
    }
  }
}

/**
 * Menyimpan pratinjau impor survei sementara (`previewToken`, TTL 15 menit, terikat `userId`)
 * di Redis dengan fallback memori aman.
 */
export async function saveSurveyImportPreview(
  input: {
    readonly userId: string;
    readonly fileName: string;
    readonly mode: ImportBatchMode;
    readonly preview: SurveyImportPreview;
  },
  redisClient?: Redis | null,
): Promise<{ token: string; expiresInSeconds: number }> {
  const token = randomBytes(24).toString("hex");
  const entry: StoredSurveyImportPreview = {
    userId: input.userId,
    fileName: input.fileName,
    mode: input.mode,
    preview: input.preview,
    expiresAtMs: Date.now() + IMPORT_PREVIEW_TTL_SECONDS * 1000,
  };

  const redis = redisClient === undefined ? getRedisClient() : redisClient;
  let storedInRedis = false;
  if (redis) {
    try {
      const connected = await ensureRedisConnected(redis);
      if (connected) {
        await redis.set(
          `${PREVIEW_KEY_PREFIX}:${token}`,
          JSON.stringify(entry),
          "EX",
          IMPORT_PREVIEW_TTL_SECONDS,
        );
        storedInRedis = true;
      }
    } catch {
      storedInRedis = false;
    }
  }

  if (!storedInRedis) {
    pruneExpiredMemory();
    memoryPreviewStore.set(token, entry);
  }

  return { token, expiresInSeconds: IMPORT_PREVIEW_TTL_SECONDS };
}

/**
 * Mengambil dan menghapus (single-use) pratinjau impor berdasarkan `previewToken` + `userId`,
 * sekaligus merehidrasi seluruh `submittedAt` menjadi objek `Date`.
 */
export async function consumeSurveyImportPreview(
  token: string,
  userId: string,
  redisClient?: Redis | null,
): Promise<StoredSurveyImportPreview | null> {
  const redisKey = `${PREVIEW_KEY_PREFIX}:${token}`;
  const redis = redisClient === undefined ? getRedisClient() : redisClient;

  let entry: StoredSurveyImportPreview | null = null;
  let fromRedis = false;

  if (redis) {
    try {
      const connected = await ensureRedisConnected(redis);
      if (connected) {
        const raw = await redis.get(redisKey);
        if (raw) {
          entry = JSON.parse(raw) as StoredSurveyImportPreview;
          fromRedis = true;
        }
      }
    } catch {
      // Fall back to memory store
    }
  }

  if (!entry) {
    pruneExpiredMemory();
    entry = memoryPreviewStore.get(token) ?? null;
  }

  if (!entry) return null;
  if (entry.expiresAtMs <= Date.now()) {
    memoryPreviewStore.delete(token);
    return null;
  }
  if (entry.userId !== userId) {
    return null;
  }

  // Single-use: hapus token setelah diverifikasi milik user
  if (fromRedis && redis) {
    await redis.del(redisKey).catch(() => undefined);
  }
  memoryPreviewStore.delete(token);

  return {
    ...entry,
    preview: rehydrateSurveyPreview(entry.preview),
  };
}
