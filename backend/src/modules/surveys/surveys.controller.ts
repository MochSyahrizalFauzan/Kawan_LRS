import type { Request, Response } from "express";
import {
  CommitSurveyImportSchema,
  ListSurveysQuerySchema,
  PreviewSurveyImportQuerySchema,
  RollbackImportBatchSchema,
  UpdateSurveyMetadataSchema,
} from "@kawan-lrs/shared";
import { ZodError } from "zod";
import { extractClientIp, type AuthenticatedRequest } from "../../core/auth-security/index.js";
import type { MultipartRequest } from "../../core/http/multipart.js";
import { SurveysError, SurveysService, type SurveysActorContext } from "./surveys.service.js";

function isZodErrorLike(
  error: unknown,
): error is { readonly issues: ReadonlyArray<{ readonly message?: string; readonly path?: unknown }> } {
  if (error instanceof ZodError) return true;
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: string }).name === "ZodError" &&
    Array.isArray((error as { issues?: unknown }).issues)
  );
}

function getActor(req: Request): SurveysActorContext {
  const authReq = req as AuthenticatedRequest;
  return {
    userId: authReq.auth?.userId ?? null,
    fullName: authReq.auth?.fullName ?? "SYSTEM",
    email: authReq.auth?.email ?? null,
    ipAddress: extractClientIp(req),
    userAgent: req.headers["user-agent"] ?? null,
  };
}

function getParam(req: Request, name = "id"): string {
  const raw = req.params[name];
  return Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
}

function handleError(res: Response, error: unknown): void {
  if (isZodErrorLike(error)) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: error.issues[0]?.message ?? "Parameter permintaan survei tidak valid.",
      issues: error.issues,
    });
    return;
  }

  if (error instanceof SurveysError) {
    res.status(error.status).json({
      error: error.code,
      message: error.message,
    });
    return;
  }

  console.error("[kawan-lrs:surveys] Unexpected error:", error);
  res.status(500).json({
    error: "INTERNAL_SERVER_ERROR",
    message: "Terjadi kesalahan saat memproses layanan Data Survei.",
  });
}

/**
 * MOD-03 Controller — Data Survei, Progres Proyek, Edit Metadata, Audit Hard-Lock & Import Excel.
 * Lapisan tipis (0 impor Prisma/Repository).
 */
export class SurveysController {
  constructor(private readonly service: SurveysService = new SurveysService()) {}

  getStatus = (_req: Request, res: Response): void => {
    res.status(200).json(this.service.getModuleMetadata());
  };

  listSurveys = async (req: Request, res: Response): Promise<void> => {
    try {
      const query = ListSurveysQuerySchema.parse(req.query);
      const data = await this.service.listSurveys(query);
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  getProjectProgress = async (_req: Request, res: Response): Promise<void> => {
    try {
      const data = await this.service.getProjectProgress();
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  getSurveyDetail = async (req: Request, res: Response): Promise<void> => {
    try {
      const data = await this.service.getSurveyDetail(getParam(req));
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  updateMetadata = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = UpdateSurveyMetadataSchema.parse(req.body);
      const updated = await this.service.updateSurveyMetadata(getParam(req), input, getActor(req));
      res.status(200).json(updated);
    } catch (error) {
      handleError(res, error);
    }
  };

  /**
   * Audit Hard-Lock ISO 9001/37001:
   * Data responden survei tidak boleh dihapus melalui aplikasi oleh peran mana pun.
   */
  rejectDeleteHardLock = (_req: Request, res: Response): void => {
    res.status(403).json({
      error: "AUDIT_HARD_LOCKED",
      message:
        "Audit Hard-Lock aktif: data responden survei tidak boleh dihapus demi integritas audit ISO 9001/37001. Untuk data hasil impor Excel, gunakan fitur Rollback Batch Impor.",
    });
  };

  downloadImportTemplate = async (_req: Request, res: Response): Promise<void> => {
    try {
      const { buffer, filename } = await this.service.getImportTemplate();
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("Cache-Control", "no-store");
      res.status(200).send(buffer);
    } catch (error) {
      handleError(res, error);
    }
  };

  previewImport = async (req: Request, res: Response): Promise<void> => {
    try {
      const actor = getActor(req);
      if (!actor.userId) {
        res.status(401).json({ error: "UNAUTHORIZED", message: "Sesi admin tidak valid." });
        return;
      }

      const bodyRecord = (req.body ?? {}) as Record<string, unknown>;
      const rawMode =
        (typeof bodyRecord.mode === "string" && bodyRecord.mode) ||
        (typeof req.query.mode === "string" ? req.query.mode : "APPEND");
      const { mode } = PreviewSurveyImportQuerySchema.parse({ mode: rawMode });

      const uploaded = (req as MultipartRequest).uploadedFiles ?? [];
      const file = uploaded[0];
      if (!file) {
        res.status(400).json({
          error: "MISSING_IMPORT_FILE",
          message: "Berkas Excel (.xlsx) atau CSV (.csv) wajib diunggah.",
        });
        return;
      }

      const preview = await this.service.previewSurveyImport({
        buffer: file.buffer,
        fileName: file.originalName,
        mode,
        userId: actor.userId,
      });
      res.status(200).json(preview);
    } catch (error) {
      handleError(res, error);
    }
  };

  commitImport = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = CommitSurveyImportSchema.parse(req.body);
      const result = await this.service.commitSurveyImport(input, getActor(req));
      res.status(201).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  listImportBatches = async (_req: Request, res: Response): Promise<void> => {
    try {
      const result = await this.service.listImportBatches();
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  rollbackImportBatch = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = RollbackImportBatchSchema.parse(req.body);
      const result = await this.service.rollbackSurveyBatch(getParam(req), input, getActor(req));
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };
}
