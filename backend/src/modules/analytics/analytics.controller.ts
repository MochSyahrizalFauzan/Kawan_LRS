import type { Request, Response } from "express";
import { AnalyticsExportQuerySchema, AnalyticsFilterQuerySchema } from "@kawan-lrs/shared";
import { ZodError } from "zod";
import { extractClientIp, type AuthenticatedRequest } from "../../core/auth-security/index.js";
import {
  AnalyticsError,
  AnalyticsService,
  type AnalyticsActorContext,
} from "./analytics.service.js";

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

function getActor(req: Request): AnalyticsActorContext {
  const authReq = req as AuthenticatedRequest;
  return {
    userId: authReq.auth?.userId ?? null,
    fullName: authReq.auth?.fullName ?? "SYSTEM",
    email: authReq.auth?.email ?? null,
    ipAddress: extractClientIp(req),
    userAgent: req.headers["user-agent"] ?? null,
  };
}

function handleError(res: Response, error: unknown): void {
  if (isZodErrorLike(error)) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: error.issues[0]?.message ?? "Parameter filter analitik tidak valid.",
      issues: error.issues,
    });
    return;
  }

  if (error instanceof AnalyticsError) {
    res.status(error.status).json({
      error: error.code,
      message: error.message,
    });
    return;
  }

  console.error("[kawan-lrs:analytics] Unexpected error:", error);
  res.status(500).json({
    error: "INTERNAL_SERVER_ERROR",
    message: "Terjadi kesalahan saat memproses analitik CSI.",
  });
}

/**
 * MOD-02 Controller — Dashboard Eksekutif, Matriks CSI & Ekspor Laporan (`/api/analytics/*`).
 * Lapisan tipis (0 impor Prisma/Repository).
 */
export class AnalyticsController {
  constructor(private readonly service: AnalyticsService = new AnalyticsService()) {}

  getStatus = (_req: Request, res: Response): void => {
    res.status(200).json(this.service.getModuleMetadata());
  };

  getDashboard = async (req: Request, res: Response): Promise<void> => {
    try {
      const query = AnalyticsFilterQuerySchema.parse(req.query);
      const data = await this.service.getExecutiveDashboard(query);
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  getCsiMatrix = async (req: Request, res: Response): Promise<void> => {
    try {
      const query = AnalyticsFilterQuerySchema.parse(req.query);
      const data = await this.service.getCsiMatrix(query);
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  exportReport = async (req: Request, res: Response): Promise<void> => {
    try {
      const query = AnalyticsExportQuerySchema.parse(req.query);
      const { buffer, contentType, filename } = await this.service.exportReport(
        query,
        getActor(req),
      );
      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("Cache-Control", "no-store");
      res.status(200).send(buffer);
    } catch (error) {
      handleError(res, error);
    }
  };
}
