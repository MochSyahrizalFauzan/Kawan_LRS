import type {
  PublicQrContext,
  QrResolveErrorCode,
  QrResolveResponse,
} from "@kawan-lrs/shared";
import { sha256Hex } from "../../core/auth-security/index.js";
import type { MasterDataService } from "../master-data/master-data.service.js";
import type { QrLinksRepository, QrLinkWithRelations } from "./qr-links.repository.js";
import {
  detectDeviceType,
  formatWibReadable,
  generateRandomCode,
  QrLinksError,
} from "./qr-links-helpers.js";

/**
 * Resolver QR Zero-Login publik (`/q/[code]`), konteks read-only `MOD-01`,
 * dan hook konversi `SUBMITTED`.
 */
export class QrLinksPublicService {
  constructor(
    private readonly repository: QrLinksRepository,
    private readonly masterDataService: MasterDataService,
  ) {}

  private async validateAndLoadActiveQr(rawShortCode: string): Promise<{
    readonly row: QrLinkWithRelations;
    readonly projectSummary: PublicQrContext["project"];
    readonly now: Date;
  }> {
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

    const projectSummary = await this.resolveLiveProjectSummary(row);
    return { row, projectSummary, now };
  }

  private async resolveLiveProjectSummary(
    row: QrLinkWithRelations,
  ): Promise<PublicQrContext["project"]> {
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
      return {
        id: liveProject.id,
        code: liveProject.code,
        name: liveProject.name,
        clientName: liveProject.clientName,
        status: liveProject.status,
      };
    }

    if (!row.project) return null;
    return {
      id: row.project.id,
      code: row.project.code,
      name: row.project.name,
      clientName: row.project.clientName,
      status: row.project.status,
    };
  }

  /**
   * Memvalidasi status QR dan mengembalikan konteks read-only bagi Portal Publik (`MOD-01`)
   * TANPA menaikkan `openCount` dan TANPA menulis `qr_scan_logs`.
   */
  async getPublicQrContext(rawShortCode: string): Promise<PublicQrContext> {
    const { row, projectSummary } = await this.validateAndLoadActiveQr(rawShortCode);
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
    const { row, now } = await this.validateAndLoadActiveQr(rawShortCode);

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
