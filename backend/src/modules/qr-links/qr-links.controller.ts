import type { Request, Response } from "express";
import { QrLinksService } from "./qr-links.service.js";

/**
 * MOD-05 Controller — Generator QR Code proyek, short link /q/[code], revoke, dan log konversi
 * Validasi input Zod dari @kawan-lrs/shared dan pemetaan respons HTTP.
 * DILARANG mengimpor Prisma atau Repository secara langsung.
 */
export class QrLinksController {
  constructor(private readonly service: QrLinksService = new QrLinksService()) {}

  getStatus = (_req: Request, res: Response): void => {
    res.status(501).json({
      ...this.service.getModuleMetadata(),
      message: "MOD-05 belum diimplementasikan (Fase 0 bootstrap).",
    });
  };
}