import type { EmailEventType, PrismaClient } from "@prisma/client";
import { Queue, type ConnectionOptions, type JobsOptions, type Worker } from "bullmq";
import type { MailDriverDeps, MailerDriverName } from "./drivers.js";
import type { NotificationEventName, NotificationTemplatePayload } from "./templates.js";

export const NOTIFICATION_QUEUE_NAME = "kawan-notifications" as const;
export const SEND_EMAIL_JOB_NAME = "send-email" as const;
export const SLA_CHECK_JOB_NAME = "sla-check" as const;

export interface NotificationRecipientTarget {
  readonly id?: string | null;
  readonly name?: string | null;
  readonly email: string;
}

export interface SendEmailJobData {
  readonly kind: "SEND_EMAIL";
  readonly emailLogId: string;
  readonly eventType: EmailEventType;
  readonly recipientEmail: string;
  readonly recipientName?: string | null;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
  readonly driverOverride?: MailerDriverName;
}

export interface SlaCheckJobData {
  readonly kind: "SLA_CHECK";
}

export type NotificationJobData = SendEmailJobData | SlaCheckJobData;

export interface EnqueueNotificationInput {
  readonly eventName: NotificationEventName;
  readonly payload: NotificationTemplatePayload;
  readonly referenceNo?: string | null;
  readonly explicitRecipients?: readonly NotificationRecipientTarget[];
  readonly driverOverride?: MailerDriverName;
  readonly jobOptions?: JobsOptions;
}

export interface EnqueueNotificationDeps {
  readonly prismaClient?: PrismaClient;
  readonly queue?: Queue<NotificationJobData> | null;
}

export interface EnqueueNotificationResult {
  readonly ok: boolean;
  readonly eventType: EmailEventType;
  readonly targetedCount: number;
  readonly queuedCount: number;
  readonly failedCount: number;
  readonly emailLogIds: readonly string[];
  readonly error?: string;
}

export interface NotificationWorkerDeps {
  readonly queueName?: string;
  readonly connection?: ConnectionOptions;
  readonly prismaClient?: PrismaClient;
  readonly mailDriverDeps?: MailDriverDeps;
  readonly onSlaCheckJob?: () => Promise<unknown>;
  readonly concurrency?: number;
}

export function buildBullMqConnectionOptions(
  redisUrl: string = process.env.REDIS_URL ?? "redis://localhost:6379",
): ConnectionOptions {
  try {
    const parsed = new URL(redisUrl);
    const dbNum =
      parsed.pathname && parsed.pathname.length > 1 ? Number.parseInt(parsed.pathname.slice(1), 10) : 0;
    return {
      host: parsed.hostname || "localhost",
      port: parsed.port ? Number.parseInt(parsed.port, 10) : 6379,
      username: parsed.username || undefined,
      password: parsed.password || undefined,
      db: Number.isInteger(dbNum) && dbNum >= 0 ? dbNum : 0,
      maxRetriesPerRequest: null,
    };
  } catch {
    return {
      host: "localhost",
      port: 6379,
      maxRetriesPerRequest: null,
    };
  }
}

export const DEFAULT_NOTIFICATION_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: {
    type: "exponential",
    delay: 2000,
  },
  removeOnComplete: 500,
  removeOnFail: 1000,
};

export function createNotificationQueue(
  options: {
    readonly queueName?: string;
    readonly connection?: ConnectionOptions;
    readonly defaultJobOptions?: JobsOptions;
  } = {},
): Queue<NotificationJobData> {
  return new Queue<NotificationJobData>(options.queueName ?? NOTIFICATION_QUEUE_NAME, {
    connection: options.connection ?? buildBullMqConnectionOptions(),
    defaultJobOptions: {
      ...DEFAULT_NOTIFICATION_JOB_OPTIONS,
      ...(options.defaultJobOptions ?? {}),
    },
  });
}

/**
 * Menutup Worker dan Queue BullMQ secara bersih (mencegah hanging handle saat shutdown / test).
 */
export async function closeNotificationResources(resources: {
  readonly worker?: Worker<NotificationJobData> | null;
  readonly queue?: Queue<NotificationJobData> | null;
}): Promise<void> {
  if (resources.worker) {
    await resources.worker.close();
  }
  if (resources.queue) {
    await resources.queue.close();
  }
}
