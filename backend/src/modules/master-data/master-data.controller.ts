import type { Request, Response } from "express";
import {
  CreatePersonnelSchema,
  CreateProjectSchema,
  ListPersonnelQuerySchema,
  ListProjectsQuerySchema,
  UpdatePersonnelSchema,
  UpdateProjectSchema,
} from "@kawan-lrs/shared";
import { ZodError } from "zod";
import { extractClientIp, type AuthenticatedRequest } from "../../core/auth-security/index.js";
import {
  MasterDataError,
  MasterDataService,
  type MasterDataActorContext,
} from "./master-data.service.js";

function getActor(req: Request): MasterDataActorContext {
  const authReq = req as AuthenticatedRequest;
  return {
    userId: authReq.auth?.userId ?? null,
    fullName: authReq.auth?.fullName ?? "SYSTEM",
    email: authReq.auth?.email ?? null,
    ipAddress: extractClientIp(req),
    userAgent: req.headers["user-agent"] ?? null,
  };
}

function getParamId(req: Request, name = "id"): string {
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
      message: error.issues[0]?.message ?? "Data permintaan tidak valid.",
      issues: error.issues,
    });
    return;
  }

  if (error instanceof MasterDataError) {
    res.status(error.status).json({
      error: error.code,
      message: error.message,
    });
    return;
  }

  console.error("[kawan-lrs:master-data] Unexpected error:", error);
  res.status(500).json({
    error: "INTERNAL_SERVER_ERROR",
    message: "Terjadi kesalahan saat memproses Master Data.",
  });
}

/**
 * MOD-06 Controller — Master Proyek dan Personel Pendamping.
 * Lapisan tipis: validasi input Zod & pemetaan respons HTTP (0 impor Prisma/Repository).
 */
export class MasterDataController {
  constructor(private readonly service: MasterDataService = new MasterDataService()) {}

  getStatus = (_req: Request, res: Response): void => {
    res.status(200).json(this.service.getModuleMetadata());
  };

  // ===========================================================================
  // PROJECTS
  // ===========================================================================

  listProjects = async (req: Request, res: Response): Promise<void> => {
    try {
      const query = ListProjectsQuerySchema.parse(req.query);
      const data = await this.service.listProjects(query);
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  createProject = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = CreateProjectSchema.parse(req.body);
      const created = await this.service.createProject(input, getActor(req));
      res.status(201).json(created);
    } catch (error) {
      handleError(res, error);
    }
  };

  updateProject = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = UpdateProjectSchema.parse(req.body);
      const updated = await this.service.updateProject(getParamId(req), input, getActor(req));
      res.status(200).json(updated);
    } catch (error) {
      handleError(res, error);
    }
  };

  deleteProject = async (req: Request, res: Response): Promise<void> => {
    try {
      const result = await this.service.deleteProject(getParamId(req), getActor(req));
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  // ===========================================================================
  // PERSONNEL
  // ===========================================================================

  listPersonnel = async (req: Request, res: Response): Promise<void> => {
    try {
      const query = ListPersonnelQuerySchema.parse(req.query);
      const data = await this.service.listPersonnel(query);
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  createPersonnel = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = CreatePersonnelSchema.parse(req.body);
      const created = await this.service.createPersonnel(input, getActor(req));
      res.status(201).json(created);
    } catch (error) {
      handleError(res, error);
    }
  };

  updatePersonnel = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = UpdatePersonnelSchema.parse(req.body);
      const updated = await this.service.updatePersonnel(getParamId(req), input, getActor(req));
      res.status(200).json(updated);
    } catch (error) {
      handleError(res, error);
    }
  };

  deletePersonnel = async (req: Request, res: Response): Promise<void> => {
    try {
      const result = await this.service.deletePersonnel(getParamId(req), getActor(req));
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };
}
