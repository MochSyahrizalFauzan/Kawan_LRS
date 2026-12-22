import { randomBytes } from "node:crypto";
import type { ImportBatchMode } from "@kawan-lrs/shared";
import type { Redis } from "ioredis";
import { ensureRedisConnected, getRedisClient } from "../redis.js";
import type { ComplaintImportPreview, SurveyImportPreview } from "./parser.js";

const SURVEY_PREVIEW_PREFIX = "kawan:import-preview:survey";
const COMPLAINT_PREVIEW_PREFIX = "kawan:import-preview:complaint";
export const IMPORT_PREVIEW_TTL_SECONDS = 900; // 15 menit

export interface StoredImportPreview<TPreview> {
  readonly userId: string;
  readonly fileName: string;
  readonly mode: ImportBatchMode;
  readonly preview: TPreview;
  readonly expiresAtMs: number;
}

export type StoredSurveyImportPreview = StoredImportPreview<SurveyImportPreview>;
export type StoredComplaintImportPreview = StoredImportPreview<ComplaintImportPreview>;

const memoryPreviewStore = new Map<string, StoredImportPreview<unknown>>();

function rehydrateSurveyPreview(raw: SurveyImportPreview): SurveyImportPreview {
  return {
    ...raw,
    validRecords: raw.validRecords.map((rec) => ({
      ...rec,
      submittedAt: rec.submittedAt instanceof Date ? rec.submittedAt : new Date(rec.submittedAt),
    })),
  };
}

function rehydrateComplaintPreview(raw: ComplaintImportPreview): ComplaintImportPreview {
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
  for (const [key, entry] of memoryPreviewStore.entries()) {
    if (entry.expiresAtMs <= now) {
      memoryPreviewStore.delete(key);
    }
  }
}

async function savePreviewInternal<TPreview>(
  prefix: string,
  input: {
    readonly userId: string;
    readonly fileName: string;
    readonly mode: ImportBatchMode;
    readonly preview: TPreview;
  },
  redisClient?: Redis | null,
): Promise<{ token: string; expiresInSeconds: number }> {
  const token = randomBytes(24).toString("hex");
  const fullKey = `${prefix}:${token}`;
  const entry: StoredImportPreview<TPreview> = {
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
        await redis.set(fullKey, JSON.stringify(entry), "EX", IMPORT_PREVIEW_TTL_SECONDS);
        storedInRedis = true;
      }
    } catch {
      storedInRedis = false;
    }
  }

  if (!storedInRedis) {
    pruneExpiredMemory();
    memoryPreviewStore.set(fullKey, entry);
  }

  return { token, expiresInSeconds: IMPORT_PREVIEW_TTL_SECONDS };
}

async function readPreviewFromRedis<TPreview>(
  redis: Redis | null,
  fullKey: string,
): Promise<StoredImportPreview<TPreview> | null> {
  if (!redis) return null;
  try {
    const connected = await ensureRedisConnected(redis);
    if (!connected) return null;
    const raw = await redis.get(fullKey);
    return raw ? (JSON.parse(raw) as StoredImportPreview<TPreview>) : null;
  } catch {
    // Fall back to memory store
    return null;
  }
}

async function consumePreviewInternal<TPreview>(
  prefix: string,
  token: string,
  userId: string,
  rehydrate: (raw: TPreview) => TPreview,
  redisClient?: Redis | null,
): Promise<StoredImportPreview<TPreview> | null> {
  const fullKey = `${prefix}:${token}`;
  const redis = redisClient === undefined ? getRedisClient() : redisClient;

  let entry = await readPreviewFromRedis<TPreview>(redis, fullKey);
  const fromRedis = entry !== null;

  if (!entry) {
    pruneExpiredMemory();
    entry = (memoryPreviewStore.get(fullKey) as StoredImportPreview<TPreview> | undefined) ?? null;
  }

  if (!entry) return null;
  if (entry.expiresAtMs <= Date.now()) {
    memoryPreviewStore.delete(fullKey);
    return null;
  }
  if (entry.userId !== userId) {
    return null;
  }

  if (fromRedis && redis) {
    await redis.del(fullKey).catch(() => undefined);
  }
  memoryPreviewStore.delete(fullKey);

  return {
    ...entry,
    preview: rehydrate(entry.preview),
  };
}

export async function saveSurveyImportPreview(
  input: {
    readonly userId: string;
    readonly fileName: string;
    readonly mode: ImportBatchMode;
    readonly preview: SurveyImportPreview;
  },
  redisClient?: Redis | null,
): Promise<{ token: string; expiresInSeconds: number }> {
  return savePreviewInternal(SURVEY_PREVIEW_PREFIX, input, redisClient);
}

export async function consumeSurveyImportPreview(
  token: string,
  userId: string,
  redisClient?: Redis | null,
): Promise<StoredSurveyImportPreview | null> {
  return consumePreviewInternal(
    SURVEY_PREVIEW_PREFIX,
    token,
    userId,
    rehydrateSurveyPreview,
    redisClient,
  );
}

export async function saveComplaintImportPreview(
  input: {
    readonly userId: string;
    readonly fileName: string;
    readonly mode: ImportBatchMode;
    readonly preview: ComplaintImportPreview;
  },
  redisClient?: Redis | null,
): Promise<{ token: string; expiresInSeconds: number }> {
  return savePreviewInternal(COMPLAINT_PREVIEW_PREFIX, input, redisClient);
}

export async function consumeComplaintImportPreview(
  token: string,
  userId: string,
  redisClient?: Redis | null,
): Promise<StoredComplaintImportPreview | null> {
  return consumePreviewInternal(
    COMPLAINT_PREVIEW_PREFIX,
    token,
    userId,
    rehydrateComplaintPreview,
    redisClient,
  );
}
