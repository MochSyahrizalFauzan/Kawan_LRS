import type {
  CreateNotificationRecipientInput,
  ListEmailLogsQuery,
  UpdateNotificationRecipientInput,
} from "@kawan-lrs/shared";
import {
  EmailEventType,
  EmailLogStatus,
  SettingValueType,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
import { prisma as defaultPrisma } from "../../core/prisma.js";

export interface UpsertSettingRow {
  readonly key: string;
  readonly value: string;
  readonly valueType: SettingValueType;
  readonly category: string;
  readonly description: string;
  readonly updatedById: string | null;
}

/**
 * MOD-07 Repository — Akses data Prisma untuk SystemSettings, NotificationRecipients, dan EmailLogs.
 */
export class SettingsRepository {
  readonly moduleCode = "MOD-07";

  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  async getSettingsByKeys(keys: readonly string[]) {
    return this.db.systemSetting.findMany({
      where: { key: { in: [...keys] } },
    });
  }

  async upsertSettings(entries: readonly UpsertSettingRow[]) {
    return this.db.$transaction(
      entries.map((entry) =>
        this.db.systemSetting.upsert({
          where: { key: entry.key },
          update: {
            value: entry.value,
            valueType: entry.valueType,
            category: entry.category,
            updatedById: entry.updatedById,
          },
          create: {
            key: entry.key,
            value: entry.value,
            valueType: entry.valueType,
            category: entry.category,
            description: entry.description,
            updatedById: entry.updatedById,
          },
        }),
      ),
    );
  }

  async listRecipients() {
    return this.db.notificationRecipient.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    });
  }

  async findRecipientById(id: string) {
    return this.db.notificationRecipient.findUnique({ where: { id } });
  }

  async findRecipientByEmail(email: string) {
    return this.db.notificationRecipient.findUnique({
      where: { email: email.trim().toLowerCase() },
    });
  }

  async createRecipient(input: CreateNotificationRecipientInput) {
    return this.db.notificationRecipient.create({
      data: {
        name: input.name,
        email: input.email.toLowerCase(),
        isActive: input.isActive,
        notifySurvey: input.notifySurvey,
        notifyLowScore: input.notifyLowScore,
        notifyComplaint: input.notifyComplaint,
        notes: input.notes ?? null,
      },
    });
  }

  async updateRecipient(id: string, input: UpdateNotificationRecipientInput) {
    return this.db.notificationRecipient.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.email !== undefined ? { email: input.email.toLowerCase() } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.notifySurvey !== undefined ? { notifySurvey: input.notifySurvey } : {}),
        ...(input.notifyLowScore !== undefined ? { notifyLowScore: input.notifyLowScore } : {}),
        ...(input.notifyComplaint !== undefined ? { notifyComplaint: input.notifyComplaint } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
    });
  }

  async deleteRecipient(id: string) {
    return this.db.notificationRecipient.delete({ where: { id } });
  }

  async createEmailLog(params: {
    readonly eventType: EmailEventType;
    readonly driver: string;
    readonly recipientId?: string | null;
    readonly recipientEmail: string;
    readonly subject: string;
    readonly status: EmailLogStatus;
    readonly attemptCount: number;
    readonly errorMessage?: string | null;
    readonly payloadSummary?: string | null;
    readonly referenceNo?: string | null;
    readonly sentAt?: Date | null;
  }) {
    return this.db.emailLog.create({
      data: {
        eventType: params.eventType,
        driver: params.driver,
        recipientId: params.recipientId ?? null,
        recipientEmail: params.recipientEmail,
        subject: params.subject.slice(0, 191),
        status: params.status,
        attemptCount: params.attemptCount,
        errorMessage: params.errorMessage ?? null,
        payloadSummary: params.payloadSummary ?? null,
        referenceNo: params.referenceNo ?? null,
        sentAt: params.sentAt ?? null,
      },
    });
  }

  async listEmailLogs(query: ListEmailLogsQuery) {
    const andClauses: Prisma.EmailLogWhereInput[] = [];
    if (query.eventType) {
      andClauses.push({ eventType: query.eventType });
    }
    if (query.status) {
      andClauses.push({ status: query.status });
    }
    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      andClauses.push({
        OR: [
          { recipientEmail: { contains: q } },
          { subject: { contains: q } },
          { referenceNo: { contains: q } },
          { payloadSummary: { contains: q } },
          { errorMessage: { contains: q } },
        ],
      });
    }

    const where: Prisma.EmailLogWhereInput = andClauses.length > 0 ? { AND: andClauses } : {};
    const skip = (query.page - 1) * query.pageSize;

    const [total, rows] = await Promise.all([
      this.db.emailLog.count({ where }),
      this.db.emailLog.findMany({
        where,
        orderBy: [{ createdAt: "desc" }],
        skip,
        take: query.pageSize,
        include: {
          recipient: {
            select: { name: true },
          },
        },
      }),
    ]);

    return { total, rows };
  }

  async purgeEmailLogs(cutoffDate: Date | null): Promise<number> {
    const res = await this.db.emailLog.deleteMany({
      where: cutoffDate ? { createdAt: { lt: cutoffDate } } : undefined,
    });
    return res.count;
  }
}
