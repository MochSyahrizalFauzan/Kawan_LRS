import { randomBytes } from "node:crypto";
import type {
  CreateQrLinkInput,
  ListQrLinksQuery,
  ListQrScanLogsQuery,
  PublicQrContext,
  QrComputedStatus,
  QrExpiryPreset,
  QrLinkListItem,
  QrLinkListResponse,
  QrResolveErrorCode,
  QrResolveResponse,
  QrScanLogItem,
  QrScanLogListResponse,
  RevokeQrLinkInput,
} from "@kawan-lrs/shared";
import type { Prisma, PrismaClient } from "@prisma/client";
import { getWibTimestampParts, sha256Hex, writeAuditLog } from "../../core/auth-security/index.js";
import { prisma as defaultPrisma } from "../../core/prisma.js";
import { MasterDataService } from "../master-data/master-data.service.js";
import { renderQrCardPng, renderQrSvg } from "./qr-card-renderer.js";
import { QrLinksRepository, type QrLinkWithRelations } from "./qr-links.repository.js";

const SYSTEM_PROTECTED_SHORT_CODE = "qr-general";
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

function formatWibReadable(date: Date): string {
  const p = getWibTimestampParts(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hours)}:${pad(p.minutes)} WIB`;
}

function computeQrStatus(row: { revokedAt: Date | null; expiresAt: Date | null }, now = new Date()): QrComputedStatus {
  if (row.revokedAt) return "REVOKED";
  if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) return "EXPIRED";
  return "ACTIVE";
}

function computeConversionPct(openCount: number, submitCount: number): number {
  if (openCount <= 0) return 0;
  return Number(Math.min(100, (submitCount / openCount) * 100).toFixed(1));
}

function detectDeviceType(userAgent: string | null | undefined): "Smartphone" | "Tablet" | "Desktop" {
  const ua = (userAgent ?? "").toLowerCase();
  if (!ua) return "Desktop";
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    return "Tablet";
  }
  if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) {
    return "Smartphone";
  }
  return "Desktop";
}

function generateRandomCode(length: number): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += SAFE_SHORT_ALPHABET[bytes[i]! % SAFE_SHORT_ALPHABET.length];
  }
  return out;
}

function computeExpiresAt(preset: QrExpiryPreset, customIso?: string | null, now = new Date()): Date | null {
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

function toQrLinkDto(row: QrLinkWithRelations, baseUrl: string, now = new Date()): QrLinkListItem {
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

function qrAuditSnapshot(item: QrLinkListItem): Prisma.InputJsonObject {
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

/**
 * MOD-05 Service — Generator QR Code proyek, short link `/q/[code]`, kartu PNG,
 * pencabutan (revoke), dan monitoring log scan/konversi.
 *
 * Komunikasi lintas modul dengan MOD-06 HANYA melalui `MasterDataService`
 * (dilarang mengimpor `master-data.repository.ts`).
 */
export class QrLinksService {
  constructor(
    private readonly repository: QrLinksRepository = new QrLinksRepository(),
    private readonly masterDataService: MasterDataService = new MasterDataService(),
    private readonly db: PrismaClient = defaultPrisma,
  ) {}

  getModuleMetadata(): { moduleCode: string; status: "active" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "active",
    };
  }

  private async generateUniqueShortCode(): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const candidate = generateRandomCode(8);
      const exists = await this.repository.findByShortCode(candidate);
      if (!exists) return candidate;
    }
    throw new QrLinksError(500, "SHORT_CODE_GENERATION_FAILED", "Gagal membuat short code QR unik.");
  }

  private async generateUniqueQrLabel(now = new Date()): Promise<string> {
    const year = getWibTimestampParts(now).year;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const suffix = generateRandomCode(5).toUpperCase();
      const candidate = `QR-${year}-${suffix}`;
      const exists = await this.repository.findByQrCodeLabel(candidate);
      if (!exists) return candidate;
    }
    throw new QrLinksError(500, "QR_LABEL_GENERATION_FAILED", "Gagal membuat kode label QR unik.");
  }

  // ===========================================================================
  // ADMIN OPERATIONS
  // ===========================================================================

  async listQrLinks(query: ListQrLinksQuery): Promise<QrLinkListResponse> {
    const now = new Date();
    const baseUrl = resolvePublicAppBaseUrl();
    const { total, items, summary } = await this.repository.listQrLinks({
      search: query.search,
      type: query.type,
      projectId: query.projectId,
      status: query.status,
      page: query.page,
      pageSize: query.pageSize,
    });

    return {
      items: items.map((row) => toQrLinkDto(row, baseUrl, now)),
      summary: {
        ...summary,
        conversionRatePct: computeConversionPct(summary.totalOpened, summary.totalSubmitted),
      },
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  }

  async createQrLink(input: CreateQrLinkInput, actor: QrLinksActorContext): Promise<QrLinkListItem> {
    const now = new Date();
    let resolvedProjectId: string | null = null;
    let resolvedPersonnelId: string | null = null;

    if (input.type === "PROJECT") {
      if (!input.projectId) {
        throw new QrLinksError(400, "PROJECT_REQUIRED", "Proyek wajib dipilih untuk QR tipe PROJECT.");
      }
      const project = await this.masterDataService.getProjectById(input.projectId);
      if (!project) {
        throw new QrLinksError(404, "PROJECT_NOT_FOUND", "Master proyek yang dipilih tidak ditemukan.");
      }
      if (project.status !== "ACTIVE") {
        throw new QrLinksError(
          409,
          "PROJECT_NOT_ACTIVE",
          `Proyek "${project.name}" berstatus ${project.status}. QR Code hanya dapat dibuat untuk proyek berstatus ACTIVE.`,
        );
      }
      resolvedProjectId = project.id;
    }

    if (input.personnelId) {
      const personnel = await this.masterDataService.getPersonnelById(input.personnelId);
      if (!personnel) {
        throw new QrLinksError(404, "PERSONNEL_NOT_FOUND", "Personel pendamping tidak ditemukan.");
      }
      if (!personnel.isActive) {
        throw new QrLinksError(
          409,
          "PERSONNEL_INACTIVE",
          `Personel "${personnel.name}" sedang nonaktif. Pilih personel aktif atau kosongkan.`,
        );
      }
      resolvedPersonnelId = personnel.id;
    }

    const expiresAt = computeExpiresAt(input.expiryPreset, input.expiresAt, now);
    const shortCode = await this.generateUniqueShortCode();
    const qrCodeLabel = await this.generateUniqueQrLabel(now);

    const created = await this.repository.createQrLink({
      qrCodeLabel,
      shortCode,
      title: input.title.trim(),
      type: input.type,
      categoryMode: input.categoryMode,
      lockedCategory: input.categoryMode === "LOCKED" ? (input.lockedCategory ?? null) : null,
      projectId: resolvedProjectId,
      personnelId: resolvedPersonnelId,
      prefillClientName: input.prefillClientName,
      prefillClientInstitution: input.prefillClientInstitution,
      prefillClientRole: input.prefillClientRole,
      prefillClientPhone: input.prefillClientPhone,
      expiryPreset: input.expiryPreset,
      expiresAt,
      createdById: actor.userId,
    });

    const dto = toQrLinkDto(created, resolvePublicAppBaseUrl(), now);

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "QR_LINK",
        action: "QR_CREATE",
        targetType: "QrLink",
        targetId: dto.id,
        targetRef: dto.shortCode,
        beforePayload: null,
        afterPayload: qrAuditSnapshot(dto),
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return dto;
  }

  async revokeQrLink(
    id: string,
    input: RevokeQrLinkInput,
    actor: QrLinksActorContext,
  ): Promise<QrLinkListItem> {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new QrLinksError(404, "QR_NOT_FOUND", "Tautan QR tidak ditemukan.");
    }
    if (existing.shortCode === SYSTEM_PROTECTED_SHORT_CODE) {
      throw new QrLinksError(
        409,
        "QR_SYSTEM_PROTECTED",
        "Tautan QR Umum bawaan sistem (qr-general) dilindungi dan tidak dapat dicabut.",
      );
    }
    if (existing.revokedAt) {
      throw new QrLinksError(409, "QR_ALREADY_REVOKED", "Tautan QR ini sudah dicabut sebelumnya.");
    }

    const baseUrl = resolvePublicAppBaseUrl();
    const beforeDto = toQrLinkDto(existing, baseUrl);
    const now = new Date();
    const updated = await this.repository.revokeQrLink(id, now, input.revokedReason.trim());
    const afterDto = toQrLinkDto(updated, baseUrl, now);

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "QR_LINK",
        action: "QR_REVOKE",
        targetType: "QrLink",
        targetId: afterDto.id,
        targetRef: afterDto.shortCode,
        reason: input.revokedReason.trim(),
        beforePayload: qrAuditSnapshot(beforeDto),
        afterPayload: qrAuditSnapshot(afterDto),
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return afterDto;
  }

  async deleteQrLink(id: string, actor: QrLinksActorContext): Promise<{ deletedId: string }> {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new QrLinksError(404, "QR_NOT_FOUND", "Tautan QR tidak ditemukan.");
    }
    if (existing.shortCode === SYSTEM_PROTECTED_SHORT_CODE) {
      throw new QrLinksError(
        409,
        "QR_SYSTEM_PROTECTED",
        "Tautan QR Umum bawaan sistem (qr-general) dilindungi dan tidak dapat dihapus.",
      );
    }

    const beforeDto = toQrLinkDto(existing, resolvePublicAppBaseUrl());
    await this.repository.deleteQrLink(id);

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "QR_LINK",
        action: "QR_DELETE",
        targetType: "QrLink",
        targetId: beforeDto.id,
        targetRef: beforeDto.shortCode,
        beforePayload: qrAuditSnapshot(beforeDto),
        afterPayload: null,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return { deletedId: id };
  }

  async listScanLogs(id: string, query: ListQrScanLogsQuery): Promise<QrScanLogListResponse> {
    const qrRow = await this.repository.findById(id);
    if (!qrRow) {
      throw new QrLinksError(404, "QR_NOT_FOUND", "Tautan QR tidak ditemukan.");
    }

    const { total, items } = await this.repository.listScanLogs({
      qrLinkId: id,
      status: query.status,
      page: query.page,
      pageSize: query.pageSize,
    });

    const mappedLogs: QrScanLogItem[] = items.map((log) => ({
      id: log.id,
      visitCode: log.visitCode,
      status: log.status,
      deviceType: log.deviceType,
      openedAt: getWibTimestampParts(log.openedAt).isoWib,
      openedAtWib: formatWibReadable(log.openedAt),
      submittedAt: log.submittedAt ? getWibTimestampParts(log.submittedAt).isoWib : null,
      submittedAtWib: log.submittedAt ? formatWibReadable(log.submittedAt) : null,
      durationSeconds: log.durationSeconds,
      surveyResponseId: log.surveyResponseId,
    }));

    return {
      qrLink: toQrLinkDto(qrRow, resolvePublicAppBaseUrl()),
      items: mappedLogs,
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  }

  async getQrSvg(id: string): Promise<{ svg: string; shortCode: string }> {
    const row = await this.repository.findById(id);
    if (!row) {
      throw new QrLinksError(404, "QR_NOT_FOUND", "Tautan QR tidak ditemukan.");
    }
    const shortUrl = `${resolvePublicAppBaseUrl()}/q/${row.shortCode}`;
    const svg = await renderQrSvg(shortUrl);
    return { svg, shortCode: row.shortCode };
  }

  async getQrCardPng(id: string): Promise<{ buffer: Buffer; filename: string }> {
    const row = await this.repository.findById(id);
    if (!row) {
      throw new QrLinksError(404, "QR_NOT_FOUND", "Tautan QR tidak ditemukan.");
    }
    const dto = toQrLinkDto(row, resolvePublicAppBaseUrl());
    const expiryLabelWib = dto.expiresAtWib
      ? `Berlaku s.d. ${dto.expiresAtWib}`
      : "Berlaku Permanen (WIB)";

    const buffer = await renderQrCardPng({
      qrCodeLabel: dto.qrCodeLabel,
      shortCode: dto.shortCode,
      shortUrl: dto.shortUrl,
      title: dto.title,
      type: dto.type,
      categoryMode: dto.categoryMode,
      lockedCategory: dto.lockedCategory,
      projectName: dto.project?.name ?? null,
      projectCode: dto.project?.code ?? null,
      clientName: dto.project?.clientName ?? null,
      expiryLabelWib,
    });

    const safeCode = dto.shortCode.replace(/[^A-Za-z0-9_-]/g, "");
    return {
      buffer,
      filename: `KAWAN-LRS-QR-${safeCode || "card"}.png`,
    };
  }

  // ===========================================================================
  // PUBLIC ZERO-LOGIN RESOLVER & READ-ONLY CONTEXT (MOD-01)
  // ===========================================================================

  /**
   * Memvalidasi status QR (aktif, belum dicabut/kedaluwarsa, proyek aktif) dan
   * mengembalikan konteks read-only bagi Portal Publik (`MOD-01`) TANPA
   * menaikkan `openCount` dan TANPA menulis `qr_scan_logs`.
   */
  async getPublicQrContext(rawShortCode: string): Promise<PublicQrContext> {
    const normalized = rawShortCode.trim().toLowerCase();
    if (!normalized) {
      throw new QrLinksError(404, "QR_NOT_FOUND" satisfies QrResolveErrorCode, "Kode QR tidak valid.");
    }

    const row = await this.repository.findByShortCode(normalized);
    if (!row) {
      throw new QrLinksError(
        404,
        "QR_NOT_FOUND" satisfies QrResolveErrorCode,
        "Tautan QR tidak ditemukan atau sudah dihapus.",
      );
    }

    if (row.revokedAt) {
      throw new QrLinksError(
        410,
        "QR_REVOKED" satisfies QrResolveErrorCode,
        "Tautan QR ini telah dinonaktifkan (dicabut) oleh administrator.",
        {
          shortCode: row.shortCode,
          qrCodeLabel: row.qrCodeLabel,
          revokedAtWib: formatWibReadable(row.revokedAt),
          revokedReason: row.revokedReason,
        },
      );
    }

    const now = new Date();
    if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) {
      throw new QrLinksError(
        410,
        "QR_EXPIRED" satisfies QrResolveErrorCode,
        "Masa berlaku tautan QR ini telah berakhir.",
        {
          shortCode: row.shortCode,
          qrCodeLabel: row.qrCodeLabel,
          expiresAtWib: formatWibReadable(row.expiresAt),
        },
      );
    }

    let projectSummary: PublicQrContext["project"] = null;
    if (row.type === "PROJECT") {
      const liveProject = row.projectId
        ? await this.masterDataService.getProjectById(row.projectId)
        : null;
      if (!liveProject || liveProject.status !== "ACTIVE") {
        throw new QrLinksError(
          410,
          "PROJECT_INACTIVE" satisfies QrResolveErrorCode,
          "Proyek terkait tautan QR ini sudah selesai atau diarsipkan.",
          {
            shortCode: row.shortCode,
            qrCodeLabel: row.qrCodeLabel,
            projectName: liveProject?.name ?? row.project?.name ?? null,
            projectStatus: liveProject?.status ?? "ARCHIVED",
          },
        );
      }
      projectSummary = {
        id: liveProject.id,
        code: liveProject.code,
        name: liveProject.name,
        clientName: liveProject.clientName,
        status: liveProject.status,
      };
    } else if (row.project) {
      projectSummary = {
        id: row.project.id,
        code: row.project.code,
        name: row.project.name,
        clientName: row.project.clientName,
        status: row.project.status,
      };
    }

    return {
      valid: true,
      qrLinkId: row.id,
      qrCodeLabel: row.qrCodeLabel,
      shortCode: row.shortCode,
      title: row.title,
      type: row.type,
      categoryMode: row.categoryMode,
      lockedCategory: row.lockedCategory,
      project: projectSummary,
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
    };
  }

  async resolvePublicQrLink(
    rawShortCode: string,
    requestMeta: { readonly ipAddress: string | null; readonly userAgent: string | null },
  ): Promise<QrResolveResponse> {
    const normalized = rawShortCode.trim().toLowerCase();
    if (!normalized) {
      throw new QrLinksError(404, "QR_NOT_FOUND" satisfies QrResolveErrorCode, "Kode QR tidak valid.");
    }

    const row = await this.repository.findByShortCode(normalized);
    if (!row) {
      throw new QrLinksError(
        404,
        "QR_NOT_FOUND" satisfies QrResolveErrorCode,
        "Tautan QR tidak ditemukan atau sudah dihapus.",
      );
    }

    if (row.revokedAt) {
      throw new QrLinksError(
        410,
        "QR_REVOKED" satisfies QrResolveErrorCode,
        "Tautan QR ini telah dinonaktifkan (dicabut) oleh administrator.",
        {
          shortCode: row.shortCode,
          qrCodeLabel: row.qrCodeLabel,
          revokedAtWib: formatWibReadable(row.revokedAt),
          revokedReason: row.revokedReason,
        },
      );
    }

    const now = new Date();
    if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) {
      throw new QrLinksError(
        410,
        "QR_EXPIRED" satisfies QrResolveErrorCode,
        "Masa berlaku tautan QR ini telah berakhir.",
        {
          shortCode: row.shortCode,
          qrCodeLabel: row.qrCodeLabel,
          expiresAtWib: formatWibReadable(row.expiresAt),
        },
      );
    }

    if (row.type === "PROJECT") {
      const liveProject = row.projectId
        ? await this.masterDataService.getProjectById(row.projectId)
        : null;
      if (!liveProject || liveProject.status !== "ACTIVE") {
        throw new QrLinksError(
          410,
          "PROJECT_INACTIVE" satisfies QrResolveErrorCode,
          "Proyek terkait tautan QR ini sudah selesai atau diarsipkan.",
          {
            shortCode: row.shortCode,
            qrCodeLabel: row.qrCodeLabel,
            projectName: liveProject?.name ?? row.project?.name ?? null,
            projectStatus: liveProject?.status ?? "ARCHIVED",
          },
        );
      }
    }

    const visitCode = `VIS-${Date.now().toString(36)}-${generateRandomCode(6)}`;
    const deviceType = detectDeviceType(requestMeta.userAgent);
    const ipHash = requestMeta.ipAddress ? sha256Hex(requestMeta.ipAddress) : null;

    const { qrLink } = await this.repository.recordPublicVisitTransaction({
      qrLinkId: row.id,
      visitCode,
      deviceType,
      userAgent: requestMeta.userAgent ? requestMeta.userAgent.slice(0, 512) : null,
      ipHash,
      openedAt: now,
    });

    // Sesuai Flowchart To-Be SDLC.docx: seluruh QR valid menuju Gateway `/`
    // agar klien tetap memiliki pilihan Survei atau Keluhan di gerbang.
    const params = new URLSearchParams({
      qr: qrLink.shortCode,
      visit: visitCode,
    });
    if (qrLink.categoryMode === "LOCKED" && qrLink.lockedCategory) {
      params.set("kategori", qrLink.lockedCategory);
    }

    return {
      valid: true,
      qrLinkId: qrLink.id,
      qrCodeLabel: qrLink.qrCodeLabel,
      shortCode: qrLink.shortCode,
      visitCode,
      title: qrLink.title,
      type: qrLink.type,
      categoryMode: qrLink.categoryMode,
      lockedCategory: qrLink.lockedCategory,
      project: qrLink.project
        ? {
            id: qrLink.project.id,
            code: qrLink.project.code,
            name: qrLink.project.name,
            clientName: qrLink.project.clientName,
            status: qrLink.project.status,
          }
        : null,
      personnel: qrLink.personnel
        ? {
            id: qrLink.personnel.id,
            name: qrLink.personnel.name,
            division: qrLink.personnel.division,
          }
        : null,
      prefill: {
        clientName: qrLink.prefillClientName,
        clientInstitution: qrLink.prefillClientInstitution,
        clientRole: qrLink.prefillClientRole,
        clientPhone: qrLink.prefillClientPhone,
      },
      redirectPath: `/?${params.toString()}`,
    };
  }

  /**
   * Hook lintas modul untuk `MOD-01` (`public-portal`): menandai kunjungan QR
   * sebagai `SUBMITTED` dan menaikkan `submitCount` secara idempoten.
   */
  async markQrVisitSubmitted(
    visitCode: string,
    surveyResponseId?: string | null,
  ): Promise<{ updated: boolean; qrLinkId: string | null; durationSeconds: number | null }> {
    const cleaned = visitCode.trim();
    if (!cleaned) {
      return { updated: false, qrLinkId: null, durationSeconds: null };
    }
    return this.repository.markVisitSubmittedTransaction({
      visitCode: cleaned,
      surveyResponseId: surveyResponseId ?? null,
      submittedAt: new Date(),
    });
  }
}
