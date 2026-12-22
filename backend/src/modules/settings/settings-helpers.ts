import type { MailDriverValue, NotificationRecipientItem } from "@kawan-lrs/shared";
import { getWibTimestampParts } from "../../core/auth-security/index.js";
import type { SettingsRepository } from "./settings.repository.js";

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

export const SETTING_KEYS = [
  "csi.target_pct",
  "complaint.sla_hours",
  "system.smap_url",
  "system.timezone",
  "mail.driver",
  "mail.from_name",
  "mail.from_address",
] as const;

export function formatWibDateTime(date: Date): string {
  const p = getWibTimestampParts(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hours)}:${pad(p.minutes)} WIB`;
}

export function normalizeDriver(raw: string | undefined): MailDriverValue {
  const val = (raw ?? "log").trim().toLowerCase();
  if (val === "smtp" || val === "resend" || val === "mailtarget" || val === "log") {
    return val;
  }
  return "log";
}

export function toRecipientDto(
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
