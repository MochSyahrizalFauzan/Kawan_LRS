import {
  COMPLAINT_SLA_HOURS,
  SMAP_ISO_37001_URL,
  SYSTEM_TIMEZONE,
  type BellNotificationItem,
  type BellNotificationsResponse,
  type CreateNotificationRecipientInput,
  type EmailLogListResponse,
  type ListEmailLogsQuery,
  type MailDriverValue,
  type MarkNotificationsReadInput,
  type NotificationRecipientItem,
  type NotificationRecipientListResponse,
  type PermissionKey,
  type PurgeEmailLogsInput,
  type PurgeEmailLogsResponse,
  type SendTestEmailInput,
  type SendTestEmailResponse,
  type SystemSettingsResponse,
  type UpdateNotificationRecipientInput,
  type UpdateSystemSettingsInput,
} from "@kawan-lrs/shared";
import {
  EmailEventType,
  EmailLogStatus,
  SettingValueType,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
import { getWibTimestampParts, writeAuditLog } from "../../core/auth-security/index.js";
import { invalidateCsiCache } from "../../core/csi-engine/index.js";
import {
  renderNotificationEmail,
  resolveMailerConfig,
  sendMailViaDriver,
  type MailDriverDeps,
} from "../../core/notifications/index.js";
import { prisma as defaultPrisma } from "../../core/prisma.js";
import { ComplaintsService } from "../complaints/complaints.service.js";
import { SurveysService } from "../surveys/surveys.service.js";
import { SettingsRepository, type UpsertSettingRow } from "./settings.repository.js";

export class SettingsError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "SettingsError";
    this.status = status;
    this.code = code;
  }
}

export interface SettingsActorContext {
  readonly userId: string | null;
  readonly fullName: string;
  readonly email: string | null;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
}

const SETTING_KEYS = [
  "csi.target_pct",
  "complaint.sla_hours",
  "system.smap_url",
  "system.timezone",
  "mail.driver",
  "mail.from_name",
  "mail.from_address",
] as const;

