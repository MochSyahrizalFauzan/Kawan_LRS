import { QrLinksRepository } from "./qr-links.repository.js";

/**
 * MOD-05 Service — Generator QR Code proyek, short link /q/[code], revoke, dan log konversi
 * Lapisan logika bisnis, RBAC, WIB (Asia/Jakarta), dan Audit Trail.
 */
export class QrLinksService {
  constructor(private readonly repository: QrLinksRepository = new QrLinksRepository()) {}

  getModuleMetadata(): { moduleCode: string; status: "scaffolded" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "scaffolded",
    };
  }
}