import type { SubmitPublicComplaintInput, SubmitPublicSurveyInput } from "@kawan-lrs/shared";
import type { PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "../../core/prisma.js";
import type { AttachmentUploadInput } from "../../core/storage/index.js";
import { MasterDataService } from "../master-data/master-data.service.js";
import { QrLinksService } from "../qr-links/qr-links.service.js";
import { PublicComplaintService } from "./public-complaint.service.js";
import { PublicPortalError } from "./public-portal-helpers.js";
import { PublicPortalRepository } from "./public-portal.repository.js";
import { PublicSurveyService } from "./public-survey.service.js";

export { PublicPortalError };

/**
 * MOD-01 Service Facade — Portal Publik Zero-Login (Gateway, Survei FRM-QOP-06-02, Keluhan Satu Arah).
 */
export class PublicPortalService {
  private readonly surveyService: PublicSurveyService;
  private readonly complaintService: PublicComplaintService;

  constructor(
    private readonly repository: PublicPortalRepository = new PublicPortalRepository(),
    masterDataService: MasterDataService = new MasterDataService(),
    qrLinksService: QrLinksService = new QrLinksService(),
    db: PrismaClient = defaultPrisma,
  ) {
    this.surveyService = new PublicSurveyService(repository, masterDataService, qrLinksService, db);
    this.complaintService = new PublicComplaintService(repository, masterDataService, qrLinksService, db);
  }

  getModuleMetadata(): { moduleCode: string; status: "active" } {
    return { moduleCode: this.repository.moduleCode, status: "active" };
  }

  getPublicContext(qrShortCode?: string | null) {
    return this.surveyService.getPublicContext(qrShortCode);
  }

  submitSurvey(input: SubmitPublicSurveyInput, idempotencyKey: string) {
    return this.surveyService.submitSurvey(input, idempotencyKey);
  }

  submitComplaint(
    input: SubmitPublicComplaintInput,
    files: readonly AttachmentUploadInput[],
    idempotencyKey: string,
  ) {
    return this.complaintService.submitComplaint(input, files, idempotencyKey);
  }
}
