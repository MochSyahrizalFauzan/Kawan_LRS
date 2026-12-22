import {
  COMPLAINT_SLA_HOURS,
  SMAP_ISO_37001_URL,
  SYSTEM_TIMEZONE,
  type MailDriverValue,
  type PermissionKey,
  type SystemSettingsResponse,
  type UpdateSystemSettingsInput,
} from "@kawan-lrs/shared";
import { SettingValueType, type PrismaClient } from "@prisma/client";
import { writeAuditLog } from "../../core/auth-security/index.js";
import { invalidateCsiCache } from "../../core/csi-engine/index.js";
import type { SettingsRepository, UpsertSettingRow } from "./settings.repository.js";
import {
  formatWibDateTime,
  normalizeDriver,
  SETTING_KEYS,
  SettingsError,
  type SettingsActorContext,
} from "./settings-helpers.js";

function computeDriverReadiness(mailDriver: MailDriverValue, env: NodeJS.ProcessEnv) {
  // Hanya kembalikan boolean kesiapan env (DILARANG mengekspos API key atau password SMTP)
  const smtpHost = (env.SMTP_HOST ?? "").trim();
  const smtpReady = Boolean(smtpHost && (smtpHost !== "localhost" || (env.SMTP_USER ?? "").trim()));
  const resendReady = Boolean((env.RESEND_API_KEY ?? "").trim());
  const mailtargetReady = Boolean((env.MAILTARGET_API_KEY ?? "").trim());
  const readinessByDriver: Record<MailDriverValue, boolean> = {
    log: true,
    smtp: smtpReady,
    resend: resendReady,
    mailtarget: mailtargetReady,
  };

  return {
    log: true,
    smtp: smtpReady,
    resend: resendReady,
    mailtarget: mailtargetReady,
    activeDriverReady: readinessByDriver[mailDriver],
  };
}

function buildSettingUpserts(
  input: UpdateSystemSettingsInput,
  updatedById: string | null,
): UpsertSettingRow[] {
  const upserts: UpsertSettingRow[] = [];
  const entries: {
    defined: boolean;
    row: Omit<UpsertSettingRow, "updatedById">;
  }[] = [
    {
      defined: input.csiTargetPct !== undefined,
      row: {
        key: "csi.target_pct",
        value: input.csiTargetPct !== undefined ? Number(input.csiTargetPct.toFixed(2)).toString() : "",
        valueType: SettingValueType.NUMBER,
        category: "csi",
        description: "Target skor Customer Satisfaction Index (CSI) korporat PT Len Railway Systems (%).",
      },
    },
    {
      defined: input.slaDefaultHours !== undefined,
      row: {
        key: "complaint.sla_hours",
        value: String(input.slaDefaultHours ?? ""),
        valueType: SettingValueType.NUMBER,
        category: "system",
        description: "Target batas waktu penanganan keluhan pelanggan (jam, WIB).",
      },
    },
    {
      defined: input.smapUrl !== undefined,
      row: {
        key: "system.smap_url",
        value: input.smapUrl ?? "",
        valueType: SettingValueType.STRING,
        category: "system",
        description: "Tautan komitmen SMAP ISO 37001 pada kartu konfirmasi klien.",
      },
    },
    {
      defined: input.mailDriver !== undefined,
      row: {
        key: "mail.driver",
        value: input.mailDriver ?? "",
        valueType: SettingValueType.STRING,
        category: "notifications",
        description: "Driver pengiriman email notifikasi aktif (log | smtp | resend | mailtarget).",
      },
    },
    {
      defined: input.mailFromName !== undefined,
      row: {
        key: "mail.from_name",
        value: input.mailFromName ?? "",
        valueType: SettingValueType.STRING,
        category: "notifications",
        description: "Nama pengirim default email notifikasi KAWAN LRS.",
      },
    },
    {
      defined: input.mailFromAddress !== undefined,
      row: {
        key: "mail.from_address",
        value: input.mailFromAddress ?? "",
        valueType: SettingValueType.STRING,
        category: "notifications",
        description: "Alamat email pengirim default KAWAN LRS.",
      },
    },
  ];

  for (const item of entries) {
    if (item.defined) upserts.push({ ...item.row, updatedById });
  }
  return upserts;
}

export class SettingsConfigService {
  constructor(
    private readonly repository: SettingsRepository,
    private readonly db: PrismaClient,
  ) {}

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

    return {
      csiTargetPct,
      slaDefaultHours,
      smapUrl,
      timezone,
      mailDriver,
      mailFromName,
      mailFromAddress,
      driverReadiness: computeDriverReadiness(mailDriver, env),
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
    const upserts = buildSettingUpserts(input, actor.userId);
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
}
