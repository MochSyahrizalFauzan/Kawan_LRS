import { EmailEventType, EmailLogStatus, type PrismaClient } from "@prisma/client";
import { Queue, Worker, type ConnectionOptions, type Job, type JobsOptions } from "bullmq";
import { prisma as defaultPrisma } from "../prisma.js";
import {
  resolveMailerConfig,
  sendMailViaDriver,
  type MailDriverDeps,
  type MailerDriverName,
} from "./drivers.js";
import {
  mapEventNameToPrismaEnum,
  renderNotificationEmail,
  type NotificationEventName,
  type NotificationTemplatePayload,
} from "./templates.js";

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

export function buildBullMqConnectionOptions(
  redisUrl: string = process.env.REDIS_URL ?? "redis://localhost:6379",
): ConnectionOptions {
  try {
    const parsed = new URL(redisUrl);
    const dbNum = parsed.pathname && parsed.pathname.length > 1 ? Number.parseInt(parsed.pathname.slice(1), 10) : 0;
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

export function createNotificationQueue(options: {
  readonly queueName?: string;
  readonly connection?: ConnectionOptions;
  readonly defaultJobOptions?: JobsOptions;
} = {}): Queue<NotificationJobData> {
  return new Queue<NotificationJobData>(options.queueName ?? NOTIFICATION_QUEUE_NAME, {
    connection: options.connection ?? buildBullMqConnectionOptions(),
    defaultJobOptions: {
      ...DEFAULT_NOTIFICATION_JOB_OPTIONS,
      ...(options.defaultJobOptions ?? {}),
    },
  });
}

async function resolveRecipientsForEvent(
  eventType: EmailEventType,
  explicitRecipients: readonly NotificationRecipientTarget[] | undefined,
  client: PrismaClient,
): Promise<NotificationRecipientTarget[]> {
  if (explicitRecipients && explicitRecipients.length > 0) {
    return [...explicitRecipients];
  }

  if (eventType === EmailEventType.TEST_EMAIL) {
    return [];
  }

  const filterFlag =
    eventType === EmailEventType.SURVEY_SUBMITTED
      ? { notifySurvey: true }
      : eventType === EmailEventType.SURVEY_LOW_SCORE
        ? { notifyLowScore: true }
        : { notifyComplaint: true }; // COMPLAINT_SUBMITTED & SLA_BREACH_ALERT -> notifyComplaint: true

  const rows = await client.notificationRecipient.findMany({
    where: {
      isActive: true,
      ...filterFlag,
    },
    select: {
      id: true,
      name: true,
      email: true,
    },
  });

  return rows;
}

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

/**
 * Mengantrekan pengiriman notifikasi email ke BullMQ + mencatat `email_logs`.
 *
 * **Jaminan Isolasi Kegagalan**:
 * Fungsi ini TIDAK PERNAH melempar unhandled error yang menggagalkan transaksi utama
 * penyimpanan survei/keluhan. Jika Redis/BullMQ bermasalah, kegagalan ditangkap dan
 * dicatat langsung ke `email_logs` dengan status `FAILED`.
 */
export async function enqueueNotificationEvent(
  input: EnqueueNotificationInput,
  deps: EnqueueNotificationDeps = {},
): Promise<EnqueueNotificationResult> {
  const prismaClient = deps.prismaClient ?? defaultPrisma;
  const eventType = mapEventNameToPrismaEnum(input.eventName);
  const emailLogIds: string[] = [];
  let queuedCount = 0;
  let failedCount = 0;
  let targetedCount = 0;

  let ownedQueue: Queue<NotificationJobData> | null = null;

  try {
    const config = await resolveMailerConfig({
      prismaClient,
      driverOverride: input.driverOverride,
    });

    const recipients = await resolveRecipientsForEvent(eventType, input.explicitRecipients, prismaClient);
    targetedCount = recipients.length;

    if (recipients.length === 0) {
      return {
        ok: true,
        eventType,
        targetedCount: 0,
        queuedCount: 0,
        failedCount: 0,
        emailLogIds: [],
      };
    }

    const queue = deps.queue !== undefined ? deps.queue : (ownedQueue = createNotificationQueue());

    for (const recipient of recipients) {
      const rendered = renderNotificationEmail(input.eventName, {
        ...input.payload,
        driver: config.driver,
        recipientName: input.payload.recipientName ?? recipient.name ?? recipient.email,
      });

      const logRow = await prismaClient.emailLog.create({
        data: {
          eventType,
          driver: config.driver,
          recipientId: recipient.id ?? null,
          recipientEmail: recipient.email.trim(),
          subject: rendered.subject.slice(0, 191),
          status: EmailLogStatus.QUEUED,
          attemptCount: 0,
          payloadSummary: rendered.payloadSummary,
          referenceNo: input.referenceNo ?? input.payload.ticketNo ?? input.payload.referenceNo ?? null,
        },
        select: { id: true },
      });
      emailLogIds.push(logRow.id);

      try {
        if (!queue) {
          throw new Error("Antrean notifikasi BullMQ tidak tersedia.");
        }

        const jobData: SendEmailJobData = {
          kind: "SEND_EMAIL",
          emailLogId: logRow.id,
          eventType,
          recipientEmail: recipient.email.trim(),
          recipientName: recipient.name ?? null,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          driverOverride: input.driverOverride,
        };

        await queue.add(SEND_EMAIL_JOB_NAME, jobData, input.jobOptions);
        queuedCount += 1;
      } catch (enqueueErr) {
        failedCount += 1;
        const errMsg = enqueueErr instanceof Error ? enqueueErr.message : String(enqueueErr);
        await prismaClient.emailLog
          .update({
            where: { id: logRow.id },
            data: {
              status: EmailLogStatus.FAILED,
              attemptCount: 1,
              errorMessage: errMsg.slice(0, 1000),
            },
          })
          .catch(() => {
            // Hindari error sekunder membocorkan exception ke alur utama
          });
      }
    }

    return {
      ok: failedCount === 0,
      eventType,
      targetedCount,
      queuedCount,
      failedCount,
      emailLogIds,
    };
  } catch (outerErr) {
    const errMsg = outerErr instanceof Error ? outerErr.message : String(outerErr);
    return {
      ok: false,
      eventType,
      targetedCount,
      queuedCount,
      failedCount: Math.max(failedCount, 1),
      emailLogIds,
      error: errMsg,
    };
  } finally {
    if (ownedQueue) {
      await ownedQueue.close().catch(() => undefined);
    }
  }
}

export interface NotificationWorkerDeps {
  readonly queueName?: string;
  readonly connection?: ConnectionOptions;
  readonly prismaClient?: PrismaClient;
  readonly mailDriverDeps?: MailDriverDeps;
  readonly onSlaCheckJob?: () => Promise<unknown>;
  readonly concurrency?: number;
}

/**
 * Worker BullMQ untuk memproses pengiriman email (auto-retry + update `email_logs`)
 * dan repeatable job pengecekan SLA 48 jam.
 */
export function createNotificationWorker(deps: NotificationWorkerDeps = {}): Worker<NotificationJobData> {
  const prismaClient = deps.prismaClient ?? defaultPrisma;

  return new Worker<NotificationJobData>(
    deps.queueName ?? NOTIFICATION_QUEUE_NAME,
    async (job: Job<NotificationJobData>) => {
      if (job.data.kind === "SLA_CHECK") {
        if (deps.onSlaCheckJob) {
          return deps.onSlaCheckJob();
        }
        return { skipped: true };
      }

      const data = job.data;
      const attemptNumber = job.attemptsMade + 1;

      try {
        const config = await resolveMailerConfig({
          prismaClient,
          driverOverride: data.driverOverride,
        });

        const result = await sendMailViaDriver(
          {
            toEmail: data.recipientEmail,
            toName: data.recipientName,
            subject: data.subject,
            html: data.html,
            text: data.text,
          },
          config,
          deps.mailDriverDeps,
        );

        const nextStatus = result.status === "LOGGED" ? EmailLogStatus.LOGGED : EmailLogStatus.SENT;
        await prismaClient.emailLog.update({
          where: { id: data.emailLogId },
          data: {
            driver: result.driver,
            status: nextStatus,
            attemptCount: attemptNumber,
            errorMessage: null,
            sentAt: new Date(),
          },
        });

        return result;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        await prismaClient.emailLog
          .update({
            where: { id: data.emailLogId },
            data: {
              status: EmailLogStatus.FAILED,
              attemptCount: attemptNumber,
              errorMessage: errMsg.slice(0, 1000),
            },
          })
          .catch(() => undefined);

        // Lempar ulang agar BullMQ menjalankan auto-retry dengan exponential backoff
        throw err;
      }
    },
    {
      connection: deps.connection ?? buildBullMqConnectionOptions(),
      concurrency: deps.concurrency ?? 5,
    },
  );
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
