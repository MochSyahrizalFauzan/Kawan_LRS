import { randomBytes } from "node:crypto";
import type { QrComputedStatus, QrExpiryPreset, QrLinkListItem } from "@kawan-lrs/shared";
import type { Prisma } from "@prisma/client";
import { getWibTimestampParts } from "../../core/auth-security/index.js";
import type { QrLinksRepository, QrLinkWithRelations } from "./qr-links.repository.js";

export const SYSTEM_PROTECTED_SHORT_CODE = "qr-general";
const SAFE_SHORT_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export class QrLinksError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "QrLinksError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface QrLinksActorContext {
  readonly userId: string | null;
  readonly fullName: string;
  readonly email: string | null;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
}

export function resolvePublicAppBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env.PUBLIC_APP_URL?.trim();
  if (explicit) {
    return explicit.replace(/\/+$/, "");
  }
  const firstCorsOrigin = env.CORS_ORIGIN?.split(",")
    .map((item) => item.trim())
    .find(Boolean);
  return (firstCorsOrigin ?? "http://localhost:3000").replace(/\/+$/, "");
}

export function formatWibReadable(date: Date): string {
  const p = getWibTimestampParts(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hours)}:${pad(p.minutes)} WIB`;
}

export function computeQrStatus(
  row: { revokedAt: Date | null; expiresAt: Date | null },
  now = new Date(),
): QrComputedStatus {
  if (row.revokedAt) return "REVOKED";
  if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) return "EXPIRED";
  return "ACTIVE";
}

export function computeConversionPct(openCount: number, submitCount: number): number {
  if (openCount <= 0) return 0;
  return Number(Math.min(100, (submitCount / openCount) * 100).toFixed(1));
}

export function detectDeviceType(userAgent: string | null | undefined): "Smartphone" | "Tablet" | "Desktop" {
  const ua = (userAgent ?? "").toLowerCase();
  if (!ua) return "Desktop";
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) return "Tablet";
  if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) return "Smartphone";
  return "Desktop";
}

export function generateRandomCode(length: number): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += SAFE_SHORT_ALPHABET[bytes[i]! % SAFE_SHORT_ALPHABET.length];
  }
  return out;
}

export async function generateUniqueShortCode(repository: QrLinksRepository): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = generateRandomCode(8);
    const exists = await repository.findByShortCode(candidate);
    if (!exists) return candidate;
  }
  throw new QrLinksError(500, "SHORT_CODE_GENERATION_FAILED", "Gagal membuat short code QR unik.");
}

export async function generateUniqueQrLabel(repository: QrLinksRepository, now = new Date()): Promise<string> {
  const year = getWibTimestampParts(now).year;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const suffix = generateRandomCode(5).toUpperCase();
    const candidate = `QR-${year}-${suffix}`;
    const exists = await repository.findByQrCodeLabel(candidate);
    if (!exists) return candidate;
  }
  throw new QrLinksError(500, "QR_LABEL_GENERATION_FAILED", "Gagal membuat kode label QR unik.");
}

export function computeExpiresAt(
  preset: QrExpiryPreset,
  customIso?: string | null,
  now = new Date(),
): Date | null {
  switch (preset) {
    case "15m":
      return new Date(now.getTime() + 15 * 60 * 1000);
    case "1h":
      return new Date(now.getTime() + 60 * 60 * 1000);
    case "24h":
      return new Date(now.getTime() + 24 * 60 * 60 * 1000);
    case "7d":
      return new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    case "30d":
      return new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    case "never":
      return null;
    case "custom": {
      if (!customIso) {
        throw new QrLinksError(400, "INVALID_EXPIRY", "Tanggal kedaluwarsa kustom wajib diisi.");
      }
      const parsed = new Date(customIso);
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= now.getTime()) {
        throw new QrLinksError(
          400,
          "INVALID_EXPIRY",
          "Tanggal kedaluwarsa kustom harus berada di masa depan (WIB).",
        );
      }
      return parsed;
    }
  }
}

export function toQrLinkDto(row: QrLinkWithRelations, baseUrl: string, now = new Date()): QrLinkListItem {
  return {
    id: row.id,
    qrCodeLabel: row.qrCodeLabel,
    shortCode: row.shortCode,
    shortUrl: `${baseUrl}/q/${row.shortCode}`,
    title: row.title,
    type: row.type,
    categoryMode: row.categoryMode,
    lockedCategory: row.lockedCategory,
    status: computeQrStatus(row, now),
    isSystemDefault: row.shortCode === SYSTEM_PROTECTED_SHORT_CODE,
    project: row.project
      ? {
          id: row.project.id,
          code: row.project.code,
          name: row.project.name,
          clientName: row.project.clientName,
          status: row.project.status,
        }
      : null,
    personnel: row.personnel
      ? {
          id: row.personnel.id,
          name: row.personnel.name,
          division: row.personnel.division,
        }
      : null,
    prefill: {
      clientName: row.prefillClientName,
      clientInstitution: row.prefillClientInstitution,
      clientRole: row.prefillClientRole,
      clientPhone: row.prefillClientPhone,
    },
    expiryPreset: row.expiryPreset,
    expiresAt: row.expiresAt ? getWibTimestampParts(row.expiresAt).isoWib : null,
    expiresAtWib: row.expiresAt ? formatWibReadable(row.expiresAt) : null,
    revokedAt: row.revokedAt ? getWibTimestampParts(row.revokedAt).isoWib : null,
    revokedAtWib: row.revokedAt ? formatWibReadable(row.revokedAt) : null,
    revokedReason: row.revokedReason,
    openCount: row.openCount,
    submitCount: row.submitCount,
    conversionRatePct: computeConversionPct(row.openCount, row.submitCount),
    lastOpenedAtWib: row.lastOpenedAt ? formatWibReadable(row.lastOpenedAt) : null,
    lastSubmittedAtWib: row.lastSubmittedAt ? formatWibReadable(row.lastSubmittedAt) : null,
    lastDevice: row.lastDevice,
    createdAtWib: formatWibReadable(row.createdAt),
  };
}

export function qrAuditSnapshot(item: QrLinkListItem): Prisma.InputJsonObject {
  return {
    id: item.id,
    qrCodeLabel: item.qrCodeLabel,
    shortCode: item.shortCode,
    title: item.title,
    type: item.type,
    categoryMode: item.categoryMode,
    lockedCategory: item.lockedCategory,
    status: item.status,
    projectId: item.project?.id ?? null,
    projectCode: item.project?.code ?? null,
    personnelId: item.personnel?.id ?? null,
    expiryPreset: item.expiryPreset,
    expiresAt: item.expiresAt,
    revokedAt: item.revokedAt,
    revokedReason: item.revokedReason,
  };
}
