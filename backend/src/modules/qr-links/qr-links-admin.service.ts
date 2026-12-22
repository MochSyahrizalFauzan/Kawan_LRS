import type {
  CreateQrLinkInput,
  ListQrLinksQuery,
  ListQrScanLogsQuery,
  QrLinkListItem,
  QrLinkListResponse,
  QrScanLogItem,
  QrScanLogListResponse,
  RevokeQrLinkInput,
} from "@kawan-lrs/shared";
import type { PrismaClient } from "@prisma/client";
import { getWibTimestampParts, writeAuditLog } from "../../core/auth-security/index.js";
import type { MasterDataService } from "../master-data/master-data.service.js";
import { renderQrCardPng, renderQrSvg } from "./qr-card-renderer.js";
import type { QrLinksRepository } from "./qr-links.repository.js";
import {
  computeConversionPct,
  computeExpiresAt,
  formatWibReadable,
  generateUniqueQrLabel,
  generateUniqueShortCode,
  qrAuditSnapshot,
  QrLinksError,
  resolvePublicAppBaseUrl,
  SYSTEM_PROTECTED_SHORT_CODE,
  toQrLinkDto,
  type QrLinksActorContext,
} from "./qr-links-helpers.js";

export class QrLinksAdminService {
  constructor(
    private readonly repository: QrLinksRepository,
    private readonly masterDataService: MasterDataService,
    private readonly db: PrismaClient,
  ) {}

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

  private async resolveProjectForQr(input: CreateQrLinkInput): Promise<string | null> {
    if (input.type !== "PROJECT") return null;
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
    return project.id;
  }

  private async resolvePersonnelForQr(personnelId?: string | null): Promise<string | null> {
    if (!personnelId) return null;
    const personnel = await this.masterDataService.getPersonnelById(personnelId);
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
    return personnel.id;
  }

  async createQrLink(input: CreateQrLinkInput, actor: QrLinksActorContext): Promise<QrLinkListItem> {
    const now = new Date();
    const resolvedProjectId = await this.resolveProjectForQr(input);
    const resolvedPersonnelId = await this.resolvePersonnelForQr(input.personnelId);

    const expiresAt = computeExpiresAt(input.expiryPreset, input.expiresAt, now);
    const shortCode = await generateUniqueShortCode(this.repository);
    const qrCodeLabel = await generateUniqueQrLabel(this.repository, now);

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
}
