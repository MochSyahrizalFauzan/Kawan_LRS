import type { Request, Response } from "express";
import { MasterDataService } from "./master-data.service.js";

/**
 * MOD-06 Controller — Master Proyek dan Personel Pendamping
 * Validasi input Zod dari @kawan-lrs/shared dan pemetaan respons HTTP.
 * DILARANG mengimpor Prisma atau Repository secara langsung.
 */
export class MasterDataController {
  constructor(private readonly service: MasterDataService = new MasterDataService()) {}

  getStatus = (_req: Request, res: Response): void => {
    res.status(501).json({
      ...this.service.getModuleMetadata(),
      message: "MOD-06 belum diimplementasikan (Fase 0 bootstrap).",
    });
  };
}