import type { Request, Response } from "express";
import { RbacAuditService } from "./rbac-audit.service.js";

/**
 * MOD-08 Controller — User provisioning, 5 role + custom role, 31 permission, Anti-Lockout, dan Audit Trail
 * Validasi input Zod dari @kawan-lrs/shared dan pemetaan respons HTTP.
 * DILARANG mengimpor Prisma atau Repository secara langsung.
 */
export class RbacAuditController {
  constructor(private readonly service: RbacAuditService = new RbacAuditService()) {}

  getStatus = (_req: Request, res: Response): void => {
    res.status(501).json({
      ...this.service.getModuleMetadata(),
      message: "MOD-08 belum diimplementasikan (Fase 0 bootstrap).",
    });
  };
}