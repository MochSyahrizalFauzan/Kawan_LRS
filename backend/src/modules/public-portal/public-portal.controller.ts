import type { Request, Response } from "express";
import { PublicPortalService } from "./public-portal.service.js";

/**
 * MOD-01 Controller — Gateway publik, Survei FRM-QOP-06-02, Keluhan satu arah, dan resolver QR
 * Validasi input Zod dari @kawan-lrs/shared dan pemetaan respons HTTP.
 * DILARANG mengimpor Prisma atau Repository secara langsung.
 */
export class PublicPortalController {
  constructor(private readonly service: PublicPortalService = new PublicPortalService()) {}

  getStatus = (_req: Request, res: Response): void => {
    res.status(501).json({
      ...this.service.getModuleMetadata(),
      message: "MOD-01 belum diimplementasikan (Fase 0 bootstrap).",
    });
  };
}