import type { Request, Response } from "express";
import { SubmitPublicComplaintSchema, SubmitPublicSurveySchema } from "@kawan-lrs/shared";
import { ZodError } from "zod";
import type { AuthenticatedRequest } from "../../core/auth-security/index.js";
import { StorageSecurityError } from "../../core/storage/index.js";
import type { MultipartRequest } from "./multipart-parser.js";
import { PublicPortalError, PublicPortalService } from "./public-portal.service.js";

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

function handleError(res: Response, error: unknown): void {
  if (isZodErrorLike(error)) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: error.issues[0]?.message ?? "Data formulir tidak valid.",
      issues: error.issues,
    });
    return;
  }

  if (error instanceof StorageSecurityError) {
    res.status(error.statusCode).json({
      error: error.code,
      message: error.message,
    });
    return;
  }

  if (error instanceof PublicPortalError) {
    res.status(error.status).json({
      error: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    });
    return;
  }

  console.error("[kawan-lrs:public-portal] Unexpected error:", error);
  res.status(500).json({
    error: "INTERNAL_SERVER_ERROR",
    message: "Terjadi kesalahan saat memproses pengiriman portal publik.",
  });
}

/**
 * MOD-01 Controller — Portal Publik Zero-Login (`/api/public/*`).
 * Lapisan tipis (0 impor Prisma/Repository).
 */
export class PublicPortalController {
  constructor(private readonly service: PublicPortalService = new PublicPortalService()) {}

  getStatus = (_req: Request, res: Response): void => {
    res.status(200).json(this.service.getModuleMetadata());
  };

  getContext = async (req: Request, res: Response): Promise<void> => {
    try {
      const qr = typeof req.query.qr === "string" ? req.query.qr : null;
      const result = await this.service.getPublicContext(qr);
      res.status(result.httpStatus).json(result.payload);
    } catch (error) {
      handleError(res, error);
    }
  };

  submitSurvey = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = SubmitPublicSurveySchema.parse(req.body);
      const idempotencyKey = (req as AuthenticatedRequest).idempotencyKey ?? "";
      const result = await this.service.submitSurvey(input, idempotencyKey);
      res.status(result.httpStatus).json(result.payload);
    } catch (error) {
      handleError(res, error);
    }
  };

  submitComplaint = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = SubmitPublicComplaintSchema.parse(req.body);
      const files = (req as MultipartRequest).uploadedFiles ?? [];
      const idempotencyKey = (req as AuthenticatedRequest).idempotencyKey ?? "";
      const result = await this.service.submitComplaint(input, files, idempotencyKey);
      res.status(result.httpStatus).json(result.payload);
    } catch (error) {
      handleError(res, error);
    }
  };
}
