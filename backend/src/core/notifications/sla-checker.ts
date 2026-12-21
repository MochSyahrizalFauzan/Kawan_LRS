import { SYSTEM_TIMEZONE } from "@kawan-lrs/shared";
import { ComplaintStatus, EmailEventType, EmailLogStatus, type PrismaClient } from "@prisma/client";
import type { Queue } from "bullmq";
import { getWibTimestampParts } from "../auth-security/index.js";
import { prisma as defaultPrisma } from "../prisma.js";
import {
  SLA_CHECK_JOB_NAME,
  enqueueNotificationEvent,
  type NotificationJobData,
  type NotificationRecipientTarget,
} from "./queue.js";

export const SLA_SCHEDULER_ID = "kawan-sla-48h-checker" as const;
export const DEFAULT_SLA_CHECK_CRON = "*/15 * * * *" as const;
export const DEFAULT_SLA_COOLDOWN_HOURS = 24 as const;

export interface CheckSlaBreachesOptions {
  readonly prismaClient?: PrismaClient;
  readonly queue?: Queue<NotificationJobData> | null;
  readonly now?: Date;
  readonly cooldownHours?: number;
  readonly explicitRecipients?: readonly NotificationRecipientTarget[];
}

export interface CheckSlaBreachesResult {
  readonly checkedAtWib: string;
  readonly breachedCount: number;
  readonly alertedTicketNos: readonly string[];
  readonly skippedAntiSpamTicketNos: readonly string[];
}

/**
 * Mendeteksi tiket keluhan berstatus `OPEN` atau `IN_PROGRESS` yang melewati `slaDueAt` (48 jam WIB),
 * lalu memicu notifikasi `SLA_BREACH_ALERT` ke penerima `notifyComplaint: true` dengan
 * deduplikasi anti-spam berbasis jendela cooldown (default 24 jam) di `email_logs`.
 */
export async function checkSlaBreaches(options: CheckSlaBreachesOptions = {}): Promise<CheckSlaBreachesResult> {
  const prismaClient = options.prismaClient ?? defaultPrisma;
  const now = options.now ?? new Date();
  const cooldownHours = options.cooldownHours ?? DEFAULT_SLA_COOLDOWN_HOURS;
  const cooldownCutoff = new Date(now.getTime() - cooldownHours * 60 * 60 * 1000);
  const checkedAtWib = getWibTimestampParts(now).isoWib;

  const breachedComplaints = await prismaClient.complaint.findMany({
    where: {
      status: {
        in: [ComplaintStatus.OPEN, ComplaintStatus.IN_PROGRESS],
      },
      slaDueAt: {
        lt: now,
      },
    },
    select: {
      id: true,
      ticketNo: true,
      projectNameSnapshot: true,
      status: true,
      description: true,
      slaDueAt: true,
    },
    orderBy: {
      slaDueAt: "asc",
    },
  });

  if (breachedComplaints.length === 0) {
    return {
      checkedAtWib,
      breachedCount: 0,
      alertedTicketNos: [],
      skippedAntiSpamTicketNos: [],
    };
  }

  const ticketNos = breachedComplaints.map((c) => c.ticketNo);
  const recentAlerts = await prismaClient.emailLog.findMany({
    where: {
      eventType: EmailEventType.SLA_BREACH_ALERT,
      referenceNo: { in: ticketNos },
      status: {
        in: [EmailLogStatus.QUEUED, EmailLogStatus.SENT, EmailLogStatus.LOGGED],
      },
      createdAt: {
        gte: cooldownCutoff,
      },
    },
    select: {
      referenceNo: true,
    },
  });

  const recentlyAlertedSet = new Set<string>(
    recentAlerts.map((a) => a.referenceNo).filter((ref): ref is string => Boolean(ref)),
  );

  const alertedTicketNos: string[] = [];
  const skippedAntiSpamTicketNos: string[] = [];

  for (const complaint of breachedComplaints) {
    if (recentlyAlertedSet.has(complaint.ticketNo)) {
      skippedAntiSpamTicketNos.push(complaint.ticketNo);
      continue;
    }

    const overdueHours = Math.max(0, (now.getTime() - complaint.slaDueAt.getTime()) / (60 * 60 * 1000));
    const slaDueAtWib = getWibTimestampParts(complaint.slaDueAt).isoWib;

    const result = await enqueueNotificationEvent(
      {
        eventName: "SLA_BREACH_ALERT",
        referenceNo: complaint.ticketNo,
        explicitRecipients: options.explicitRecipients,
        payload: {
          ticketNo: complaint.ticketNo,
          projectName: complaint.projectNameSnapshot,
          status: complaint.status,
          description: complaint.description.slice(0, 300),
          slaDueAtWib,
          overdueHours,
          timestampWib: checkedAtWib,
        },
      },
      {
        prismaClient,
        queue: options.queue,
      },
    );

    if (result.queuedCount > 0 || result.emailLogIds.length > 0) {
      alertedTicketNos.push(complaint.ticketNo);
      recentlyAlertedSet.add(complaint.ticketNo);
    }
  }

  return {
    checkedAtWib,
    breachedCount: breachedComplaints.length,
    alertedTicketNos,
    skippedAntiSpamTicketNos,
  };
}

/**
 * Mendaftarkan repeatable job pengecekan SLA 48 jam menggunakan `upsertJobScheduler` (BullMQ v5)
 * dengan ID scheduler tetap (`kawan-sla-48h-checker`) sehingga 100% idempotent saat server restart.
 */
export async function registerSlaRepeatableJob(
  queue: Queue<NotificationJobData>,
  cronPattern: string = DEFAULT_SLA_CHECK_CRON,
): Promise<{ schedulerId: string; pattern: string; timezone: string }> {
  await queue.upsertJobScheduler(
    SLA_SCHEDULER_ID,
    {
      pattern: cronPattern,
      tz: SYSTEM_TIMEZONE,
    },
    {
      name: SLA_CHECK_JOB_NAME,
      data: { kind: "SLA_CHECK" },
    },
  );

  return {
    schedulerId: SLA_SCHEDULER_ID,
    pattern: cronPattern,
    timezone: SYSTEM_TIMEZONE,
  };
}
