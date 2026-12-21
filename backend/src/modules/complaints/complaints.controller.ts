import {
  CommitComplaintImportSchema,
  ComplaintExportQuerySchema,
  CreateManualComplaintSchema,
  ImportBatchModeSchema,
  ListComplaintsQuerySchema,
  RollbackComplaintBatchSchema,
  UpdateComplaintWorkflowSchema,
} from "@kawan-lrs/shared";
import type { Request, Response } from "express";
import { extractClientIp, type AuthenticatedRequest } from "../../core/auth-security/index.js";
import type { MultipartRequest } from "../../core/http/multipart.js";
import type { AttachmentUploadInput } from "../../core/storage/index.js";
import {
  ComplaintsError,
  ComplaintsService,
  type ComplaintsActorContext,
} from "./complaints.service.js";

function isZodErrorLike(error: unknown): error is {
  readonly name: string;
  readonly issues: readonly { readonly path: readonly (string | number)[]; readonly message: string }[];
} {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === "ZodError" &&
    Array.isArray((error as { issues?: unknown }).issues)
  );
}

function getActor(req: Request): ComplaintsActorContext {
  const auth = (req as AuthenticatedRequest).auth;
  return {
    userId: auth?.userId ?? null,
    fullName: auth?.fullName ?? "Sistem",
    email: auth?.email ?? null,
    ipAddress: extractClientIp(req),
    userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null,
  };
}

function handleError(res: Response, error: unknown): void {
  if (isZodErrorLike(error)) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: error.issues[0]?.message ?? "Input tidak valid.",
      details: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
    return;
  }

  if (error instanceof ComplaintsError) {
    res.status(error.status).json({
      error: error.code,
      message: error.message,
    });
    return;
  }

  console.error("[MOD-04:complaints] Unexpected error:", error);
  res.status(500).json({
    error: "INTERNAL_SERVER_ERROR",
    message: "Terjadi kesalahan internal pada modul manajemen keluhan.",
  });
}

/**
 * MOD-04 Controller — HTTP Adapter tipis tanpa impor Prisma langsung.
 */
export class ComplaintsController {
  constructor(private readonly service: ComplaintsService = new ComplaintsService()) {}

  listComplaints = async (req: Request, res: Response): Promise<void> => {
    try {
      const query = ListComplaintsQuerySchema.parse(req.query);
      const data = await this.service.listComplaints(query);
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  getComplaintDetail = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = String(req.params.id ?? "").trim();
      const data = await this.service.getComplaintDetail(id);
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  getAttachmentDownload = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = String(req.params.id ?? "").trim();
      const attachmentId = String(req.params.attachmentId ?? "").trim();
      const data = await this.service.getAttachmentDownload(id, attachmentId);
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  createManualComplaint = async (req: Request, res: Response): Promise<void> => {
    try {
      const mpReq = req as MultipartRequest;
      const rawBody = (req.body ?? {}) as Record<string, unknown>;
      const files: AttachmentUploadInput[] = (mpReq.uploadedFiles ?? []).map((f) => ({
        originalName: f.originalName,
        declaredMimeType: f.declaredMimeType,
        buffer: f.buffer,
      }));

      const input = CreateManualComplaintSchema.parse(rawBody);
      const created = await this.service.createManualComplaint(input, files, getActor(req));
      res.status(201).json(created);
    } catch (error) {
      handleError(res, error);
    }
  };

  updateComplaintWorkflow = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = String(req.params.id ?? "").trim();
      const input = UpdateComplaintWorkflowSchema.parse(req.body);
      const updated = await this.service.updateComplaintWorkflow(id, input, getActor(req));
      res.status(200).json(updated);
    } catch (error) {
      handleError(res, error);
    }
  };

  deleteComplaint = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = String(req.params.id ?? "").trim();
      const result = await this.service.deleteComplaint(id, getActor(req));
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  downloadImportTemplate = async (_req: Request, res: Response): Promise<void> => {
    try {
      const { buffer, filename } = await this.service.getImportTemplate();
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.status(200).send(buffer);
    } catch (error) {
      handleError(res, error);
    }
  };

  previewImport = async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = (req as AuthenticatedRequest).auth?.userId;
      if (!userId) {
        res.status(401).json({ error: "UNAUTHORIZED", message: "Autentikasi diperlukan." });
        return;
      }

      const mpReq = req as MultipartRequest;
      const file = (mpReq.uploadedFiles ?? [])[0];
      if (!file) {
        throw new ComplaintsError(
          400,
          "FILE_REQUIRED",
          "Pilih berkas Excel (.xlsx) atau CSV (.csv) terlebih dahulu.",
        );
      }

      const bodyObj = (req.body ?? {}) as Record<string, unknown>;
      const rawMode =
        (typeof bodyObj.mode === "string" ? bodyObj.mode : undefined) ??
        (typeof req.query.mode === "string" ? req.query.mode : undefined) ??
        "APPEND";
      const mode = ImportBatchModeSchema.parse(rawMode);

      const preview = await this.service.previewComplaintImport({
        buffer: file.buffer,
        fileName: file.originalName,
        mode,
        userId,
      });
      res.status(200).json(preview);
    } catch (error) {
      handleError(res, error);
    }
  };

  commitImport = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = CommitComplaintImportSchema.parse(req.body);
      const result = await this.service.commitComplaintImport(input, getActor(req));
      res.status(201).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  listImportBatches = async (_req: Request, res: Response): Promise<void> => {
    try {
      const data = await this.service.listImportBatches();
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  rollbackImportBatch = async (req: Request, res: Response): Promise<void> => {
    try {
      const batchId = String(req.params.id ?? "").trim();
      const input = RollbackComplaintBatchSchema.parse(req.body);
      const result = await this.service.rollbackComplaintBatch(batchId, input, getActor(req));
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  exportComplaints = async (req: Request, res: Response): Promise<void> => {
    try {
      const query = ComplaintExportQuerySchema.parse(req.query);
      const { buffer, contentType, filename } = await this.service.exportComplaints(
        query,
        getActor(req),
      );
      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.status(200).send(buffer);
    } catch (error) {
      handleError(res, error);
    }
  };
}
