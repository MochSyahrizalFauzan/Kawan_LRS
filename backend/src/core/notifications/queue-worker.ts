import { EmailEventType, EmailLogStatus, type PrismaClient } from "@prisma/client";
import { Worker, type Job, type Queue } from "bullmq";
import { prisma as defaultPrisma } from "../prisma.js";
import { resolveMailerConfig, sendMailViaDriver, type MailDriverDeps, type MailerDriverName } from "./drivers.js";
import {
  buildBullMqConnectionOptions,
  createNotificationQueue,
  NOTIFICATION_QUEUE_NAME,
  SEND_EMAIL_JOB_NAME,
  type EnqueueNotificationDeps,
  type EnqueueNotificationInput,
  type EnqueueNotificationResult,
  type NotificationJobData,
  type NotificationRecipientTarget,
  type NotificationWorkerDeps,
  type SendEmailJobData,
} from "./queue-connection.js";
import { mapEventNameToPrismaEnum, renderNotificationEmail } from "./templates.js";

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
        : { notifyComplaint: true };

  return client.notificationRecipient.findMany({
    where: { isActive: true, ...filterFlag },
    select: { id: true, name: true, email: true },
  });
}

async function enqueueSingleRecipient(params: {
  readonly input: EnqueueNotificationInput;
  readonly recipient: NotificationRecipientTarget;
  readonly eventType: EmailEventType;
  readonly driver: MailerDriverName;
  readonly prismaClient: PrismaClient;
  readonly queue: Queue<NotificationJobData> | null;
}): Promise<{ readonly emailLogId: string; readonly queued: boolean }> {
  const { input, recipient, eventType, driver, prismaClient, queue } = params;
  const rendered = renderNotificationEmail(input.eventName, {
    ...input.payload,
    driver,
    recipientName: input.payload.recipientName ?? recipient.name ?? recipient.email,
  });

  const logRow = await prismaClient.emailLog.create({
    data: {
      eventType,
      driver,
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
    return { emailLogId: logRow.id, queued: true };
  } catch (enqueueErr) {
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
      .catch(() => undefined);
    return { emailLogId: logRow.id, queued: false };
  }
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
      return { ok: true, eventType, targetedCount: 0, queuedCount: 0, failedCount: 0, emailLogIds: [] };
    }

    const queue = deps.queue !== undefined ? deps.queue : (ownedQueue = createNotificationQueue());

    for (const recipient of recipients) {
      const outcome = await enqueueSingleRecipient({
        input,
        recipient,
        eventType,
        driver: config.driver,
        prismaClient,
        queue,
      });
      emailLogIds.push(outcome.emailLogId);
      if (outcome.queued) queuedCount += 1;
      else failedCount += 1;
    }

    return { ok: failedCount === 0, eventType, targetedCount, queuedCount, failedCount, emailLogIds };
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

async function processSendEmailJob(params: {
  readonly data: SendEmailJobData;
  readonly attemptNumber: number;
  readonly prismaClient: PrismaClient;
  readonly mailDriverDeps?: MailDriverDeps;
}) {
  const { data, attemptNumber, prismaClient, mailDriverDeps } = params;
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
      mailDriverDeps,
    );

    const nextStatus = result.status === "LOGGED" ? EmailLogStatus.LOGGED : EmailLogStatus.SENT;
    await prismaClient.emailLog.updateMany({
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
      .updateMany({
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
        return deps.onSlaCheckJob ? deps.onSlaCheckJob() : { skipped: true };
      }

      return processSendEmailJob({
        data: job.data,
        attemptNumber: job.attemptsMade + 1,
        prismaClient,
        mailDriverDeps: deps.mailDriverDeps,
      });
    },
    {
      connection: deps.connection ?? buildBullMqConnectionOptions(),
      concurrency: deps.concurrency ?? 5,
    },
  );
}
