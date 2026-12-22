import type {
  CommitComplaintImportInput,
  ComplaintAttachmentDownloadResponse,
  ComplaintDetailResponse,
  ComplaintExportQuery,
  ComplaintImportBatchListResponse,
  ComplaintImportCommitResponse,
  ComplaintImportPreviewResponse,
  ComplaintListResponse,
  ComplaintRollbackResponse,
  CreateManualComplaintInput,
  ImportBatchMode,
  ListComplaintsQuery,
  RollbackComplaintBatchInput,
  UpdateComplaintWorkflowInput,
} from "@kawan-lrs/shared";
import type { PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "../../core/prisma.js";
import type { AttachmentUploadInput } from "../../core/storage/index.js";
import { MasterDataService } from "../master-data/master-data.service.js";
import { ComplaintBellService } from "./complaint-bell.service.js";
import { ComplaintImportExportService } from "./complaint-import-export.service.js";
import { ComplaintsRepository } from "./complaints.repository.js";
import {
  ComplaintsError,
  computeComplaintSlaInfo,
  type ComplaintsActorContext,
} from "./complaint-sla.js";
import { ComplaintWorkflowService } from "./complaint-workflow.service.js";

export { ComplaintsError, computeComplaintSlaInfo, type ComplaintsActorContext };

/**
 * MOD-04 Service Facade — Manajemen Keluhan (Tabel & Kanban SLA 48 Jam), RCA/CAPA,
 * Lampiran RustFS Pre-signed URL, Import/Rollback Excel Terisolasi, dan Lonceng Notifikasi.
 */
export class ComplaintsService {
  private readonly workflow: ComplaintWorkflowService;
  private readonly importExport: ComplaintImportExportService;
  private readonly bell: ComplaintBellService;

  constructor(
    private readonly repository: ComplaintsRepository = new ComplaintsRepository(),
    masterDataService: MasterDataService = new MasterDataService(),
    db: PrismaClient = defaultPrisma,
  ) {
    this.workflow = new ComplaintWorkflowService(repository, masterDataService, db);
    this.importExport = new ComplaintImportExportService(repository, db);
    this.bell = new ComplaintBellService(repository);
  }

  getModuleMetadata(): { moduleCode: string; status: "active" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "active",
    };
  }

  listComplaints(query: ListComplaintsQuery): Promise<ComplaintListResponse> {
    return this.workflow.listComplaints(query);
  }

  getComplaintDetail(id: string): Promise<ComplaintDetailResponse> {
    return this.workflow.getComplaintDetail(id);
  }

  getAttachmentDownload(
    complaintId: string,
    attachmentId: string,
  ): Promise<ComplaintAttachmentDownloadResponse> {
    return this.workflow.getAttachmentDownload(complaintId, attachmentId);
  }

  createManualComplaint(
    input: CreateManualComplaintInput,
    files: readonly AttachmentUploadInput[],
    actor: ComplaintsActorContext,
  ): Promise<ComplaintDetailResponse> {
    return this.workflow.createManualComplaint(input, files, actor);
  }

  updateComplaintWorkflow(
    id: string,
    input: UpdateComplaintWorkflowInput,
    actor: ComplaintsActorContext,
  ): Promise<ComplaintDetailResponse> {
    return this.workflow.updateComplaintWorkflow(id, input, actor);
  }

  deleteComplaint(
    id: string,
    actor: ComplaintsActorContext,
  ): Promise<{ id: string; ticketNo: string; deletedAttachmentCount: number }> {
    return this.workflow.deleteComplaint(id, actor);
  }

  getImportTemplate(): Promise<{ buffer: Buffer; filename: string }> {
    return this.importExport.getImportTemplate();
  }

  previewComplaintImport(params: {
    readonly buffer: Buffer;
    readonly fileName: string;
    readonly mode: ImportBatchMode;
    readonly userId: string;
  }): Promise<ComplaintImportPreviewResponse> {
    return this.importExport.previewComplaintImport(params);
  }

  commitComplaintImport(
    input: CommitComplaintImportInput,
    actor: ComplaintsActorContext,
  ): Promise<ComplaintImportCommitResponse> {
    return this.importExport.commitComplaintImport(input, actor);
  }

  listImportBatches(): Promise<ComplaintImportBatchListResponse> {
    return this.importExport.listImportBatches();
  }

  rollbackComplaintBatch(
    batchId: string,
    input: RollbackComplaintBatchInput,
    actor: ComplaintsActorContext,
  ): Promise<ComplaintRollbackResponse> {
    return this.importExport.rollbackComplaintBatch(batchId, input, actor);
  }

  exportComplaints(
    query: ComplaintExportQuery,
    actor: ComplaintsActorContext,
  ): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
    return this.importExport.exportComplaints(query, actor);
  }

  listUnreadComplaintNotifications(limit: number = 15) {
    return this.bell.listUnreadComplaintNotifications(limit);
  }

  markComplaintsAsRead(complaintId?: string): Promise<number> {
    return this.bell.markComplaintsAsRead(complaintId);
  }
}
