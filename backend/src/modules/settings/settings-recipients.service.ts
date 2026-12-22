import type {
  CreateNotificationRecipientInput,
  NotificationRecipientItem,
  NotificationRecipientListResponse,
  UpdateNotificationRecipientInput,
} from "@kawan-lrs/shared";
import type { PrismaClient } from "@prisma/client";
import { writeAuditLog } from "../../core/auth-security/index.js";
import type { SettingsRepository } from "./settings.repository.js";
import {
  SettingsError,
  toRecipientDto,
  type SettingsActorContext,
} from "./settings-helpers.js";

export class SettingsRecipientsService {
  constructor(
    private readonly repository: SettingsRepository,
    private readonly db: PrismaClient,
  ) {}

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
}
