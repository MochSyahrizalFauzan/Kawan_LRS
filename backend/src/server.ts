import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SYSTEM_TIMEZONE } from "@kawan-lrs/shared";
import type { Queue, Worker } from "bullmq";
import dotenv from "dotenv";
import { createApp } from "./app.js";
import {
  DEFAULT_SLA_CHECK_CRON,
  checkSlaBreaches,
  closeNotificationResources,
  createNotificationQueue,
  createNotificationWorker,
  registerSlaRepeatableJob,
  type NotificationJobData,
} from "./core/notifications/index.js";
import { disconnectPrisma } from "./core/prisma.js";
import { disconnectRedis } from "./core/redis.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
for (const candidate of [
  path.resolve(process.cwd(), ".env"),
  path.resolve(process.cwd(), "../.env"),
  path.resolve(currentDir, "../.env"),
  path.resolve(currentDir, "../../.env"),
  path.resolve(currentDir, "../../../.env"),
]) {
  if (existsSync(candidate)) {
    dotenv.config({ path: candidate, override: false });
  }
}

process.env.TZ = SYSTEM_TIMEZONE;

function shouldEnableBackgroundWorkers(): boolean {
  const raw = process.env.ENABLE_BACKGROUND_WORKERS;
  if (raw !== undefined && raw.trim() !== "") {
    return raw.trim().toLowerCase() !== "false" && raw.trim() !== "0";
  }
  return process.env.NODE_ENV !== "test";
}

const port = Number(process.env.BACKEND_PORT ?? process.env.PORT ?? 4000);
const app = createApp();

let notificationQueue: Queue<NotificationJobData> | null = null;
let notificationWorker: Worker<NotificationJobData> | null = null;

async function startBackgroundWorkers(): Promise<void> {
  if (!shouldEnableBackgroundWorkers()) {
    console.info("[kawan-lrs:backend] Background workers disabled via configuration.");
    return;
  }

  const slaCron = (process.env.SLA_CRON_EXPRESSION ?? DEFAULT_SLA_CHECK_CRON).trim() || DEFAULT_SLA_CHECK_CRON;

  try {
    const queue = createNotificationQueue();
    queue.on("error", (err) => {
      console.warn("[kawan-lrs:worker] Notification queue warning:", err.message);
    });
    notificationQueue = queue;

    const worker = createNotificationWorker({
      onSlaCheckJob: async () => checkSlaBreaches({ queue }),
    });
    worker.on("error", (err) => {
      console.warn("[kawan-lrs:worker] Notification worker warning:", err.message);
    });
    notificationWorker = worker;

    const registered = await registerSlaRepeatableJob(queue, slaCron);
    console.info(
      `[kawan-lrs:worker] BullMQ Notification Worker & SLA 48h Cron aktif (${registered.pattern} ${registered.timezone}).`,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(
      `[kawan-lrs:worker] Gagal menginisialisasi BullMQ/SLA worker (HTTP server tetap berjalan): ${message}`,
    );
  }
}

const server = app.listen(port, () => {
  console.info(
    `[kawan-lrs:backend] Listening on http://localhost:${port} (TZ=${process.env.TZ})`,
  );
  void startBackgroundWorkers();
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;

  console.info(`[kawan-lrs:backend] Received ${signal}, shutting down gracefully...`);

  const forceExitTimer = setTimeout(() => {
    console.error("[kawan-lrs:backend] Forced exit after 10s graceful shutdown timeout.");
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  try {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await closeNotificationResources({
      worker: notificationWorker,
      queue: notificationQueue,
    }).catch((err) => {
      console.warn("[kawan-lrs:backend] Error closing BullMQ resources:", (err as Error).message);
    });
    await disconnectRedis().catch(() => undefined);
    await disconnectPrisma().catch(() => undefined);
    clearTimeout(forceExitTimer);
    console.info("[kawan-lrs:backend] Graceful shutdown complete.");
    process.exit(0);
  } catch (err) {
    console.error("[kawan-lrs:backend] Shutdown error:", err);
    process.exit(1);
  }
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
