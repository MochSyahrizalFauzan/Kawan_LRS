import type { Request, Response } from "express";
import { SurveysService } from "./surveys.service.js";

/**
 * MOD-03 Controller — Rekap responden survei, sorotan skor < 4, edit metadata, dan import/rollback survei
 * Validasi input Zod dari @kawan-lrs/shared dan pemetaan respons HTTP.
 * DILARANG mengimpor Prisma atau Repository secara langsung.
 */
export class SurveysController {
  constructor(private readonly service: SurveysService = new SurveysService()) {}

  getStatus = (_req: Request, res: Response): void => {
    res.status(501).json({
      ...this.service.getModuleMetadata(),
      message: "MOD-03 belum diimplementasikan (Fase 0 bootstrap).",
    });
  };
}