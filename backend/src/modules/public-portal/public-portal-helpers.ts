import { randomBytes } from "node:crypto";
import { SMAP_ISO_37001_URL, type PublicQrContext } from "@kawan-lrs/shared";
import { getWibTimestampParts } from "../../core/auth-security/index.js";
import type { MasterDataService } from "../master-data/master-data.service.js";
import { QrLinksError, type QrLinksService } from "../qr-links/qr-links.service.js";

export const DEFAULT_GENERAL_PROJECT_SNAPSHOT = "Umum / General" as const;

export class PublicPortalError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "PublicPortalError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function formatWibDateTime(date: Date): string {
  const p = getWibTimestampParts(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hours)}:${pad(p.minutes)}:${pad(p.seconds)} WIB`;
}

export function generateReferenceCode(prefix: "SRV" | "KLH", now: Date): string {
  const p = getWibTimestampParts(now);
  const pad = (n: number) => String(n).padStart(2, "0");
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${p.year}${pad(p.month)}${pad(p.day)}-${suffix}`;
}

export function resolveSmapUrl(): string {
  return (process.env.NEXT_PUBLIC_SMAP_URL ?? SMAP_ISO_37001_URL).trim() || SMAP_ISO_37001_URL;
}

export async function resolvePublicQrAndProject(params: {
  readonly qrShortCode?: string | null;
  readonly projectId?: string | null;
  readonly customProjectName?: string | null;
  readonly qrLinksService: QrLinksService;
  readonly masterDataService: MasterDataService;
}): Promise<{
  readonly qrContext: PublicQrContext | null;
  readonly projectId: string | null;
  readonly projectCodeSnapshot: string | null;
  readonly projectNameSnapshot: string;
}> {
  let qrContext: PublicQrContext | null = null;
  if (params.qrShortCode) {
    try {
      qrContext = await params.qrLinksService.getPublicQrContext(params.qrShortCode);
    } catch (error) {
      if (error instanceof QrLinksError) {
        throw new PublicPortalError(error.status, error.code, error.message, error.details);
      }
      throw error;
    }
  }

  let projectId: string | null = qrContext?.project?.id ?? params.projectId ?? null;
  let projectCodeSnapshot: string | null = qrContext?.project?.code ?? null;
  let projectNameSnapshot: string =
    qrContext?.project?.name ??
    params.customProjectName?.trim() ??
    DEFAULT_GENERAL_PROJECT_SNAPSHOT;

  if (!qrContext?.project && projectId) {
    const project = await params.masterDataService.getProjectById(projectId);
    if (!project) {
      throw new PublicPortalError(404, "PROJECT_NOT_FOUND", "Proyek yang dipilih tidak ditemukan.");
    }
    if (project.status !== "ACTIVE") {
      throw new PublicPortalError(409, "PROJECT_INACTIVE", "Proyek yang dipilih sudah tidak aktif.");
    }
    projectId = project.id;
    projectCodeSnapshot = project.code;
    projectNameSnapshot = project.name;
  }

  return { qrContext, projectId, projectCodeSnapshot, projectNameSnapshot };
}
