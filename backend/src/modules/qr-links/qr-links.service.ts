import type {
  CreateQrLinkInput,
  ListQrLinksQuery,
  ListQrScanLogsQuery,
  RevokeQrLinkInput,
} from "@kawan-lrs/shared";
import type { PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "../../core/prisma.js";
import { MasterDataService } from "../master-data/master-data.service.js";
import { QrLinksAdminService } from "./qr-links-admin.service.js";
import {
  QrLinksError,
  resolvePublicAppBaseUrl,
  type QrLinksActorContext,
} from "./qr-links-helpers.js";
import { QrLinksPublicService } from "./qr-links-public.service.js";
import { QrLinksRepository } from "./qr-links.repository.js";

export { QrLinksError, resolvePublicAppBaseUrl, type QrLinksActorContext };

/**
 * MOD-05 Service Facade — Generator QR Code proyek, short link `/q/[code]`,
 * kartu PNG, pencabutan (revoke), dan monitoring log scan/konversi.
 */
export class QrLinksService {
  private readonly admin: QrLinksAdminService;
  private readonly publicResolver: QrLinksPublicService;

  constructor(
    private readonly repository: QrLinksRepository = new QrLinksRepository(),
    masterDataService: MasterDataService = new MasterDataService(),
    db: PrismaClient = defaultPrisma,
  ) {
    this.admin = new QrLinksAdminService(repository, masterDataService, db);
    this.publicResolver = new QrLinksPublicService(repository, masterDataService);
  }

  getModuleMetadata(): { moduleCode: string; status: "active" } {
    return { moduleCode: this.repository.moduleCode, status: "active" };
  }

  listQrLinks(query: ListQrLinksQuery) {
    return this.admin.listQrLinks(query);
  }

  createQrLink(input: CreateQrLinkInput, actor: QrLinksActorContext) {
    return this.admin.createQrLink(input, actor);
  }

  revokeQrLink(id: string, input: RevokeQrLinkInput, actor: QrLinksActorContext) {
    return this.admin.revokeQrLink(id, input, actor);
  }

  deleteQrLink(id: string, actor: QrLinksActorContext) {
    return this.admin.deleteQrLink(id, actor);
  }

  listScanLogs(id: string, query: ListQrScanLogsQuery) {
    return this.admin.listScanLogs(id, query);
  }

  getQrSvg(id: string) {
    return this.admin.getQrSvg(id);
  }

  getQrCardPng(id: string) {
    return this.admin.getQrCardPng(id);
  }

  getPublicQrContext(rawShortCode: string) {
    return this.publicResolver.getPublicQrContext(rawShortCode);
  }

  resolvePublicQrLink(
    rawShortCode: string,
    requestMeta: { readonly ipAddress: string | null; readonly userAgent: string | null },
  ) {
    return this.publicResolver.resolvePublicQrLink(rawShortCode, requestMeta);
  }

  markQrVisitSubmitted(visitCode: string, surveyResponseId?: string | null) {
    return this.publicResolver.markQrVisitSubmitted(visitCode, surveyResponseId);
  }
}