function formatWibDateTime(date: Date): string {
  const p = getWibTimestampParts(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hours)}:${pad(p.minutes)} WIB`;
}

function normalizeDriver(raw: string | undefined): MailDriverValue {
  const val = (raw ?? "log").trim().toLowerCase();
  if (val === "smtp" || val === "resend" || val === "mailtarget" || val === "log") {
    return val;
  }
  return "log";
}

function toRecipientDto(
  row: Awaited<ReturnType<SettingsRepository["listRecipients"]>>[number],
): NotificationRecipientItem {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    isActive: row.isActive,
    notifySurvey: row.notifySurvey,
    notifyLowScore: row.notifyLowScore,
    notifyComplaint: row.notifyComplaint,
    notes: row.notes,
    createdAtWib: formatWibDateTime(row.createdAt),
    updatedAtWib: formatWibDateTime(row.updatedAt),
  };
}

/**
 * MOD-07 Service — Pengaturan Sistem, Target CSI, Konfigurasi & Log Email,
 * Uji Kirim Email, dan Lonceng Notifikasi Dashboard (Cadangan SMTP).
 */
export class SettingsService {
  constructor(
    private readonly repository: SettingsRepository = new SettingsRepository(),
    private readonly surveysService: SurveysService = new SurveysService(),
    private readonly complaintsService: ComplaintsService = new ComplaintsService(),
    private readonly db: PrismaClient = defaultPrisma,
    private readonly mailDriverDeps: MailDriverDeps = {},
  ) {}

  getModuleMetadata(): { moduleCode: string; status: "active" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "active",
    };
  }

  async getSystemSettings(env: NodeJS.ProcessEnv = process.env): Promise<SystemSettingsResponse> {
    const rows = await this.repository.getSettingsByKeys(SETTING_KEYS);
    const map = new Map<string, string>();
    let latestUpdatedAt: Date | null = null;
    for (const row of rows) {
      map.set(row.key, row.value);
      if (!latestUpdatedAt || row.updatedAt.getTime() > latestUpdatedAt.getTime()) {
        latestUpdatedAt = row.updatedAt;
      }
    }

    const parsedCsi = Number.parseFloat(map.get("csi.target_pct") ?? "80.0");
    const csiTargetPct = Number.isFinite(parsedCsi) && parsedCsi >= 0 && parsedCsi <= 100 ? parsedCsi : 80.0;

    const parsedSla = Number.parseInt(map.get("complaint.sla_hours") ?? String(COMPLAINT_SLA_HOURS), 10);
    const slaDefaultHours =
      Number.isInteger(parsedSla) && parsedSla >= 1 && parsedSla <= 720 ? parsedSla : COMPLAINT_SLA_HOURS;

    const smapUrl =
      (map.get("system.smap_url") ?? env.NEXT_PUBLIC_SMAP_URL ?? SMAP_ISO_37001_URL).trim() ||
      SMAP_ISO_37001_URL;
    const timezone = (map.get("system.timezone") ?? SYSTEM_TIMEZONE).trim() || SYSTEM_TIMEZONE;
    const mailDriver = normalizeDriver(map.get("mail.driver") ?? env.MAIL_DRIVER);
    const mailFromName =
      (map.get("mail.from_name") ?? env.MAIL_FROM_NAME ?? "KAWAN LRS — PT Len Railway Systems").trim();
    const mailFromAddress =
      (map.get("mail.from_address") ?? env.MAIL_FROM_ADDRESS ?? "no-reply@lrs.co.id").trim();

    // Hanya kembalikan boolean kesiapan env (DILARANG mengekspos API key atau password SMTP)
    const smtpHost = (env.SMTP_HOST ?? "").trim();
    const smtpReady = Boolean(smtpHost && (smtpHost !== "localhost" || (env.SMTP_USER ?? "").trim()));
    const resendReady = Boolean((env.RESEND_API_KEY ?? "").trim());
    const mailtargetReady = Boolean((env.MAILTARGET_API_KEY ?? "").trim());
    const driverReadiness = {
      log: true,
      smtp: smtpReady,
      resend: resendReady,
      mailtarget: mailtargetReady,
      activeDriverReady:
        mailDriver === "log"
          ? true
          : mailDriver === "smtp"
            ? smtpReady
            : mailDriver === "resend"
              ? resendReady
              : mailtargetReady,
    };

    return {
      csiTargetPct,
      slaDefaultHours,
      smapUrl,
      timezone,
      mailDriver,
      mailFromName,
      mailFromAddress,
      driverReadiness,
      updatedAtWib: latestUpdatedAt ? formatWibDateTime(latestUpdatedAt) : null,
    };
  }

  async updateSystemSettings(
    input: UpdateSystemSettingsInput,
    permissions: ReadonlySet<PermissionKey>,
    actor: SettingsActorContext,
  ): Promise<SystemSettingsResponse> {
    const wantsSystemUpdate =
      input.csiTargetPct !== undefined ||
      input.slaDefaultHours !== undefined ||
      input.smapUrl !== undefined;
    const wantsMailUpdate =
      input.mailDriver !== undefined ||
      input.mailFromName !== undefined ||
      input.mailFromAddress !== undefined;

    if (wantsSystemUpdate && !permissions.has("settings.system.manage")) {
      throw new SettingsError(
        403,
        "FORBIDDEN",
        "Anda tidak memiliki izin `settings.system.manage` untuk mengubah target CSI atau parameter sistem.",
      );
    }

    if (wantsMailUpdate && !permissions.has("settings.notifications.manage")) {
      throw new SettingsError(
        403,
        "FORBIDDEN",
        "Anda tidak memiliki izin `settings.notifications.manage` untuk mengubah konfigurasi mailer.",
      );
    }

    const before = await this.getSystemSettings();
    const upserts: UpsertSettingRow[] = [];

    if (input.csiTargetPct !== undefined) {
      upserts.push({
        key: "csi.target_pct",
        value: Number(input.csiTargetPct.toFixed(2)).toString(),
        valueType: SettingValueType.NUMBER,
        category: "csi",
        description: "Target skor Customer Satisfaction Index (CSI) korporat PT Len Railway Systems (%).",
        updatedById: actor.userId,
      });
    }
    if (input.slaDefaultHours !== undefined) {
      upserts.push({
        key: "complaint.sla_hours",
        value: String(input.slaDefaultHours),
        valueType: SettingValueType.NUMBER,
        category: "system",
        description: "Target batas waktu penanganan keluhan pelanggan (jam, WIB).",
        updatedById: actor.userId,
      });
    }
    if (input.smapUrl !== undefined) {
      upserts.push({
        key: "system.smap_url",
        value: input.smapUrl,
        valueType: SettingValueType.STRING,
        category: "system",
        description: "Tautan komitmen SMAP ISO 37001 pada kartu konfirmasi klien.",
        updatedById: actor.userId,
      });
    }
    if (input.mailDriver !== undefined) {
      upserts.push({
        key: "mail.driver",
        value: input.mailDriver,
        valueType: SettingValueType.STRING,
        category: "notifications",
        description: "Driver pengiriman email notifikasi aktif (log | smtp | resend | mailtarget).",
        updatedById: actor.userId,
      });
    }
    if (input.mailFromName !== undefined) {
      upserts.push({
        key: "mail.from_name",
        value: input.mailFromName,
        valueType: SettingValueType.STRING,
        category: "notifications",
        description: "Nama pengirim default email notifikasi KAWAN LRS.",
        updatedById: actor.userId,
      });
    }
    if (input.mailFromAddress !== undefined) {
      upserts.push({
        key: "mail.from_address",
        value: input.mailFromAddress,
        valueType: SettingValueType.STRING,
        category: "notifications",
        description: "Alamat email pengirim default KAWAN LRS.",
        updatedById: actor.userId,
      });
    }

    await this.repository.upsertSettings(upserts);
    const after = await this.getSystemSettings();

    if (input.csiTargetPct !== undefined && before.csiTargetPct !== after.csiTargetPct) {
      await invalidateCsiCache();
    }

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "SETTINGS",
        action: "UPDATE_SYSTEM_SETTINGS",
        targetType: "SystemSetting",
        targetRef: upserts.map((u) => u.key).join(",").slice(0, 100),
        beforePayload: {
          csiTargetPct: before.csiTargetPct,
          slaDefaultHours: before.slaDefaultHours,
          smapUrl: before.smapUrl,
          mailDriver: before.mailDriver,
          mailFromName: before.mailFromName,
          mailFromAddress: before.mailFromAddress,
        },
        afterPayload: {
          csiTargetPct: after.csiTargetPct,
          slaDefaultHours: after.slaDefaultHours,
          smapUrl: after.smapUrl,
          mailDriver: after.mailDriver,
          mailFromName: after.mailFromName,
          mailFromAddress: after.mailFromAddress,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return after;
  }

  async listRecipients(): Promise<NotificationRecipientListResponse> {
    const rows = await this.repository.listRecipients();
    return {
      items: rows.map(toRecipientDto),
      total: rows.length,
    };
  }

  async createRecipient(
    input: CreateNotificationRecipientInput,
    actor: SettingsActorContext,
  ): Promise<NotificationRecipientItem> {
    const duplicate = await this.repository.findRecipientByEmail(input.email);
    if (duplicate) {
      throw new SettingsError(
        409,
        "RECIPIENT_EMAIL_EXISTS",
        `Email "${input.email}" sudah terdaftar dalam daftar penerima notifikasi.`,
      );
    }

    const created = await this.repository.createRecipient(input);
    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "SETTINGS",
        action: "CREATE_NOTIFICATION_RECIPIENT",
        targetType: "NotificationRecipient",
        targetId: created.id,
        targetRef: created.email,
        afterPayload: {
          name: created.name,
          email: created.email,
          isActive: created.isActive,
          notifySurvey: created.notifySurvey,
          notifyLowScore: created.notifyLowScore,
          notifyComplaint: created.notifyComplaint,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return toRecipientDto(created);
  }

  async updateRecipient(
    id: string,
    input: UpdateNotificationRecipientInput,
    actor: SettingsActorContext,
  ): Promise<NotificationRecipientItem> {
    const existing = await this.repository.findRecipientById(id);
    if (!existing) {
      throw new SettingsError(404, "RECIPIENT_NOT_FOUND", "Penerima notifikasi tidak ditemukan.");
    }

    if (input.email && input.email.toLowerCase() !== existing.email.toLowerCase()) {
      const duplicate = await this.repository.findRecipientByEmail(input.email);
      if (duplicate && duplicate.id !== id) {
        throw new SettingsError(
          409,
          "RECIPIENT_EMAIL_EXISTS",
          `Email "${input.email}" sudah digunakan oleh penerima lain.`,
        );
      }
    }

    const updated = await this.repository.updateRecipient(id, input);
    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "SETTINGS",
        action: "UPDATE_NOTIFICATION_RECIPIENT",
        targetType: "NotificationRecipient",
        targetId: updated.id,
        targetRef: updated.email,
        beforePayload: {
          name: existing.name,
          email: existing.email,
          isActive: existing.isActive,
          notifySurvey: existing.notifySurvey,
          notifyLowScore: existing.notifyLowScore,
          notifyComplaint: existing.notifyComplaint,
        },
        afterPayload: {
          name: updated.name,
          email: updated.email,
          isActive: updated.isActive,
          notifySurvey: updated.notifySurvey,
          notifyLowScore: updated.notifyLowScore,
          notifyComplaint: updated.notifyComplaint,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return toRecipientDto(updated);
  }

  async deleteRecipient(
    id: string,
    actor: SettingsActorContext,
  ): Promise<{ id: string; email: string }> {
    const existing = await this.repository.findRecipientById(id);
    if (!existing) {
      throw new SettingsError(404, "RECIPIENT_NOT_FOUND", "Penerima notifikasi tidak ditemukan.");
    }

    await this.repository.deleteRecipient(id);
    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "SETTINGS",
        action: "DELETE_NOTIFICATION_RECIPIENT",
        targetType: "NotificationRecipient",
        targetId: existing.id,
        targetRef: existing.email,
        beforePayload: {
          name: existing.name,
          email: existing.email,
          isActive: existing.isActive,
        },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return { id: existing.id, email: existing.email };
  }

  async sendTestEmail(
    input: SendTestEmailInput,
    actor: SettingsActorContext,
  ): Promise<SendTestEmailResponse> {
    const now = new Date();
    const timestampWib = formatWibDateTime(now);
    const config = await resolveMailerConfig({ prismaClient: this.db });
    const existingRecipient = await this.repository.findRecipientByEmail(input.recipientEmail);
    const rendered = renderNotificationEmail("TEST_EMAIL", {
      driver: config.driver,
      recipientName: input.recipientName ?? existingRecipient?.name ?? input.recipientEmail,
      description: input.note,
      timestampWib,
    });

    const refNo = `TEST-${getWibTimestampParts(now).year}${String(getWibTimestampParts(now).month).padStart(2, "0")}${String(getWibTimestampParts(now).day).padStart(2, "0")}`;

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

    const logRow = await this.repository.createEmailLog({
      eventType: EmailEventType.TEST_EMAIL,
      driver: config.driver,
      recipientId: existingRecipient?.id ?? null,
      recipientEmail: input.recipientEmail,
      subject: rendered.subject,
      status:
        status === "SENT"
          ? EmailLogStatus.SENT
          : status === "LOGGED"
            ? EmailLogStatus.LOGGED
            : EmailLogStatus.FAILED,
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

    const message =
      status === "SENT"
        ? `Email uji berhasil dikirim ke ${input.recipientEmail} melalui driver ${config.driver.toUpperCase()}.`
        : status === "LOGGED"
          ? `Email uji berhasil dicatat (mode simulasi LOG) untuk ${input.recipientEmail}.`
          : `Pengiriman email uji melalui driver ${config.driver.toUpperCase()} gagal: ${errorMessage}`;

    return {
      emailLogId: logRow.id,
      driver: config.driver,
      status,
      recipientEmail: input.recipientEmail,
      message,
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

  async getBellNotifications(
    permissions: ReadonlySet<PermissionKey>,
  ): Promise<BellNotificationsResponse> {
    const canSeeSurveys =
      permissions.has("notifications.survey.receive") || permissions.has("survey.view");
    const canSeeComplaints =
      permissions.has("notifications.complaint.receive") || permissions.has("complaint.view");
    const canOpenSurveys =
      permissions.has("survey.view") || permissions.has("survey.progress.view");
    const canOpenComplaints = permissions.has("complaint.view");

    const [surveyData, complaintData] = await Promise.all([
      canSeeSurveys
        ? this.surveysService.listUnreadSurveyNotifications(15)
        : Promise.resolve({ unreadCount: 0, items: [] }),
      canSeeComplaints
        ? this.complaintsService.listUnreadComplaintNotifications(15)
        : Promise.resolve({ unreadCount: 0, items: [] }),
    ]);

    const combined: { sortMs: number; item: BellNotificationItem }[] = [];

    for (const s of surveyData.items) {
      combined.push({
        sortMs: s.submittedAt.getTime(),
        item: {
          id: s.id,
          type: "SURVEY",
          severity: s.hasLowScore ? "WARNING" : "INFO",
          referenceNo: s.referenceNo,
          title: s.hasLowScore
            ? `Alert Skor < 4 · Survei Kat ${s.category}`
            : `Survei Baru · Kategori ${s.category}`,
          subtitle: `${s.clientName} — ${s.projectName}`,
          targetPath: canOpenSurveys ? "/admin/surveys" : null,
          createdAtWib: s.submittedAtWib,
        },
      });
    }

    for (const c of complaintData.items) {
      combined.push({
        sortMs: c.submittedAt.getTime(),
        item: {
          id: c.id,
          type: "COMPLAINT",
          severity: c.isBreached || c.urgency === "KRITIS" ? "CRITICAL" : "WARNING",
          referenceNo: c.ticketNo,
          title: c.isBreached ? `SLA Breached · ${c.title}` : `Keluhan Baru · ${c.title}`,
          subtitle: `${c.projectName} (${c.complaintType === "NON_TEKNIS" ? "Non-Teknis" : "Teknis"})`,
          targetPath: canOpenComplaints ? "/admin/complaints" : null,
          createdAtWib: c.submittedAtWib,
        },
      });
    }

    combined.sort((a, b) => b.sortMs - a.sortMs);

    return {
      unreadCount: surveyData.unreadCount + complaintData.unreadCount,
      unreadSurveyCount: surveyData.unreadCount,
      unreadComplaintCount: complaintData.unreadCount,
      items: combined.slice(0, 20).map((entry) => entry.item),
    };
  }

  async markBellNotificationsRead(
    input: MarkNotificationsReadInput,
    permissions: ReadonlySet<PermissionKey>,
  ): Promise<{ updatedCount: number }> {
    const canSeeSurveys =
      permissions.has("notifications.survey.receive") || permissions.has("survey.view");
    const canSeeComplaints =
      permissions.has("notifications.complaint.receive") || permissions.has("complaint.view");

    let updatedCount = 0;

    if (input.scope === "ITEM") {
      if (input.itemType === "SURVEY" && canSeeSurveys) {
        updatedCount += await this.surveysService.markSurveysAsRead(input.itemId);
      } else if (input.itemType === "COMPLAINT" && canSeeComplaints) {
        updatedCount += await this.complaintsService.markComplaintsAsRead(input.itemId);
      }
      return { updatedCount };
    }

    if ((input.scope === "ALL" || input.scope === "SURVEY") && canSeeSurveys) {
      updatedCount += await this.surveysService.markSurveysAsRead();
    }
    if ((input.scope === "ALL" || input.scope === "COMPLAINT") && canSeeComplaints) {
      updatedCount += await this.complaintsService.markComplaintsAsRead();
    }

    return { updatedCount };
  }
}
