import type { Request, Response } from "express";
import { ComplaintsService } from "./complaints.service.js";

/**
 * MOD-04 Controller — Manajemen keluhan (Tabel & Kanban SLA 48 jam), RCA/CAPA, dan import/rollback keluhan
 * Validasi input Zod dari @kawan-lrs/shared dan pemetaan respons HTTP.
 * DILARANG mengimpor Prisma atau Repository secara langsung.
 */
export class ComplaintsController {
  constructor(private readonly service: ComplaintsService = new ComplaintsService()) {}

  getStatus = (_req: Request, res: Response): void => {
    res.status(501).json({
      ...this.service.getModuleMetadata(),
      message: "MOD-04 belum diimplementasikan (Fase 0 bootstrap).",
    });
  };
}