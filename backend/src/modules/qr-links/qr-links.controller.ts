import type { Request, Response } from "express";
import {
  CreateQrLinkSchema,
  ListQrLinksQuerySchema,
  ListQrScanLogsQuerySchema,
  RevokeQrLinkSchema,
} from "@kawan-lrs/shared";
import { ZodError } from "zod";
import { extractClientIp, type AuthenticatedRequest } from "../../core/auth-security/index.js";
import {
  QrLinksError,
  QrLinksService,
  type QrLinksActorContext,
} from "./qr-links.service.js";

function getActor(req: Request): QrLinksActorContext {
  const authReq = req as AuthenticatedRequest;
  return {
    userId: authReq.auth?.userId ?? null,
    fullName: authReq.auth?.fullName ?? "SYSTEM",
    email: authReq.auth?.email ?? null,
    ipAddress: extractClientIp(req),
    userAgent: req.headers["user-agent"] ?? null,
  };
}

function getParam(req: Request, name: string): string {
  const raw = req.params[name];
  return Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
}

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
      message: error.issues[0]?.message ?? "Data permintaan QR tidak valid.",
      issues: error.issues,
    });
    return;
  }

  if (error instanceof QrLinksError) {
    res.status(error.status).json({
      error: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    });
    return;
  }

  console.error("[kawan-lrs:qr-links] Unexpected error:", error);
  res.status(500).json({
    error: "INTERNAL_SERVER_ERROR",
    message: "Terjadi kesalahan saat memproses layanan QR Code.",
  });
}

/**
 * MOD-05 Controller — Generator QR Code, Kartu PNG, Revoke, Log Scan & Resolver Publik.
 * Lapisan tipis (0 impor Prisma/Repository).
 */
export class QrLinksController {
  constructor(private readonly service: QrLinksService = new QrLinksService()) {}

  getStatus = (_req: Request, res: Response): void => {
    res.status(200).json(this.service.getModuleMetadata());
  };

  resolvePublic = async (req: Request, res: Response): Promise<void> => {
    try {
      const shortCode = getParam(req, "shortCode");
      const result = await this.service.resolvePublicQrLink(shortCode, {
        ipAddress: extractClientIp(req),
        userAgent: req.headers["user-agent"] ?? null,
      });
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  listQrLinks = async (req: Request, res: Response): Promise<void> => {
    try {
      const query = ListQrLinksQuerySchema.parse(req.query);
      const data = await this.service.listQrLinks(query);
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  createQrLink = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = CreateQrLinkSchema.parse(req.body);
      const created = await this.service.createQrLink(input, getActor(req));
      res.status(201).json(created);
    } catch (error) {
      handleError(res, error);
    }
  };

  revokeQrLink = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = RevokeQrLinkSchema.parse(req.body);
      const updated = await this.service.revokeQrLink(getParam(req, "id"), input, getActor(req));
      res.status(200).json(updated);
    } catch (error) {
      handleError(res, error);
    }
  };

  deleteQrLink = async (req: Request, res: Response): Promise<void> => {
    try {
      const result = await this.service.deleteQrLink(getParam(req, "id"), getActor(req));
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  listScanLogs = async (req: Request, res: Response): Promise<void> => {
    try {
      const query = ListQrScanLogsQuerySchema.parse(req.query);
      const result = await this.service.listScanLogs(getParam(req, "id"), query);
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  getQrSvg = async (req: Request, res: Response): Promise<void> => {
    try {
      const { svg } = await this.service.getQrSvg(getParam(req, "id"));
      res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      res.setHeader("Cache-Control", "private, max-age=300");
      res.status(200).send(svg);
    } catch (error) {
      handleError(res, error);
    }
  };

  getQrCardPng = async (req: Request, res: Response): Promise<void> => {
    try {
      const { buffer, filename } = await this.service.getQrCardPng(getParam(req, "id"));
      res.setHeader("Content-Type", "image/png");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("Cache-Control", "no-store");
      res.status(200).send(buffer);
    } catch (error) {
      handleError(res, error);
    }
  };
}
