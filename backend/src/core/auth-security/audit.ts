import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "../prisma.js";

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface WibTimestampParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hours: number;
  readonly minutes: number;
  readonly seconds: number;
  readonly isoWib: string;
}

/**
 * Mengekstrak komponen tanggal & stempel ISO-8601 zona waktu WIB (`Asia/Jakarta`, UTC+7).
 */
export function getWibTimestampParts(date: Date = new Date()): WibTimestampParts {
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, "0");

  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hours = shifted.getUTCHours();
  const minutes = shifted.getUTCMinutes();
  const seconds = shifted.getUTCSeconds();

  return {
    year,
    month,
    day,
    hours,
    minutes,
    seconds,
    isoWib: `${year}-${pad(month)}-${pad(day)}T${pad(hours)}:${pad(minutes)}:${pad(seconds)}+07:00`,
  };
}

export type AuditModuleName =
  | "SURVEY"
  | "COMPLAINT"
  | "PROJECT_PERSONNEL"
  | "QR_LINK"
  | "SETTINGS"
  | "RBAC"
  | "EXPORT"
  | "SECURITY";

export interface WriteAuditLogInput {
  readonly actorUserId?: string | null;
  readonly actorName: string;
  readonly actorEmail?: string | null;
  readonly module: AuditModuleName;
  readonly action: string;
  readonly targetType?: string | null;
  readonly targetId?: string | null;
  readonly targetRef?: string | null;
  readonly reason?: string | null;
  readonly beforePayload?: Prisma.InputJsonValue | null;
  readonly afterPayload?: Prisma.InputJsonValue | null;
  readonly ipAddress?: string | null;
  readonly userAgent?: string | null;
  readonly timestamp?: Date;
}

export interface AuditLogWriteResult {
  readonly id: string;
  readonly createdAt: Date;
  readonly timestampWib: string;
}

/**
 * Layanan pencatatan Audit Trail Global bersifat append-only (immutable) ke `audit_logs`
 * dengan stempel waktu WIB (`Asia/Jakarta`).
 */
export async function writeAuditLog(
  input: WriteAuditLogInput,
  client: PrismaClient = defaultPrisma,
): Promise<AuditLogWriteResult> {
  const createdAt = input.timestamp ?? new Date();
  const wib = getWibTimestampParts(createdAt);

  const created = await client.auditLog.create({
    data: {
      actorUserId: input.actorUserId ?? null,
      actorName: input.actorName.trim() || "SYSTEM",
      actorEmail: input.actorEmail ?? null,
      module: input.module,
      action: input.action.trim(),
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      targetRef: input.targetRef ?? null,
      reason: input.reason ?? null,
      beforePayload: input.beforePayload ?? undefined,
      afterPayload: input.afterPayload ?? undefined,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      createdAt,
    },
    select: {
      id: true,
      createdAt: true,
    },
  });

  return {
    id: created.id,
    createdAt: created.createdAt,
    timestampWib: wib.isoWib,
  };
}
