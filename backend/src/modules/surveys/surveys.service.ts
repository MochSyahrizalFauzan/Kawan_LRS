import type {
  CommitSurveyImportInput,
  ImportBatchMode,
  ListSurveysQuery,
  RollbackImportBatchInput,
  UpdateSurveyMetadataInput,
} from "@kawan-lrs/shared";
import type { PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "../../core/prisma.js";
import { MasterDataService } from "../master-data/master-data.service.js";
import { SurveysError, type SurveysActorContext } from "./survey-helpers.js";
import { SurveyImportService } from "./survey-import.service.js";
import { SurveyQueryService } from "./survey-query.service.js";
import { SurveysRepository } from "./surveys.repository.js";

export { SurveysError, type SurveysActorContext };

/**
 * MOD-03 Service Facade — Data Survei Kepuasan, Edit Metadata (Audit Trail),
 * Audit Hard-Lock Delete, Progres Proyek, serta Import Excel & Rollback 1-Klik (`IMP-SRV-*`).
 */
export class SurveysService {
  private readonly queryService: SurveyQueryService;
  private readonly importService: SurveyImportService;

  constructor(
    private readonly repository: SurveysRepository = new SurveysRepository(),
    masterDataService: MasterDataService = new MasterDataService(),
    db: PrismaClient = defaultPrisma,
  ) {
    this.queryService = new SurveyQueryService(repository, masterDataService, db);
    this.importService = new SurveyImportService(repository, db);
  }

  getModuleMetadata(): { moduleCode: string; status: "active" } {
    return { moduleCode: this.repository.moduleCode, status: "active" };
  }

  listSurveys(query: ListSurveysQuery) {
    return this.queryService.listSurveys(query);
  }

  getSurveyDetail(id: string) {
    return this.queryService.getSurveyDetail(id);
  }

  getProjectProgress() {
    return this.queryService.getProjectProgress();
  }

  updateSurveyMetadata(id: string, input: UpdateSurveyMetadataInput, actor: SurveysActorContext) {
    return this.queryService.updateSurveyMetadata(id, input, actor);
  }

  getImportTemplate() {
    return this.importService.getImportTemplate();
  }

  previewSurveyImport(params: {
    readonly buffer: Buffer;
    readonly fileName: string;
    readonly mode: ImportBatchMode;
    readonly userId: string;
  }) {
    return this.importService.previewSurveyImport(params);
  }

  commitSurveyImport(input: CommitSurveyImportInput, actor: SurveysActorContext) {
    return this.importService.commitSurveyImport(input, actor);
  }

  listImportBatches() {
    return this.importService.listImportBatches();
  }

  rollbackSurveyBatch(batchId: string, input: RollbackImportBatchInput, actor: SurveysActorContext) {
    return this.importService.rollbackSurveyBatch(batchId, input, actor);
  }

  listUnreadSurveyNotifications(limit: number = 15) {
    return this.queryService.listUnreadSurveyNotifications(limit);
  }

  markSurveysAsRead(surveyId?: string) {
    return this.queryService.markSurveysAsRead(surveyId);
  }
}
