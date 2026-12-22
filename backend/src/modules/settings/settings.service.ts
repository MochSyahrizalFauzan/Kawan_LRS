import type {
  CreateNotificationRecipientInput,
  ListEmailLogsQuery,
  MarkNotificationsReadInput,
  PermissionKey,
  PurgeEmailLogsInput,
  SendTestEmailInput,
  UpdateNotificationRecipientInput,
  UpdateSystemSettingsInput,
} from "@kawan-lrs/shared";
import type { PrismaClient } from "@prisma/client";
import type { MailDriverDeps } from "../../core/notifications/index.js";
import { prisma as defaultPrisma } from "../../core/prisma.js";
import { ComplaintsService } from "../complaints/complaints.service.js";
import { SurveysService } from "../surveys/surveys.service.js";
import { SettingsBellService } from "./settings-bell.service.js";
import { SettingsConfigService } from "./settings-config.service.js";
import { SettingsEmailLogsService } from "./settings-email-logs.service.js";
import { SettingsError, type SettingsActorContext } from "./settings-helpers.js";
import { SettingsRecipientsService } from "./settings-recipients.service.js";
import { SettingsRepository } from "./settings.repository.js";

export { SettingsError, type SettingsActorContext };

/**
 * MOD-07 Service Facade — Pengaturan Sistem, Target CSI, Konfigurasi & Log Email,
 * Uji Kirim Email, dan Lonceng Notifikasi Dashboard (Cadangan SMTP).
 */
export class SettingsService {
  private readonly config: SettingsConfigService;
  private readonly recipients: SettingsRecipientsService;
  private readonly emailLogs: SettingsEmailLogsService;
  private readonly bell: SettingsBellService;

  constructor(
    private readonly repository: SettingsRepository = new SettingsRepository(),
    surveysService: SurveysService = new SurveysService(),
    complaintsService: ComplaintsService = new ComplaintsService(),
    db: PrismaClient = defaultPrisma,
    mailDriverDeps: MailDriverDeps = {},
  ) {
    this.config = new SettingsConfigService(repository, db);
    this.recipients = new SettingsRecipientsService(repository, db);
    this.emailLogs = new SettingsEmailLogsService(repository, db, mailDriverDeps);
    this.bell = new SettingsBellService(surveysService, complaintsService);
  }

  getModuleMetadata(): { moduleCode: string; status: "active" } {
    return { moduleCode: this.repository.moduleCode, status: "active" };
  }

  getSystemSettings(env: NodeJS.ProcessEnv = process.env) {
    return this.config.getSystemSettings(env);
  }

  updateSystemSettings(
    input: UpdateSystemSettingsInput,
    permissions: ReadonlySet<PermissionKey>,
    actor: SettingsActorContext,
  ) {
    return this.config.updateSystemSettings(input, permissions, actor);
  }

  listRecipients() {
    return this.recipients.listRecipients();
  }

  createRecipient(input: CreateNotificationRecipientInput, actor: SettingsActorContext) {
    return this.recipients.createRecipient(input, actor);
  }

  updateRecipient(id: string, input: UpdateNotificationRecipientInput, actor: SettingsActorContext) {
    return this.recipients.updateRecipient(id, input, actor);
  }

  deleteRecipient(id: string, actor: SettingsActorContext) {
    return this.recipients.deleteRecipient(id, actor);
  }

  sendTestEmail(input: SendTestEmailInput, actor: SettingsActorContext) {
    return this.emailLogs.sendTestEmail(input, actor);
  }

  listEmailLogs(query: ListEmailLogsQuery) {
    return this.emailLogs.listEmailLogs(query);
  }

  purgeEmailLogs(input: PurgeEmailLogsInput, actor: SettingsActorContext) {
    return this.emailLogs.purgeEmailLogs(input, actor);
  }

  getBellNotifications(permissions: ReadonlySet<PermissionKey>) {
    return this.bell.getBellNotifications(permissions);
  }

  markBellNotificationsRead(
    input: MarkNotificationsReadInput,
    permissions: ReadonlySet<PermissionKey>,
  ) {
    return this.bell.markBellNotificationsRead(input, permissions);
  }
}
