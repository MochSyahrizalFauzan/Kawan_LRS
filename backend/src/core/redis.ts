import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { Redis, type RedisOptions } from "ioredis";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
for (const candidate of [
  path.resolve(process.cwd(), ".env"),
  path.resolve(process.cwd(), "../.env"),
  path.resolve(currentDir, "../../.env"),
  path.resolve(currentDir, "../../../.env"),
  path.resolve(currentDir, "../../../../.env"),
]) {
  if (existsSync(candidate)) {
    dotenv.config({ path: candidate, override: false });
  }
}

const globalForRedis = globalThis as unknown as {
  kawanRedis?: Redis;
};

export function createRedisClient(
  url: string = process.env.REDIS_URL ?? "redis://localhost:6379",
  overrides: RedisOptions = {},
): Redis {
  const client = new Redis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    enableOfflineQueue: false,
    retryStrategy(times: number): number | null {
      // Fail fast pada beberapa percobaan awal agar fallback berjalan mulus
      if (times > 3) {
        return null;
      }
      return Math.min(times * 200, 1000);
    },
    ...overrides,
  });

  // Hindari unhandled error event crash saat Redis sedang tidak tersedia
  client.on("error", () => {
    // Ditangani secara graceful oleh pemanggil (rate limiter & CSI cache)
  });

  return client;
}

/**
 * Singleton Redis client (`ioredis`) dengan koneksi lazy.
 * Aman di-import pada unit test tanpa langsung membuka koneksi TCP.
 */
export function getRedisClient(): Redis {
  if (!globalForRedis.kawanRedis) {
    globalForRedis.kawanRedis = createRedisClient();
  }
  return globalForRedis.kawanRedis;
}

/**
 * Memastikan koneksi lazy terbuka dan merespons `PING`.
 * Mengembalikan `false` jika Redis tidak dapat dijangkau (tanpa melempar error).
 */
export async function ensureRedisConnected(client: Redis = getRedisClient()): Promise<boolean> {
  try {
    if (client.status === "wait") {
      await client.connect();
    }
    if (client.status !== "ready") {
      return false;
    }
    const pong = await client.ping();
    return pong === "PONG";
  } catch {
    return false;
  }
}

/**
 * Menutup koneksi Redis secara aman (graceful shutdown / pengujian).
 */
export async function disconnectRedis(client?: Redis): Promise<void> {
  const target = client ?? globalForRedis.kawanRedis;
  if (!target) {
    return;
  }

  try {
    if (target.status === "ready" || target.status === "connecting") {
      await target.quit();
    } else {
      target.disconnect();
    }
  } catch {
    target.disconnect();
  } finally {
    if (!client) {
      globalForRedis.kawanRedis = undefined;
    }
  }
}
