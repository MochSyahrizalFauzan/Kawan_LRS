import type { PrismaClient } from "@prisma/client";
import nodemailer from "nodemailer";
import { prisma as defaultPrisma } from "../prisma.js";

export type MailerDriverName = "log" | "smtp" | "resend" | "mailtarget";

export interface MailerConfig {
  readonly driver: MailerDriverName;
  readonly fromName: string;
  readonly fromAddress: string;
  readonly smtp: {
    readonly host: string;
    readonly port: number;
    readonly secure: boolean;
    readonly user: string;
    readonly pass: string;
  };
  readonly resendApiKey: string;
  readonly resendEndpoint: string;
  readonly mailtargetApiKey: string;
  readonly mailtargetEndpoint: string;
}

export interface OutboundEmailMessage {
  readonly toEmail: string;
  readonly toName?: string | null;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}

export interface SendMailResult {
  readonly status: "SENT" | "LOGGED";
  readonly driver: MailerDriverName;
  readonly messageId?: string;
}

export interface MailDriverDeps {
  readonly fetchImpl?: typeof fetch;
  readonly smtpSendMail?: (opts: {
    from: string;
    to: string;
    subject: string;
    html: string;
    text: string;
  }) => Promise<{ messageId?: string }>;
}

function normalizeDriver(raw: string | undefined | null): MailerDriverName {
  const val = (raw ?? "log").trim().toLowerCase();
  if (val === "smtp" || val === "resend" || val === "mailtarget" || val === "log") {
    return val;
  }
  return "log";
}

/**
 * Mengonstruksi endpoint Mailtarget secara otomatis bila env hanya mengisi base URL
 * (paritas dengan `MailtargetTransport.php`).
 */
export function resolveMailtargetEndpoint(rawEndpoint?: string): string {
  const raw = (rawEndpoint ?? "").trim();
  if (!raw) {
    return "https://transmission.mailtarget.co/v1/layang/transmissions";
  }
  try {
    const parsed = new URL(raw);
    if (!parsed.pathname || parsed.pathname === "/") {
      return `${raw.replace(/\/+$/, "")}/v1/layang/transmissions`;
    }
    return raw;
  } catch {
    return "https://transmission.mailtarget.co/v1/layang/transmissions";
  }
}

/**
 * Membaca konfigurasi mailer aktif dari tabel `system_settings` dengan fallback aman ke `.env`.
 */
export async function resolveMailerConfig(
  options: {
    readonly prismaClient?: PrismaClient | null;
    readonly env?: NodeJS.ProcessEnv;
    readonly driverOverride?: MailerDriverName;
  } = {},
): Promise<MailerConfig> {
  const env = options.env ?? process.env;
  const settingsMap = new Map<string, string>();

  const client = options.prismaClient === undefined ? defaultPrisma : options.prismaClient;
  if (client) {
    try {
      const rows = await client.systemSetting.findMany({
        where: {
          key: { in: ["mail.driver", "mail.from_name", "mail.from_address"] },
        },
        select: { key: true, value: true },
      });
      for (const row of rows) {
        settingsMap.set(row.key, row.value);
      }
    } catch {
      // Fallback mulus ke env bila DB belum tersedia
    }
  }

  const driver = options.driverOverride ?? normalizeDriver(settingsMap.get("mail.driver") ?? env.MAIL_DRIVER);
  const fromName =
    (settingsMap.get("mail.from_name") ?? env.MAIL_FROM_NAME ?? "KAWAN LRS — PT Len Railway Systems").trim();
  const fromAddress = (settingsMap.get("mail.from_address") ?? env.MAIL_FROM_ADDRESS ?? "no-reply@lrs.co.id").trim();

  return {
    driver,
    fromName,
    fromAddress,
    smtp: {
      host: (env.SMTP_HOST ?? "localhost").trim(),
      port: Number(env.SMTP_PORT ?? 587) || 587,
      secure: env.SMTP_SECURE === "true",
      user: (env.SMTP_USER ?? "").trim(),
      pass: env.SMTP_PASS ?? "",
    },
    resendApiKey: (env.RESEND_API_KEY ?? "").trim(),
    resendEndpoint: (env.RESEND_ENDPOINT ?? "https://api.resend.com/emails").trim(),
    mailtargetApiKey: (env.MAILTARGET_API_KEY ?? "").trim(),
    mailtargetEndpoint: resolveMailtargetEndpoint(env.MAILTARGET_ENDPOINT),
  };
}

/**
 * Mengirim 1 email melalui driver aktif (`log` | `smtp` | `resend` | `mailtarget`).
 */
export async function sendMailViaDriver(
  message: OutboundEmailMessage,
  config: MailerConfig,
  deps: MailDriverDeps = {},
): Promise<SendMailResult> {
  const fromHeader = config.fromName ? `${config.fromName} <${config.fromAddress}>` : config.fromAddress;

  if (config.driver === "log") {
    return {
      status: "LOGGED",
      driver: "log",
      messageId: `log-${Date.now()}`,
    };
  }

  if (config.driver === "smtp") {
    if (deps.smtpSendMail) {
      const info = await deps.smtpSendMail({
        from: fromHeader,
        to: message.toEmail,
        subject: message.subject,
        html: message.html,
        text: message.text,
      });
      return { status: "SENT", driver: "smtp", messageId: info.messageId };
    }

    const transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth:
        config.smtp.user || config.smtp.pass
          ? { user: config.smtp.user, pass: config.smtp.pass }
          : undefined,
    });

    const info = await transporter.sendMail({
      from: fromHeader,
      to: message.toName ? `${message.toName} <${message.toEmail}>` : message.toEmail,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
    return { status: "SENT", driver: "smtp", messageId: info.messageId };
  }

  const fetchFn = deps.fetchImpl ?? fetch;

  if (config.driver === "resend") {
    if (!config.resendApiKey) {
      throw new Error("RESEND_API_KEY belum dikonfigurasi.");
    }

    const response = await fetchFn(config.resendEndpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        from: fromHeader,
        to: [message.toEmail],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });

    if (!response.ok) {
      const bodyText = await response.text();
      throw new Error(`Resend API HTTP ${response.status}: ${bodyText.slice(0, 220)}`);
    }

    const parsed = (await response.json().catch(() => ({}))) as { id?: string };
    return { status: "SENT", driver: "resend", messageId: parsed.id };
  }

  // mailtarget
  if (!config.mailtargetApiKey) {
    throw new Error("MAILTARGET_API_KEY belum dikonfigurasi.");
  }

  const recipientItem: { email: string; name?: string } = { email: message.toEmail };
  if (message.toName && message.toName.trim()) {
    recipientItem.name = message.toName.trim();
  }

  const response = await fetchFn(config.mailtargetEndpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.mailtargetApiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      from: {
        email: config.fromAddress,
        name: config.fromName,
      },
      subject: message.subject,
      bodyHtml: message.html,
      bodyText: message.text,
      to: [recipientItem],
    }),
  });

  if (!response.ok) {
    const bodyText = await response.text();
    throw new Error(`Mailtarget API HTTP ${response.status}: ${bodyText.slice(0, 220)}`);
  }

  const parsed = (await response.json().catch(() => ({}))) as { id?: string; messageId?: string };
  return {
    status: "SENT",
    driver: "mailtarget",
    messageId: parsed.id ?? parsed.messageId,
  };
}
