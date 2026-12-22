import type {
  EmailLogListResponse,
  ListEmailLogsQuery,
  PurgeEmailLogsInput,
  PurgeEmailLogsResponse,
  SendTestEmailInput,
  SendTestEmailResponse,
} from "@kawan-lrs/shared";
import { EmailEventType, EmailLogStatus, type Prisma, type PrismaClient } from "@prisma/client";
import { getWibTimestampParts, writeAuditLog } from "../../core/auth-security/index.js";
import {
  renderNotificationEmail,
  resolveMailerConfig,
  sendMailViaDriver,
  type MailDriverDeps,
} from "../../core/notifications/index.js";
import type { SettingsRepository } from "./settings.repository.js";
import { formatWibDateTime, type SettingsActorContext } from "./settings-helpers.js";

function formatTestEmailFeedback(params: {
  readonly status: "SENT" | "LOGGED" | "FAILED";
  readonly recipientEmail: string;
  readonly driver: string;
  readonly errorMessage: string | null;
}): string {
  if (params.status === "SENT") {
    return `Email uji berhasil dikirim ke ${params.recipientEmail} melalui driver ${params.driver.toUpperCase()}.`;
  }
  if (params.status === "LOGGED") {
    return `Email uji berhasil dicatat (mode simulasi LOG) untuk ${params.recipientEmail}.`;
  }
  return `Pengiriman email uji melalui driver ${params.driver.toUpperCase()} gagal: ${params.errorMessage}`;
}

export class SettingsEmailLogsService {
  constructor(
    private readonly repository: SettingsRepository,
    private readonly db: PrismaClient,
    private readonly mailDriverDeps: MailDriverDeps,
  ) {}

  async sendTestEmail(
    input: SendTestEmailInput,
    actor: SettingsActorContext,
  ): Promise<SendTestEmailResponse> {
    const now = new Date();
    const wib = getWibTimestampParts(now);
    const timestampWib = formatWibDateTime(now);
    const config = await resolveMailerConfig({ prismaClient: this.db });
    const existingRecipient = await this.repository.findRecipientByEmail(input.recipientEmail);
    const rendered = renderNotificationEmail("TEST_EMAIL", {
      driver: config.driver,
      recipientName: input.recipientName ?? existingRecipient?.name ?? input.recipientEmail,
      description: input.note,
      timestampWib,
    });

    const refNo = `TEST-${wib.year}${String(wib.month).padStart(2, "0")}${String(wib.day).padStart(2, "0")}`;

    let status: "SENT" | "LOGGED" | "FAILED";
    let errorMessage: string | null = null;
    let sentAt: Date | null = null;

    try {
      const result = await sendMailViaDriver(
        {
          toEmail: input.recipientEmail,
          toName: input.recipientName ?? existingRecipient?.name ?? null,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        },
        config,
        this.mailDriverDeps,
      );
      status = result.status;
      sentAt = new Date();
    } catch (err) {
      status = "FAILED";
      errorMessage = (err instanceof Error ? err.message : String(err)).slice(0, 1000);
    }

    const logStatus =
      status === "SENT"
        ? EmailLogStatus.SENT
        : status === "LOGGED"
          ? EmailLogStatus.LOGGED
          : EmailLogStatus.FAILED;

    const logRow = await this.repository.createEmailLog({
      eventType: EmailEventType.TEST_EMAIL,
      driver: config.driver,
      recipientId: existingRecipient?.id ?? null,
      recipientEmail: input.recipientEmail,
      subject: rendered.subject,
      status: logStatus,
      attemptCount: 1,
      errorMessage,
      payloadSummary: input.note ? `${rendered.payloadSummary} · ${input.note}` : rendered.payloadSummary,
      referenceNo: refNo,
      sentAt,
    });

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "SETTINGS",
        action: "SEND_TEST_EMAIL",
        targetType: "EmailLog",
        targetId: logRow.id,
        targetRef: input.recipientEmail,
        afterPayload: {
          driver: config.driver,
          status,
          recipientEmail: input.recipientEmail,
          errorMessage,
        } as Prisma.InputJsonObject,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return {
      emailLogId: logRow.id,
      driver: config.driver,
      status,
      recipientEmail: input.recipientEmail,
      message: formatTestEmailFeedback({
        status,
        recipientEmail: input.recipientEmail,
        driver: config.driver,
        errorMessage,
      }),
      errorMessage,
      timestampWib,
    };
  }

  async listEmailLogs(query: ListEmailLogsQuery): Promise<EmailLogListResponse> {
    const { total, rows } = await this.repository.listEmailLogs(query);
    const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
    return {
      items: rows.map((row) => ({
        id: row.id,
        eventType: row.eventType,
        driver: row.driver,
        recipientEmail: row.recipientEmail,
        recipientName: row.recipient?.name ?? null,
        subject: row.subject,
        status: row.status,
        attemptCount: row.attemptCount,
        errorMessage: row.errorMessage,
        payloadSummary: row.payloadSummary,
        referenceNo: row.referenceNo,
        sentAtWib: row.sentAt ? formatWibDateTime(row.sentAt) : null,
        createdAtWib: formatWibDateTime(row.createdAt),
      })),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages,
      },
    };
  }

  async purgeEmailLogs(
    input: PurgeEmailLogsInput,
    actor: SettingsActorContext,
  ): Promise<PurgeEmailLogsResponse> {
    const now = new Date();
    let cutoffDate: Date | null = null;
    if (input.mode === "OLDER_THAN_30D") {
      cutoffDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    } else if (input.mode === "CUSTOM_DAYS") {
      const days = input.olderThanDays ?? 30;
      cutoffDate = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    }

    const deletedCount = await this.repository.purgeEmailLogs(cutoffDate);

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "SETTINGS",
        action: "PURGE_EMAIL_LOGS",
        targetType: "EmailLog",
        targetRef: input.mode,
        reason: `Pembersihan log email (${input.mode}, dihapus: ${deletedCount} baris).`,
        afterPayload: {
          mode: input.mode,
          olderThanDays: input.olderThanDays ?? null,
          deletedCount,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return {
      deletedCount,
      mode: input.mode,
      executedAtWib: formatWibDateTime(now),
    };
  }
}
