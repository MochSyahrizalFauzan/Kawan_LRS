import type { Request, Response } from "express";
import { SettingsService } from "./settings.service.js";

/**
 * MOD-07 Controller — Konfigurasi notifikasi email, target CSI, uji kirim, dan log pengiriman
 * Validasi input Zod dari @kawan-lrs/shared dan pemetaan respons HTTP.
 * DILARANG mengimpor Prisma atau Repository secara langsung.
 */
export class SettingsController {
  constructor(private readonly service: SettingsService = new SettingsService()) {}

  getStatus = (_req: Request, res: Response): void => {
    res.status(501).json({
      ...this.service.getModuleMetadata(),
      message: "MOD-07 belum diimplementasikan (Fase 0 bootstrap).",
    });
  };
}